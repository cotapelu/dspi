/**
 * Loop mode: automatic same-session continuation driven by DSH's own agent
 * loop, with no goal service, projection, or remote boundary in the path.
 *
 * ## Why this is not a timer
 *
 * DSH's agent loop owns the turn boundary. `ReactLoopAgent.turn()` appends
 * `turn/start`, runs steps, then closes with `turn/end` — and only the loop
 * may open a turn. A continuation therefore cannot be *scheduled*; it has to be
 * *delivered into the agent's inbox* and let the machine decide.
 *
 * Two delivery paths exist, and only one is safe from a listener:
 *
 * - `agent.steer()` inside `agent/turn-stopping` adds to `next-step`, and the
 *   machine re-reads the inbox right after the serial dispatch — that path is
 *   the documented "a listener that objects" extension, but it extends the
 *   *current turn* with another step rather than opening a new one.
 * - `agent.followup()` from an idle agent queues a `next-turn` message and
 *   wakes the driver, which opens a fresh turn. Following up while the agent
 *   is *running* lands the message in the inbox but does not latch a wake, so
 *   the converging driver goes idle with the message stranded — which is why
 *   the drive is triggered from `agent/status`, not from the turn boundary.
 *
 * This module uses the second path and adds the fence the reference
 * implementation needs: `agent/pre-step` (a waterfall that can reject the
 * proposed step) fails closed when the queued round is no longer the exact
 * round this driver reserved.
 *
 * ## Durable state
 *
 * The loop's configuration lives in a session plugin record
 * (`plugin:dspi/loop-mode`), the extension point `dsh-session` provides for
 * events outside `SessionEventMap`. Such an event is marked `ignorable`, never
 * enters the model-visible surface, and survives fork/resume with the rest of
 * the log. The live counters (round number, start time) are process-local,
 * because a resumed process re-arms through an explicit resume rather than
 * silently continuing a loop whose turn budget was spent in a previous life.
 *
 * @module dspi/loop-mode
 */

import type { Context } from '@deepseek-ai/cordis';
import type { Agent, PreStepDecision } from '@deepseek-ai/dsh-agent';
import type { HookListeners, HookManifest } from './hook-manifest.ts';
import { HookHost } from './hook-host.ts';
import { appendPluginRecord, pluginRecordOf } from '@deepseek-ai/dsh-session-store';
import type { Session, SessionEvent, UserMessage } from '@deepseek-ai/dsh-session';
import { createUserMessage } from '@deepseek-ai/dsh-llm/message';
import type { ContentBlock, MessageSource } from '@deepseek-ai/dsh-llm';
import { LOOP_ITERATION_DELAY_MS } from '../utils/constants.ts';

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

