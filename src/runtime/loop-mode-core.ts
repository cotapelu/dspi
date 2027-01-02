/**
 * Loop mode core — the durable record contract, the persisted config shape,
 * and the pure helpers (prompt text, limits, status line, record reading),
 * split out of ./loop-mode.ts. No agent state lives here.
 */

import type { Agent } from '@deepseek-ai/dsh-agent';
import type { ContentBlock, MessageSource } from '@deepseek-ai/dsh-llm';
import type { SessionEvent, UserMessage } from '@deepseek-ai/dsh-session';
import { pluginRecordOf } from '@deepseek-ai/dsh-session-store';
import { isDeepStrictEqual } from 'node:util';

/** `Fiber.state` value for an active (live) fiber. */
export const FIBER_STATE_ACTIVE = 2;

/** Durable record type: the grammar `dsh-session` requires is `plugin:<seg>/<seg>`. */
export const LOOP_RECORD_TYPE = 'plugin:dspi/loop-mode';

/**
 * Pacing between two consecutive loop rounds.
 *
 * The value lives in `utils/constants.ts` (`LOOP_ITERATION_DELAY_MS`) so the
 * driver and any surface that reports it read one number. Left unpaced, a
 * converged loop queues the next round the instant the previous turn ends,
 * and a fast model turns the session log into an unreadable blur. One second
 * keeps each round legible (and lets a stop request land between rounds)
 * without being a scheduler: the boundary is still the agent loop's, only
 * delivery into the inbox is delayed.
 */
export { LOOP_ITERATION_DELAY_MS } from '../utils/constants.ts';

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** One durable record as it enters the log. */
export interface LoopRecordData {
  readonly enabled: boolean;
  readonly config: LoopConfig;
}

/**
 * Declare the record outside `SessionEventMap`, where plugin records live.
 *
 * This is what makes `HookManifest.records` type-safe for this driver: the
 * manifest's `records` field is keyed by `PluginRecordMap`, so an undeclared
 * payload shape is a compile error rather than a silently unread record.
 */
declare module '@deepseek-ai/dsh-session' {
  interface PluginRecordMap {
    [LOOP_RECORD_TYPE]: LoopRecordData;
  }
}

/** Declare this record outside `SessionEventMap`, where plugin records live. */
declare module '@deepseek-ai/dsh-session/types' {
  interface PluginRecordMap {
    'plugin:dspi/loop-mode': LoopRecordData;
  }
}

/** Declare the continuation message's source outside the core vocabulary. */
declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'dspi-loop': { readonly kind: 'dspi-loop'; readonly round: number };
  }
}

/** Persisted loop configuration. Absent fields mean "no such limit". */
export interface LoopConfig {
  /** Stop after this many continuation rounds. `undefined` = unbounded. */
  readonly maxIterations?: number;
  /** Stop after this many milliseconds. `undefined` = unbounded. */
  readonly maxDurationMs?: number;
  /** Stop when a turn ends with an error. */
  readonly stopOnError?: boolean;
  /** Stop as soon as a round's turn completes successfully. */
  readonly stopOnSuccess?: boolean;
}

/** A round reserved by this driver before it enters the agent's inbox. */
export interface RoundReservation {
  readonly content: readonly ContentBlock[];
  readonly round: number;
  /** Identity of the message this driver created, so fences compare exactly. */
  readonly messageId: UserMessage['id'];
  /** `queued` while pending, `claimed` once the loop proposed it for a step. */
  phase: 'queued' | 'claimed';
  cancelled: boolean;
  stale: boolean;
}

/** Process-local loop state for one exact agent lifecycle. */
export interface LoopState {
  readonly agent: Agent;
  config: LoopConfig;
  /** True while the loop is armed for this agent. */
  enabled: boolean;
  /** Rounds admitted into a turn so far. */
  iteration: number;
  /** Wall clock when the loop was armed, for `maxDurationMs`. */
  startedAt: number;
  reservation: RoundReservation | undefined;
  /** A human prompt is queued ahead of a reserved round: the human wins. */
  competing: boolean;
  /** Coalesced wake for the serialized driver task. */
  requested: boolean;
  run: Promise<void> | undefined;
  stopping: boolean;
}

/** What the driver reports about one agent's loop. */
export interface LoopStatus {
  readonly enabled: boolean;
  readonly iteration: number;
  readonly maxIterations: number | undefined;
  readonly elapsedMs: number | undefined;
  readonly active: boolean;
}

/** The continuation prompt a round delivers. Pure, so tests need no agent. */
export function renderLoopPrompt(round: number): string {
  return round <= 1
    ? 'Continue the loop. Review the last result, then take the next step toward the objective. Stop only when there is genuinely nothing left to do.'
    : `Continue the loop (round ${round}). Review what the previous round produced, then take the next concrete step. Stop only when the objective is met or blocked.`;
}

/** Whether a message source identifies a loop round delivered by this driver. */
export function isLoopSource(
  source: MessageSource
): source is { kind: 'dspi-loop'; round: number } {
  return source.kind === 'dspi-loop' && source.round > 0;
}

