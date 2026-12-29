/**
 * The event-driven loop driver class — per-agent state, the drive scheduler,
 * the public event handlers, and the lifecycle API. Helpers: ./loop-mode-core.ts;
 * hook manifest: ./loop-mode-manifest.ts.
 */
import type { Context } from '@deepseek-ai/cordis';
import type { Agent, PreStepDecision } from '@deepseek-ai/dsh-agent';
import type { HookManifest } from './hook-manifest.ts';
import { HookHost } from './hook-host.ts';
import { appendPluginRecord } from '@deepseek-ai/dsh-session-store';
import type { Session, SessionEvent, UserMessage } from '@deepseek-ai/dsh-session';
import { createUserMessage } from '@deepseek-ai/dsh-llm/message';
import type { ContentBlock, MessageSource } from '@deepseek-ai/dsh-llm';
import { buildLoopManifest } from './loop-mode-manifest.ts';
import {
  FIBER_STATE_ACTIVE,
  LOOP_ITERATION_DELAY_MS,
  LOOP_RECORD_TYPE,
  buildLoopStatus,
  describe,
  isLoopSource,
  loopLimitReached,
  normalizeConfig,
  readLoopRecord,
  renderLoopPrompt,
  sameReservation,
  sleep,
  type LoopConfig,
  type LoopRecordData,
  type LoopState,
  type LoopStatus,
} from './loop-mode-core.ts';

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
    return buildLoopStatus(this.states.get(agent));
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

  /** The hook declaration — built by ./loop-mode-manifest.ts. */
  manifest(): HookManifest {
    return buildLoopManifest(this);
  }
}

export default LoopMode;
