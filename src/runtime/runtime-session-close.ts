/**
 * Session close / cancel for the runtime.
 *
 * Extracted from `runtime.ts` God Object (see P1-2). Handles `cancel()`,
 * `close()` and `releaseSessionResources()` — cancelling the in-turn agent
 * work, disposing the session handle, and revoking every granted hook /
 * activity. No session lifecycle state of its own.
 */
import type { Agent, AgentHandle } from '@deepseek-ai/dsh-agent';
import { traceDelegateOperation } from './operation-trace.ts';

/** Dependencies injected by the owning Runtime. */
export interface RuntimeSessionCloseDeps {
  getHandle: () => AgentHandle | undefined;
  setHandle: (handle: AgentHandle | undefined) => void;
  getClosing: () => Promise<void> | undefined;
  setClosing: (value: Promise<void> | undefined) => void;
  getActivity: () => AbortController | undefined;
  setActivity: (controller: AbortController | undefined) => void;
  agent: () => Agent;
  abortActivities: () => void;
  waitForTreeWork: (agent: Agent) => Promise<unknown>;
  loopMode: { stop: (agent: Agent) => void };
  vibeMode: { stop: (agent: Agent) => void };
  runtimeHooks: { dispose: () => void };
  runtimeSession: { close: () => Promise<void> };
  disposeHandle: (handle: AgentHandle) => Promise<void>;
}

/** Cancels, closes and releases a runtime session. */
export class RuntimeSessionClose {
  private readonly deps: RuntimeSessionCloseDeps;

  constructor(deps: RuntimeSessionCloseDeps) {
    this.deps = deps;
  }

  /** Wait until the agent is idle and no subagent tree work remains. */
  async waitForIdle(): Promise<void> {
    traceDelegateOperation('sessionClose', 'waitForIdle');
    const agent = this.deps.agent();
    while (true) {
      await agent.whenIdle();
      const seq = agent.session.seq;
      const children = await this.deps.waitForTreeWork(agent);
      if (!children && agent.status === 'idle' && agent.session.seq === seq) return;
    }
  }

  /** Cancel the in-turn agent work and wait for it to drain. */
  async cancel(): Promise<void> {
    traceDelegateOperation('sessionClose', 'cancel');
    this.deps.abortActivities();
    this.deps.getActivity()?.abort();
    this.deps.agent().cancel({ kind: 'user' });
    await this.waitForIdle();
  }

  /** Close the live session: release resources, dispose the handle, close the session. */
  async close(): Promise<void> {
    traceDelegateOperation('sessionClose', 'close');
    const closing = this.deps.getClosing();
    if (closing) return closing;
    const handle = this.deps.getHandle();
    if (!handle) return;
    this.releaseSessionResources();
    const closingPromise = this.deps.disposeHandle(handle);
    this.deps.setClosing(closingPromise);
    try {
      await closingPromise;
    } finally {
      if (this.deps.getHandle() === handle) this.deps.setHandle(undefined);
      await this.deps.runtimeSession.close();
      this.deps.setClosing(undefined);
    }
  }

  /**
   * Drop everything bound to the session being closed: the loop and vibe
   * continuations, granted hooks, and tracked activities. Best-effort
   * by design: a half-initialized handle must not block close.
   */
  releaseSessionResources(): void {
    const handle = this.deps.getHandle();
    if (handle !== undefined) {
      this.deps.loopMode.stop(handle.agent);
      this.deps.vibeMode.stop(handle.agent);
    }
    this.deps.runtimeHooks.dispose();
    this.deps.abortActivities();
    this.deps.getActivity()?.abort();
  }
}
