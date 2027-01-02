/**
 * Session open / model switch for the runtime.
 *
 * Extracted from `runtime.ts` God Object (see P1-2). Handles opening a new
 * session, switching model on an already-attached session, and resetting
 * connection/limits/auth state. Delegates session machinery to
 * `./runtime-session.ts` and state mutation to injected accessors — no
 * session lifecycle state of its own.
 */
import type { Context } from '@deepseek-ai/cordis';
import type { Agent, AgentHandle } from '@deepseek-ai/dsh-agent';
import type { Session } from '@deepseek-ai/dsh-session';
import type { AccountLimits } from '../utils/limits.ts';
import type { Callbacks, Route, RuntimeOptions } from './contract.ts';
import type { RuntimeSession } from './runtime-session.ts';
import { traceDelegateOperation } from './operation-trace.ts';

/** Dependencies injected by the owning Runtime. */
export interface RuntimeSessionOpenDeps {
  ctx: Context;
  agent: () => Agent;
  session: () => Session | undefined;
  options: RuntimeOptions;
  runtimeSession: RuntimeSession;
  // State accessors
  getCallbacks: () => Callbacks;
  setCallbacks: (callbacks: Callbacks) => void;
  getConnectionFacts: () => unknown;
  setConnectionFacts: (value: unknown) => void;
  getLimits: () => AccountLimits | undefined;
  setLimits: (value: AccountLimits | undefined) => void;
  getAuthFailed: () => boolean;
  setAuthFailed: (value: boolean) => void;
  getHandle: () => AgentHandle | undefined;
  setHandle: (handle: AgentHandle) => void;
  // Actions
  close: () => Promise<void>;
  selectModel: (agent: Agent, route: Route) => void;
}

/** Opens a route / session, or switches model on the live session. */
export class RuntimeSessionOpen {
  private readonly deps: RuntimeSessionOpenDeps;

  constructor(deps: RuntimeSessionOpenDeps) {
    this.deps = deps;
  }

  /** Open `route`, returning the session id. */
  async open(route: Route, callbacks: Callbacks = {}): Promise<string> {
    traceDelegateOperation('sessionOpen', 'open');
    this.deps.setConnectionFacts(undefined);
    this.deps.setLimits(undefined);
    // Re-opening the session already attached is a model switch, not a resume:
    // select on the live agent and skip the session machinery entirely.
    if (callbacks.resume !== undefined && this.deps.session()?.id === callbacks.resume) {
      return this.switchModelAndReturnId(route, callbacks);
    }
    await this.openNewSession(route, callbacks);
    return this.deps.agent().session.id;
  }

  /** Switch model on the live session without touching session machinery. */
  private switchModelAndReturnId(route: Route, callbacks: Callbacks): string {
    this.deps.runtimeSession.switchModel(route, this.deps.options.reasoningEffort);
    this.deps.setCallbacks(callbacks);
    this.deps.setAuthFailed(false);
    return this.deps.agent().session.id;
  }

  /** Open a fresh session, closing the previous one first. */
  private async openNewSession(route: Route, callbacks: Callbacks): Promise<void> {
    if (callbacks.resume) {
      await this.deps.runtimeSession.assertResumeAllowed(callbacks.resume);
    }
    await this.deps.close();
    this.deps.setCallbacks(callbacks);
    this.deps.setAuthFailed(false);
    const handle = await this.deps.runtimeSession.open(route, callbacks, this.deps.options);
    this.deps.setHandle(handle);
    this.deps.runtimeSession.setHandle(handle);
    this.deps.runtimeSession.setCallbacks(callbacks);
    this.deps.runtimeSession.setLimits(this.deps.getLimits());
  }
}
