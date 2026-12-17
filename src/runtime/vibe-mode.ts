/**
 * Vibe mode: a session profile that lets the agent delegate aggressively.
 *
 * ## What this is, and why it is not the old stub
 *
 * The deleted `interactive-mode/vibe-mode.ts` was 151 lines whose entire
 * implementation was two flag assignments — `activateVibeTools()` set
 * `vibeToolsActive = true` under a comment reading *"In a full implementation,
 * this would register special tools"*. There was no tool, no subagent, no
 * integration point, and nothing to preserve.
 *
 * So this is a definition rather than a restoration. Vibe mode means:
 *
 * 1. **The agent is told it may delegate**, through a system-prompt context
 *    that is present only while the mode is armed. The prompt is the mechanism
 *    DSH actually uses for behavioural profiles; there is no "mode" bit inside
 *    the machine to flip.
 * 2. **The session shows it is armed**, through a durable plugin record, so a
 *    resumed conversation reads back in the same mode it was left in.
 * 3. **Nothing is spawned by the mode itself.** Subagents are the model's
 *    choice, made through the `subagent` tool at runtime — the same as any
 *    other turn. A mode that spawned children behind the user's back would be
 *    spending tokens with no turn boundary to stop at.
 *
 * ## What it deliberately does not do
 *
 * It does not register tools (the old stub's intent), because a tool is a
 * durable API surface and "vibe-check" was never a specified tool. It does not
 * count subagents (the old stub's other intent), because a counter nobody reads
 * is not observability. If a real capability is wanted later, it lands as a
 * `tools:` entry in this module's manifest — which is the point of the hook
 * foundation.
 *
 * @module dspi/vibe-mode
 */

import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import { appendPluginRecord, pluginRecordOf } from '@deepseek-ai/dsh-session-store';
import type { SessionEvent } from '@deepseek-ai/dsh-session';
import type { AssembleContext } from '@deepseek-ai/dsh-system-prompt';

import type { HookManifest } from './hook-manifest.ts';
import { HookHost } from './hook-host.ts';

/** Durable record type: the grammar `dsh-session` requires is `plugin:<seg>/<seg>`. */
export const VIBE_RECORD_TYPE = 'plugin:dspi/vibe-mode';

/** How much latitude the prompt grants. */
export type VibeLevel = 'explore' | 'build' | 'anything';

/** One durable record as it enters the log. */
export interface VibeRecordData {
  readonly enabled: boolean;
  readonly level: VibeLevel;
}

/**
 * Declare the record outside `SessionEventMap`, where plugin records live.
 *
 * This is what makes `HookManifest.records` type-safe for this driver: an
 * undeclared payload shape is a compile error rather than a silently unread
 * record.
 */
declare module '@deepseek-ai/dsh-session' {
  interface PluginRecordMap {
    [VIBE_RECORD_TYPE]: VibeRecordData;
  }
}

/** The prompt text one level grants. Pure, so the level's wording is testable. */
export function renderVibePrompt(level: VibeLevel): string {
  switch (level) {
    case 'explore':
      return 'Vibe mode (explore) is on: delegate freely to subagents to survey options before committing to one. Prefer a cheap survey over an expensive guess, and report what you found rather than what you built.';
    case 'build':
      return 'Vibe mode (build) is on: you may delegate implementation-sized work to subagents in parallel. Keep each child small enough to review, and reconcile their results yourself rather than passing them through.';
    case 'anything':
      return 'Vibe mode (anything) is on: autonomous subagents may explore, experiment, and implement changes with minimal supervision. State your intent, keep each child reviewable, and stop when the work is genuinely done.';
  }
}

/** Read the durable vibe configuration out of one event, if it is ours. */
export function readVibeRecord(event: SessionEvent): VibeRecordData | undefined {
  const record = pluginRecordOf(event);
  if (record === undefined || record.type !== VIBE_RECORD_TYPE) return undefined;
  const data = record.data as Partial<VibeRecordData> | undefined;
  if (data === null || typeof data !== 'object') return undefined;
  const level = data.level;
  return {
    enabled: data.enabled === true,
    level: level === 'explore' || level === 'build' || level === 'anything' ? level : 'build',
  };
}

/** Process-local vibe state for one exact agent lifecycle. */
interface VibeState {
  readonly agent: Agent;
  enabled: boolean;
  level: VibeLevel;
}

