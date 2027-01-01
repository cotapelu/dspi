/**
 * Runtime connection probe — the one-token model test, the footer's connection
 * check, and the measured connection facts, split out of ./runtime-auth.ts.
 */

import type { Context } from '@deepseek-ai/cordis';
import type { Agent, AgentHandle } from '@deepseek-ai/dsh-agent';
import type { TokenUsage } from '@deepseek-ai/dsh-llm';
import { SessionId } from '@deepseek-ai/dsh-session';
import { isAuthFailure } from '../runtime-events.ts';
import { ActivitySet } from './activities.ts';
import { isProbeDelta, type ProbeState } from './runtime-utils.ts';
import type { ModelConnectionTestResult } from './contract.ts';

/** What Host hands this module so it can touch the live agent and the runtime. */
export interface ProbeHost {
  readonly ctx: Context;
  readonly options: { signal?: AbortSignal };
  agentHandle: () => AgentHandle | undefined;
  /** Cancellable work owned by the runtime, so a probe tracks its activity. */
  activities: ActivitySet;
  setAuthFailed(value: boolean): void;
  authenticate(
    signal?: AbortSignal,
    options?: { provider?: string; reauthenticate?: boolean }
  ): Promise<string | undefined>;
}

export class RuntimeAuthProbe {
  private readonly host: ProbeHost;
  /** The last connection probe's facts (window, usage, speed). */
  connection?: {
    contextWindow?: number;
    latest?: TokenUsage;
    generationMs?: number;
    outputTokensPerSecond?: number;
  };

  constructor(host: ProbeHost) {
    this.host = host;
  }

  private get ctx(): Context {
    return this.host.ctx;
  }
  private get options() {
    return this.host.options;
  }
  private get agent(): Agent {
    const h = this.host.agentHandle();
    if (!h) throw new Error('No model selected. Run /model.');
    return h.agent;
  }

  private trackActivity(controller: AbortController): AbortController {
    return this.host.activities.add(controller);
  }

  /** Cancellable work runs under its own tracked activity, capping the runtime's. */
  private async withProbeActivity<T>(
    callerSignal: AbortSignal | undefined,
    body: (signal: AbortSignal) => Promise<T>
  ): Promise<T> {
    const activity = this.trackActivity(new AbortController());
    const signal = callerSignal
      ? AbortSignal.any([callerSignal, activity.signal])
      : activity.signal;
    try {
      return await body(signal);
    } finally {
      this.host.activities.delete(activity);
    }
  }