/**
 * Whether a queued record is exactly the driver's live reservation.
 *
 * Blocks are compared by value, not by reference: `createUserMessage` clones
 * (and freezes) the content it is handed, so the message the driver queues
 * never shares block identities with `reservation.content`. A reference
 * comparison rejected the driver's own round at every fence.
 */
export function sameReservation(
  content: readonly ContentBlock[],
  source: MessageSource,
  reservation: RoundReservation
): boolean {
  return (
    isLoopSource(source) &&
    source.round === reservation.round &&
    content.length === reservation.content.length &&
    content.every((block, index) => isDeepStrictEqual(block, reservation.content[index]))
  );
}

/** Human-readable value for logs — never throws on a non-Error. */
export function describe(value: unknown): string {
  return value instanceof Error ? value.message : String(value);
}

/** Round a millisecond duration down to whole seconds for display. */
export function seconds(ms: number): number {
  return Math.max(0, Math.round(ms / 1000));
}

/**
 * The one-line status the footer shows while the loop is armed.
 *
 * Returns `undefined` when the loop is off, so the caller can remove the row
 * rather than render an empty one. The budget is shown as whichever of the two
 * limits binds first — `10` rounds, `5m`, or both — because that is the number
 * the user actually asked for.
 *
 * Pure and cheap: the footer calls it on every update, so it allocates one
 * short string and nothing else.
 */
export function formatLoopStatus(status: LoopStatus): string | undefined {
  if (!status.enabled) return undefined;
  const parts: string[] = ['🔁 Loop'];
  const round =
    status.maxIterations === undefined
      ? ` ${status.iteration}`
      : ` ${status.iteration}/${status.maxIterations}`;
  parts.push(round);
  if (status.elapsedMs !== undefined) parts.push(` ${seconds(status.elapsedMs)}s`);
  // `active` means a round is queued and has not entered a step yet — the state
  // where a human prompt could still displace it.
  if (status.active) parts.push(' ⏳');
  return parts.join('');
}

/** The LoopStatus one agent's loop reports — pure, so tests need no agent. */
export function buildLoopStatus(
  state: LoopState | undefined,
  now: number = Date.now()
): LoopStatus {
  if (state === undefined) {
    return {
      enabled: false,
      iteration: 0,
      maxIterations: undefined,
      elapsedMs: undefined,
      active: false,
    };
  }
  return {
    enabled: state.enabled,
    iteration: state.iteration,
    maxIterations: state.config.maxIterations,
    elapsedMs: state.enabled ? now - state.startedAt : undefined,
    active: state.enabled && state.reservation !== undefined,
  };
}

/** Check one limit against elapsed state. Returns the stop reason, or undefined. */
export function loopLimitReached(
  state: { iteration: number; startedAt: number; config: LoopConfig },
  now: number = Date.now()
): string | undefined {
  const { config, iteration, startedAt } = state;
  if (config.maxIterations !== undefined && iteration >= config.maxIterations) {
    return `reached its limit of ${config.maxIterations} rounds`;
  }
  if (config.maxDurationMs !== undefined && now - startedAt >= config.maxDurationMs) {
    return `ran for ${Math.round((now - startedAt) / 1000)}s`;
  }
  return undefined;
}

/** Read the durable loop configuration out of one event, if it is ours. */
export function readLoopRecord(event: SessionEvent): LoopRecordData | undefined {
  const record = pluginRecordOf(event);
  if (record === undefined || record.type !== LOOP_RECORD_TYPE) return undefined;
  const data = record.data as Partial<LoopRecordData> | undefined;
  if (data === null || typeof data !== 'object') return undefined;
  const config = data.config ?? {};
  return {
    enabled: data.enabled === true,
    config: {
      ...(typeof config.maxIterations === 'number' ? { maxIterations: config.maxIterations } : {}),
      ...(typeof config.maxDurationMs === 'number' ? { maxDurationMs: config.maxDurationMs } : {}),
      ...(config.stopOnError === true ? { stopOnError: true } : {}),
      ...(config.stopOnSuccess === true ? { stopOnSuccess: true } : {}),
    },
  };
}

/**
 * Normalize caller input into a record this module is willing to run.
 *
 * Every one of the four budget fields is independent — `readLoopRecord`,
 * `loopLimitReached`, `formatLoopStatus` and the two UI surfaces (`parseLoopArgs`,
 * `parseLoopBudget`) all carry them — so dropping one here silently disarms a
 * limit the user explicitly asked for. An absent or non-positive field means
 * "no such limit"; anything else is kept and floored to a whole value.
 */
export function normalizeConfig(config: LoopConfig): LoopConfig {
  // `LoopConfig` is readonly, so each surviving field is carried by a spread:
  // the shape mirrors `readLoopRecord`, which reads the same four fields back
  // out of the durable record.
  return {
    ...(typeof config.maxIterations === 'number' && config.maxIterations > 0
      ? { maxIterations: Math.floor(config.maxIterations) }
      : {}),
    ...(typeof config.maxDurationMs === 'number' && config.maxDurationMs > 0
      ? { maxDurationMs: Math.floor(config.maxDurationMs) }
      : {}),
    ...(config.stopOnError === true ? { stopOnError: true } : {}),
    ...(config.stopOnSuccess === true ? { stopOnSuccess: true } : {}),
  };
}