/**
 * Event-driven vibe profile.
 *
 * One instance serves one `Context`; state is per-agent, so a subagent does
 * not inherit the parent's mode. Like loop mode, it declares a manifest and
 * registers nothing itself.
 *
 * ## Why installation is deferred
 *
 * `systemPrompt` is a Phase 2 service: it is not in `RUNTIME_SERVICE_NAMES`, so
 * it is not injected into the Runtime's context at construction. Reading
 * `ctx.systemPrompt` before the deferred plugins mount fails with cordis'
 * "cannot get property … without inject". The prompt context this mode
 * contributes is the only part that needs a service, so the mode installs it
 * **on first arming**, by which point the services the UI itself already needed
 * are mounted.
 *
 * Registering it later, rather than adding `systemPrompt` to the eager service
 * list, keeps the boot ordering unchanged — and one registration shared by
 * every agent is cheap to defer.
 */
export class VibeMode {
  private readonly states = new Map<Agent, VibeState>();
  private installed: (() => void) | undefined;
  private readonly ctx: Context;
  private host: HookHost | undefined;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  /**
   * Install the prompt contribution, once, and return a disposer.
   *
   * Called on the first `start()`, not from the constructor, so the Runtime can
   * be constructed before the deferred plugins mount.
   */
  install(): () => void {
    if (this.installed !== undefined) return this.installed;
    const host = new HookHost(this.ctx);
    const grant = host.grant('dspi.vibe-mode', this.manifest());
    this.host = host;
    const dispose = (): void => {
      grant.dispose();
      for (const state of this.states.values()) state.enabled = false;
      this.states.clear();
      this.installed = undefined;
      this.host = undefined;
    };
    this.installed = dispose;
    return dispose;
  }

  /** Arm the mode for one agent, replacing any previous level. */
  /**
   * Arm the mode for one agent, replacing any previous level.
   *
   * Arms in-process regardless of whether the prompt context could be
   * registered — the durable record is written first so the mode survives a
   * restart even if this process never reaches assembly — but a failed
   * registration is reported rather than swallowed, because a mode whose prompt
   * never renders would otherwise look armed while doing nothing.
   */
  start(agent: Agent, level: VibeLevel = 'build'): void {
    const state = this.stateFor(agent);
    state.enabled = true;
    state.level = level;
    this.persist(state);
    if (this.installed === undefined) this.install();
  }

  /** Stop the mode for one agent. */
  stop(agent: Agent): void {
    const state = this.states.get(agent);
    if (state === undefined) return;
    state.enabled = false;
    this.persist(state);
  }

  /** Read the mode's live status for one agent. */
  status(agent: Agent): { enabled: boolean; level: VibeLevel } {
    const state = this.states.get(agent);
    if (state === undefined) return { enabled: false, level: 'build' };
    return { enabled: state.enabled, level: state.level };
  }

  /** Remove every listener and drop all per-agent state. */
  dispose(): void {
    this.installed?.();
  }

  /**
   * The hook declaration for this driver.
   *
   * The prompt contribution is a `context`, not a `section`: contexts are
   * resolved per assembly and contribute nothing when empty, so the text is
   * present exactly while the mode is armed for the assembling agent — with no
   * registration to add and remove on each toggle.
   */
  manifest(): HookManifest {
    const resolve = (context: AssembleContext): string => {
      const agent = context.agent;
      if (agent === undefined) return '';
      const state = this.states.get(agent);
      if (state === undefined || !state.enabled) return '';
      return renderVibePrompt(state.level);
    };
    return {
      on: {
        'agent/created': (payload: { agent: Agent }) => {
          // A fresh lifecycle starts disarmed; the durable record is adopted so
          // a resumed session reports the mode it was left in.
          const state = this.stateFor(payload.agent);
          const durable = this.durableConfig(state);
          state.level = durable?.level ?? state.level;
          state.enabled = durable?.enabled ?? false;
        },
        'agent/disposed': (payload: { agent: Agent }) => {
          this.states.delete(payload.agent);
        },
      },
      contexts: [{ name: 'dspi-vibe', order: 40, text: resolve }],
      records: {
        [VIBE_RECORD_TYPE]: { enabled: false, level: 'build' },
      },
    };
  }

  private stateFor(agent: Agent): VibeState {
    const existing = this.states.get(agent);
    if (existing !== undefined) return existing;
    const state: VibeState = { agent, enabled: false, level: 'build' };
    this.states.set(agent, state);
    return state;
  }

  /** Read the durable configuration back, tolerating an absent session. */
  private durableConfig(state: VibeState): VibeRecordData | undefined {
    try {
      let latest: VibeRecordData | undefined;
      for (const event of state.agent.session.snapshotEvents()) {
        const record = readVibeRecord(event);
        if (record !== undefined) latest = record;
      }
      return latest;
    } catch {
      return undefined;
    }
  }

  /** Write the durable record, tolerating an unenterable session. */
  private persist(state: VibeState): void {
    try {
      appendPluginRecord(state.agent.session, VIBE_RECORD_TYPE, {
        enabled: state.enabled,
        level: state.level,
      });
    } catch {
      // A mode that cannot persist is still usable in-process.
    }
  }
}

export default VibeMode;