  /**
   * Test a specific provider/model connection by sending a minimal request.
   * This is used by the model selector to verify a route works before selecting it.
   */
  async testModelConnection(
    provider: string,
    model: string,
    signal?: AbortSignal
  ): Promise<ModelConnectionTestResult> {
    return this.withProbeActivity(signal, async (combined) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        const probe = await this.probeModelStream(provider, model, combined);
        if (await this.reauthForRetry(probe.failure, attempt, combined, provider)) continue;
        if (probe.failure)
          return { ok: false, error: `[${probe.failure.code}] ${probe.failure.message}` };
        if (!probe.finished) return { ok: false, error: 'Model connection check did not finish.' };
        return { ok: true };
      }
      return { ok: false, error: 'Max retries exceeded' };
    });
  }

  /** Re-authenticate after a first-attempt auth failure; `true` means retry the probe. */

  /** Send one token and report the first-token timing plus the finish failure. */
  private async probeModelStream(
    provider: string,
    model: string,
    signal: AbortSignal
  ): Promise<{
    firstToken?: number;
    failure?: { code: string; status?: number; message: string };
    finished: boolean;
  }> {
    const state = await this.runProbeStream({
      provider,
      model,
      sessionId: this.agent?.session?.id ?? 'test',
      signal,
    });
    return { firstToken: state.firstToken, failure: state.failure, finished: state.finished };
  }

  /**
   * One one-token probe request, folded into timing + outcome. Shared by the
   * model-connection test and the footer's connection check — both send the
   * same "Reply with OK." request and read the same chunks.
   */
  private async runProbeStream(request: {
    provider: string;
    model: string;
    sessionId: SessionId | string;
    signal: AbortSignal;
  }): Promise<ProbeState> {
    const state: ProbeState = { finished: false };
    for await (const chunk of this.ctx.llm.stream({
      provider: request.provider,
      model: request.model,
      // The probe's synthetic 'test' id and the live session id are both valid
      // at this seam; the stream only uses it for bookkeeping.
      sessionId: SessionId(request.sessionId),
      messages: [{ role: 'user', content: [{ type: 'text', text: 'Reply with OK.' }] }],
      maxTokens: 1,
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(30_000)]),
    }))
      this.probeChunk(chunk, state);
    return state;
  }

  /** Fold one probe chunk into the accumulated timing, usage, and outcome. */
  private probeChunk(chunk: unknown, state: ProbeState): void {
    const c = chunk as {
      type: string;
      text?: string;
      usage?: TokenUsage;
      reason?: { kind: string; failure?: { code: string; status?: number; message: string } };
    };
    if (isProbeDelta(c) && c.text) state.firstToken ??= performance.now();
    if (c.type === 'usage') state.latest = c.usage;
    if (c.type === 'finish') {
      state.finished = true;
      state.finishedAt = performance.now();
      if (c.reason?.kind === 'error' || c.reason?.kind === 'aborted')
        state.failure = c.reason.failure;
    }
  }

  /** Run one connection probe under a tracked activity. Called by the status row. */
  async probeConnection(): Promise<void> {
    return this.withProbeActivity(this.options.signal, (signal) => this.connectionProbe(signal));
  }

  /** One probe (with one auth-failure retry) that records the connection facts. */
  private async connectionProbe(signal: AbortSignal): Promise<void> {
    const current = this.agent.model.current();
    if (!current) throw new Error('No model selected. Run /model.');
    for (let attempt = 0; attempt < 2; attempt++) {
      const state = await this.runProbeStream({
        provider: current.provider,
        model: current.model,
        sessionId: this.agent.session.id,
        signal,
      });
      // The footer's check marks the route's auth as failed so later stats refuse;
      // the model-selector probe does not — a dead key there is not a session fault.
      if (state.failure && isAuthFailure(state.failure)) this.host.setAuthFailed(true);
      if (await this.reauthForRetry(state.failure, attempt, signal, current.provider)) continue;
      if (state.failure) throw new Error(`[${state.failure.code}] ${state.failure.message}`);
      if (!state.finished) throw new Error('Model connection check did not finish.');
      await this.recordConnection(state, current, signal);
      this.host.setAuthFailed(false);
      return;
    }
  }

  /**
   * An auth failure on the first attempt re-authenticates and asks for a retry
   * (the new credential may fix the route); `true` means "try the probe again".
   * Shared by the footer's connection check and the model-connection test.
   */
  private async reauthForRetry(
    failure: { code: string; status?: number; message: string } | undefined,
    attempt: number,
    signal: AbortSignal,
    provider: string
  ): Promise<boolean> {
    if (!failure || !isAuthFailure(failure) || attempt !== 0) return false;
    await this.host.authenticate(signal, { provider, reauthenticate: true });
    return true;
  }

  /** Store the measured connection facts (window, usage, speed) for the footer. */
  private async recordConnection(
    state: { firstToken?: number; finishedAt?: number; latest?: TokenUsage },
    current: { provider: string; model: string },
    signal: AbortSignal
  ): Promise<void> {
    const info = await this.ctx.llm.resolveModelInfo(current.provider, current.model, signal);
    const { firstToken, finishedAt, latest } = state;
    const generationMs =
      firstToken === undefined || finishedAt === undefined ? undefined : finishedAt - firstToken;
    this.connection = {
      contextWindow: info.context?.contextWindow,
      latest,
      generationMs,
      outputTokensPerSecond:
        latest && generationMs ? (latest.outputTokens * 1000) / generationMs : undefined,
    };
  }
}