function sleep(ms: number): Promise<void> {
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
interface RoundReservation {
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
interface LoopState {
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

/** Whether a queued record is exactly the driver's live reservation. */
function sameReservation(
  content: readonly ContentBlock[],
  source: MessageSource,
  reservation: RoundReservation
): boolean {
  return (
    isLoopSource(source) &&
    source.round === reservation.round &&
    content.length === reservation.content.length &&
    content.every((block, index) => block === reservation.content[index])
  );
}

/** Human-readable value for logs — never throws on a non-Error. */
function describe(value: unknown): string {
  return value instanceof Error ? value.message : String(value);
}

/** Round a millisecond duration down to whole seconds for display. */
function seconds(ms: number): number {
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

/**
 * Event-driven loop driver.
 *
 * One instance serves one `Context`; state is per-agent, so a subagent keeps
 * its own loop and never inherits the parent's. Installation is idempotent per
 * context — the returned disposer removes every listener.
 */
export class LoopMode {
  private readonly states = new Map<Agent, LoopState>();
  private installed: (() => void) | undefined;
  private host: HookHost | undefined;
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  /**
   * Install the driver by handing its manifest to a {@link HookHost}.
   *
   * The driver no longer registers anything itself: it declares, and the host
   * wires. `install()` stays as a convenience for callers that have a context
   * but no host yet — it builds one, grants, and remembers the handle.
   */
  install(): () => void {
    if (this.installed !== undefined) return this.installed;

    const host = new HookHost(this.ctx);
    const grant = host.grant('dspi.loop-mode', this.manifest());
    this.host = host;
    const dispose = (): void => {
      grant.dispose();
      for (const state of this.states.values()) state.stopping = true;
      this.states.clear();
      this.installed = undefined;
      this.host = undefined;
    };
    this.installed = dispose;
    return dispose;
  }

  /** Arm the loop for one agent. Idempotent: re-arming restarts the budget. */
  start(agent: Agent, config: LoopConfig = {}): void {
    if (this.installed === undefined) this.install();
    const state = this.stateFor(agent);
    state.config = normalizeConfig(config);
    state.iteration = 0;
    state.startedAt = Date.now();
    state.stopping = false;
    state.enabled = true;
    state.competing = false;
    state.reservation = undefined;
    this.persist(state, { enabled: true, config: state.config });
    if (agent.status === 'idle') this.requestDrive(state);
  }

  /** Stop the loop for one agent, withdrawing any pending round. */
  stop(agent: Agent): void {
    const state = this.states.get(agent);
    if (state === undefined) return;
    this.disarm(state);
    const reservation = state.reservation;
    if (reservation !== undefined) {
      state.reservation = undefined;
      try {
        agent.inbox.remove(reservation.messageId);
      } catch {
        // Best-effort withdrawal.
      }
    }
    this.persist(state, { enabled: false, config: state.config });
  }

  /** Read the loop's live status for one agent. */
  status(agent: Agent): LoopStatus {
    const state = this.states.get(agent);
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
      elapsedMs: state.enabled ? Date.now() - state.startedAt : undefined,
      active: state.enabled && state.reservation !== undefined,
    };
  }

  /** Remove every listener and drop all per-agent state. */
  dispose(): void {
    this.installed?.();
  }

  // ── internals ─────────────────────────────────────────────────────────────

  private stateFor(agent: Agent): LoopState {
    const existing = this.states.get(agent);
    if (existing !== undefined) return existing;
    const state: LoopState = {
      agent,
      config: {},
      enabled: false,
      iteration: 0,
      startedAt: 0,
      reservation: undefined,
      competing: false,
      requested: false,
      run: undefined,
      stopping: false,
    };
    this.states.set(agent, state);
    return state;
  }

  private isLive(state: LoopState): boolean {
    return this.ctx.agents.get(state.agent.id) === state.agent;
  }

  /** Read the durable configuration back, tolerating an absent session. */
  private durableConfig(state: LoopState): LoopConfig | undefined {
    try {
      let latest: LoopRecordData | undefined;
      for (const event of state.agent.session.snapshotEvents()) {
        const record = readLoopRecord(event);
        if (record !== undefined) latest = record;
      }
      return latest?.config;
    } catch {
      return undefined;
    }
  }

  /** Write the durable record, tolerating an unenterable session. */
  private persist(state: LoopState, data: LoopRecordData): void {
    try {
      appendPluginRecord(state.agent.session, LOOP_RECORD_TYPE, data);
    } catch {
      // A loop that cannot persist is still usable in-process; the record is a
      // resume convenience, not the authority on whether a round runs.
    }
  }

  /** Drop automatic authority without touching the durable configuration. */
  private disarm(state: LoopState): void {
    state.enabled = false;
    state.reservation = undefined;
    state.competing = false;
  }

  /** Whether a reserved round may enter its step right now. */
  private reservationValid(
    state: LoopState,
    content: readonly ContentBlock[],
    source: MessageSource
  ): boolean {
    const reservation = state.reservation;
    if (reservation === undefined || reservation.phase !== 'claimed') return false;
    if (reservation.cancelled || reservation.stale) return false;
    if (state.stopping || !this.isLive(state)) return false;
    if (!state.enabled) return false;
    if (!sameReservation(content, source, reservation)) return false;
    // A round that overshot the budget while it sat in the inbox is dropped
    // rather than run: the pre-step fence is the last gate before spend.
    return loopLimitReached(state) === undefined;
  }

  /** Release claimed step context that was not this driver's round. */
  private restoreOthers(
    agent: Agent,
    messages: readonly UserMessage[],
    messageId: UserMessage['id']
  ): void {
    const retained = messages.filter(
      (message) =>
        message.id !== messageId && !(isLoopSource(message.source) && message.source.round > 0)
    );
    for (const message of retained.toReversed()) {
      if (
        agent.inbox.nextStep.some((candidate) => candidate.id === message.id) ||
        agent.inbox.nextTurn.some((candidate) => candidate.id === message.id)
      ) {
        continue;
      }
      if (message.source.kind === 'user') agent.inbox.prepend('next-step', message);
    }
  }

  /** One serialized pass: decide, reserve, queue. */
  private drive(state: LoopState): void {
    if (state.stopping || !state.enabled || !this.isLive(state)) return;
    if (Number(this.ctx.fiber.state) !== FIBER_STATE_ACTIVE) return;
    if (state.agent.status !== 'idle') return;
    if (state.reservation !== undefined) return;
    if (state.competing) return;

    const reached = loopLimitReached(state);
    if (reached !== undefined) {
      this.log(`loop mode stopped: ${reached}`);
      this.disarm(state);
      return;
    }
    this.reserveAndQueue(state);
  }

  private reserveAndQueue(state: LoopState): void {
    const round = state.iteration + 1;
    const content: ContentBlock[] = [{ type: 'text', text: renderLoopPrompt(round) }];
    const message = createUserMessage({ content, source: { kind: 'dspi-loop', round } });
    state.reservation = {
      content,
      round,
      messageId: message.id,
      phase: 'queued',
      cancelled: false,
      stale: false,
    };
    try {
      state.agent.followup(message);
    } catch (error: unknown) {
      state.reservation = undefined;
      this.warn(`loop mode could not queue round ${round}: ${describe(error)}`);
    }
  }

  /** Coalesce concurrent triggers onto one agent-local serialized task. */
  private requestDrive(state: LoopState): void {
    if (state.stopping) return;
    state.requested = true;
    if (state.run !== undefined) return;
    let run: Promise<void>;
    try {
      run = this.ctx.agents.withoutInitiator(() => this.drainRequests(state));
    } catch (error: unknown) {
      this.warn(`loop mode could not start its driver: ${describe(error)}`);
      this.disarm(state);
      return;
    }
    state.run = run;
    void run.then(
      () => this.retireRun(state),
      (error: unknown) => {
        this.warn(`loop mode driver task rejected: ${describe(error)}`);
        this.disarm(state);
        this.retireRun(state);
      }
    );
  }

  private async drainRequests(state: LoopState): Promise<void> {
    while (state.requested && !state.stopping) {
      state.requested = false;
      try {
        this.drive(state);
        // Another round already coalesced onto this task — pace the
        // delivery so back-to-back rounds stay legible in the log.
        if (state.requested && !state.stopping) await sleep(LOOP_ITERATION_DELAY_MS);
      } catch (error: unknown) {
        this.warn(`loop mode drive failed: ${describe(error)}`);
        this.disarm(state);
      }
    }
  }

  private retireRun(state: LoopState): void {
    state.run = undefined;
    if (state.requested && !state.stopping) this.requestDrive(state);
  }

  private log(message: string): void {
    const logger = this.ctx.logger as { info?: (message: string) => void } | undefined;
    logger?.info?.(message);
  }

  private warn(message: string): void {
    const logger = this.ctx.logger as { warn?: (message: string) => void } | undefined;
    logger?.warn?.(message);
  }

  // ── public event handlers ────────────────────────────────────────────────
  // Each DSH event this driver reacts to is a public method so a
  // {@link HookManifest} can reference it directly. The host owns registration
  // and teardown; this class owns only what the event means.

  /** A fresh lifecycle starts disarmed; the durable config is read, not inherited. */
  onAgentCreated(agent: Agent): void {
    const state = this.stateFor(agent);
    state.config = this.durableConfig(state) ?? state.config;
    state.iteration = 0;
    state.reservation = undefined;
    state.competing = false;
    state.enabled = false;
  }

  /** Drop per-agent state so a disposed agent cannot be revived. */
  onAgentDisposed(agent: Agent): void {
    const state = this.states.get(agent);
    if (state === undefined) return;
    state.stopping = true;
    this.states.delete(agent);
  }

  /** An errored turn stops the loop when `stopOnError` is armed. */
  onAgentError(agent: Agent): void {
    const state = this.stateFor(agent);
    if (state.enabled && state.config.stopOnError === true) {
      this.log('loop mode stopped: its turn ended in error');
      this.disarm(state);
    }
  }

  /**
   * The idle boundary is where a continuation is queued.
   *
   * A human prompt that queued ahead of a reserved round wins: withdraw the
   * round so the loop's prompt is not stranded behind the human's.
   */
  onAgentStatus(agent: Agent, status: 'idle' | 'running'): void {
    const state = this.stateFor(agent);
    if (status !== 'idle') return;
    const reservation = state.reservation;
    if (reservation !== undefined && reservation.phase === 'queued' && state.competing) {
      state.reservation = undefined;
      try {
        agent.inbox.remove(reservation.messageId);
      } catch {
        // Best-effort: a cancelled splice cannot strand the human prompt.
      }
    }
    state.competing = false;
    this.requestDrive(state);
  }

  /** A non-loop message queued into the next turn marks it competing. */
  onInboxInserted(agent: Agent, message: UserMessage): void {
    if (!agent.inbox.nextTurn.some((candidate) => candidate.id === message.id)) return;
    if (isLoopSource(message.source)) return;
    const state = this.stateFor(agent);
    state.competing = true;
    const reservation = state.reservation;
    if (reservation !== undefined && reservation.phase === 'queued') reservation.stale = true;
  }

  /** The loop proposed its reserved round for a step. */
  onInboxClaimed(agent: Agent, message: UserMessage): void {
    const state = this.states.get(agent);
    const reservation = state?.reservation;
    if (state === undefined || reservation === undefined) return;
    if (sameReservation(message.content, message.source, reservation)) {
      reservation.phase = 'claimed';
    }
  }

  /** The reservation left the inbox without entering a step. */
  onInboxDiscarded(agent: Agent, message: UserMessage): void {
    const state = this.states.get(agent);
    const reservation = state?.reservation;
    if (state === undefined || reservation === undefined) return;
    if (sameReservation(message.content, message.source, reservation)) {
      reservation.cancelled = true;
    }
  }

  /** Durable session facts: which round ran, and why a turn closed. */
  onSessionEvent(session: Session, event: SessionEvent): void {
    const agent = this.ctx.agents.get(session.id);
    if (agent === undefined || agent.session !== session) return;
    const state = this.stateFor(agent);
    if (event.type === 'user/message' && isLoopSource(event.data.source)) {
      state.iteration = event.data.source.round;
      state.reservation = undefined;
      return;
    }
    if (event.type === 'turn/end') {
      if (!state.enabled) return;
      const reason = event.data.reason;
      if (reason.kind === 'error' && state.config.stopOnError === true) {
        this.log('loop mode stopped: its turn ended in error');
        this.disarm(state);
        return;
      }
      if (reason.kind === 'completed' && state.config.stopOnSuccess === true) {
        this.disarm(state);
      }
    }
  }

  /**
   * The step fence: the last gate before model spend.
   *
   * A round runs only when the exact message this driver reserved is still the
   * proposal and its budget is unspent; anything else is rejected so a stale,
   * cancelled, or overspent continuation cannot reach the model.
   */
  async onPreStep(
    payload: { agent: Agent; messages: UserMessage[]; signal: AbortSignal },
    next: () => Promise<PreStepDecision>
  ): Promise<PreStepDecision> {
    const { agent, messages, signal } = payload;
    const submitted = messages.find(
      (message): message is UserMessage & { source: { kind: 'dspi-loop'; round: number } } =>
        isLoopSource(message.source)
    );
    if (submitted === undefined) return next();
    const state = this.states.get(agent);
    const reservation = state?.reservation;
    if (
      state === undefined ||
      reservation === undefined ||
      !sameReservation(submitted.content, submitted.source, reservation)
    ) {
      this.restoreOthers(agent, messages, submitted.id);
      this.abandonReservation(state);
      return { kind: 'reject' };
    }
    let decision: PreStepDecision;
    try {
      decision = await next();
    } catch (error: unknown) {
      this.abandonReservation(state);
      throw error;
    }
    return this.admitDecision(state, agent, submitted, decision, signal.aborted);
  }

  /** Gate the waterfall's decision against the reservation and the abort signal. */
  private admitDecision(
    state: LoopState,
    agent: Agent,
    submitted: UserMessage & { source: { kind: 'dspi-loop'; round: number } },
    decision: PreStepDecision,
    aborted: boolean
  ): PreStepDecision {
    if (aborted) {
      if (decision.kind === 'enter') this.restoreOthers(agent, decision.messages, submitted.id);
      return decision;
    }
    if (decision.kind === 'reject') {
      this.abandonReservation(state);
      return decision;
    }
    if (!this.reservationValid(state, submitted.content, submitted.source)) {
      this.abandonReservation(state);
      this.restoreOthers(agent, decision.messages, submitted.id);
      return { kind: 'reject' };
    }
    return { ...decision, startsRequestSeries: true };
  }

  /** Release a reservation and re-arm the driver for the next round. */
  private abandonReservation(state: LoopState | undefined): void {
    if (state === undefined) return;
    state.reservation = undefined;
    this.requestDrive(state);
  }

  /**
   * The hook declaration for this driver.
   *
   * Returns the manifest rather than registering anything, so the host owns
   * registration, ordering, and teardown. Handler identity is the class method,
   * which keeps `audit` accurate and lets a second consumer reference the same
   * behaviour without duplicating it.
   */
  manifest(): HookManifest {
    // Arrow functions, so each handler closes over the driver instance that
    // produced the manifest; DSH dispatches them with its own `this`, which
    // must not reach the driver's state. Each handler is typed by the event's
    // own declaration through `HookListeners`, so a DSH signature change fails
    // here rather than at dispatch.
    return {
      on: this.buildHookListeners(),
      records: {
        [LOOP_RECORD_TYPE]: { enabled: false, config: {} },
      },
    };
  }

  private buildHookListeners(): NonNullable<HookManifest['on']> {
    // Arrow functions, so each handler closes over the driver instance that
    // produced the manifest; DSH dispatches them with its own `this`, which
    // must not reach the driver's state. Each handler is typed by the event's
    // own declaration through `HookListeners`, so a DSH signature change fails
    // here rather than at dispatch.
    return {
      ...this.buildAgentListeners(),
      ...this.buildInboxListeners(),
      'session/event': (session, event) => this.onSessionEvent(session, event),
      'agent/pre-step': (payload, next) => this.onPreStep(payload, next),
    };
  }

  private buildAgentListeners() {
    const onAgentCreated: NonNullable<HookListeners['agent/created']> = (payload) => {
      this.onAgentCreated(payload.agent);
    };
    const onAgentDisposed: NonNullable<HookListeners['agent/disposed']> = (payload) => {
      this.onAgentDisposed(payload.agent);
    };
    const onAgentError: NonNullable<HookListeners['agent/error']> = (payload) => {
      this.onAgentError(payload.agent);
    };
    const onAgentStatus: NonNullable<HookListeners['agent/status']> = (payload) => {
      this.onAgentStatus(payload.agent, payload.status);
    };
    return {
      'agent/created': onAgentCreated,
      'agent/disposed': onAgentDisposed,
      'agent/error': onAgentError,
      'agent/status': onAgentStatus,
    };
  }

  private buildInboxListeners() {
    const onInboxInserted: NonNullable<HookListeners['agent/inbox/inserted']> = (payload) => {
      this.onInboxInserted(payload.agent, payload.message);
    };
    const onInboxClaimed: NonNullable<HookListeners['agent/inbox/claimed']> = (payload) => {
      this.onInboxClaimed(payload.agent, payload.message);
    };
    const onInboxDiscarded: NonNullable<HookListeners['agent/inbox/discarded']> = (payload) => {
      this.onInboxDiscarded(payload.agent, payload.message);
    };
    return {
      'agent/inbox/inserted': onInboxInserted,
      'agent/inbox/claimed': onInboxClaimed,
      'agent/inbox/discarded': onInboxDiscarded,
    };
  }
}

export default LoopMode;
