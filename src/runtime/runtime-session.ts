/**
 * Runtime Session — extracted from Runtime class.
 * Handles session lifecycle: open, close, resume, model switching.
 */

import type { Context } from '@deepseek-ai/cordis';
import type { Agent, AgentHandle } from '@deepseek-ai/dsh-agent';
import type { Route, Callbacks } from './contract.ts';
import { SessionId } from '@deepseek-ai/dsh-session';
import { randomUUID } from 'node:crypto';
import type { ReasoningEffortId } from '@deepseek-ai/dsh-llm';
import type { AccountLimits } from '../utils/limits.ts';

/**
 * Providers whose models start at `high` reasoning unless the user (or the
 * route options) chose another level. Mirrors the route-wide `reasoning`
 * default in the llm-pi-ai provider profile, but selects the level explicitly
 * so the footer (`agent.model.current().reasoningEffort`) shows it.
 */
const DEFAULT_REASONING_EFFORTS: Readonly<Record<string, string>> = {
  'ofm-kilo': 'high',
  nvidia: 'high',
};
export function defaultReasoningEffort(provider: string): string | undefined {
  return DEFAULT_REASONING_EFFORTS[provider];
}

export class RuntimeSession {
  private readonly ctx: Context;
  private readonly options: import('./contract.ts').RuntimeOptions;

  constructor(ctx: Context, options: import('./contract.ts').RuntimeOptions = {}) {
    this.ctx = ctx;
    this.options = options;
  }

  private selectModel(agent: Agent, route: Route, reasoningEffort?: string) {
    const previous = agent.model.current();
    const effort =
      reasoningEffort ??
      (previous?.provider === route.provider && previous.model === route.model
        ? previous.reasoningEffort
        : undefined) ??
      defaultReasoningEffort(route.provider);
    agent.model.select({
      ...route,
      ...(effort ? { reasoningEffort: effort as unknown as ReasoningEffortId } : {}),
    });
  }

  private async buildAgentOptions(route: Route, options?: import('./contract.ts').RuntimeOptions) {
    // A fresh session never runs selectModel, so the per-provider default has
    // to land here or the footer's current.reasoningEffort stays empty.
    const reasoningEffort = options?.reasoningEffort ?? defaultReasoningEffort(route.provider);
    const agentOptions = {
      ...route,
      ...(reasoningEffort
        ? { reasoningEffort: reasoningEffort as unknown as ReasoningEffortId }
        : {}),
    };
    await this.ctx.llm.resolveCallConfig(agentOptions);
    return agentOptions;
  }

  async assertResumeAllowed(resume: string): Promise<void> {
    if (this.ctx.get('workspaceRegistry')?.archivedSessionIds.includes(SessionId(resume)))
      throw new Error('Session is archived. Run /restore.');
    const record = await this.ctx.get('sessionPersistence')?.stat(SessionId(resume));
    if (record?.header.origin === 'subagent')
      throw new Error('Resume the root session instead of a subagent.');
  }

  private async openHandle(
    route: Route,
    resume: string | undefined,
    agentOptions: object,
    reasoningEffort?: string
  ) {
    return resume
      ? await this.ctx.agents.resume({
          resumeSessionId: SessionId(resume),
          agentOptions,
          setup: (_scope, agent) => this.selectModel(agent, route, reasoningEffort),
        })
      : await this.ctx.agents.create({
          sessionId: SessionId('session-' + randomUUID().replaceAll('-', '')),
          meta: { cwd: this.options?.cwd },
          agentOptions,
        });
  }

  // State that Runtime manages but RuntimeSession needs access to
  private handle?: AgentHandle;
  private callbacks: Callbacks = {};
  private limits?: AccountLimits;

  setHandle(handle: AgentHandle): void {
    this.handle = handle;
  }

  getHandle(): AgentHandle | undefined {
    return this.handle;
  }

  setCallbacks(callbacks: Callbacks): void {
    this.callbacks = callbacks;
  }

  getCallbacks(): Callbacks {
    return this.callbacks;
  }

  setLimits(limits: AccountLimits | undefined): void {
    this.limits = limits;
  }

  getAgent(): Agent {
    if (!this.handle) throw new Error('No model selected. Run /model.');
    return this.handle.agent;
  }

  getSession(): import('@deepseek-ai/dsh-session').Session | undefined {
    return this.handle?.agent.session;
  }

  /** Core session open logic — returns the new handle. Runtime manages state. */
  async open(
    route: Route,
    callbacks: Callbacks,
    options: import('./contract.ts').RuntimeOptions = {}
  ): Promise<AgentHandle> {
    if (callbacks.resume) await this.assertResumeAllowed(callbacks.resume);
    const agentOptions = await this.buildAgentOptions(route, options);
    return this.openHandle(route, callbacks.resume, agentOptions, options.reasoningEffort);
  }

  /** Model switch on existing session. */
  switchModel(route: Route, reasoningEffort?: string): void {
    if (this.handle) {
      this.selectModel(this.getAgent(), route, reasoningEffort);
    }
  }

  /** Close the current session handle. */
  async close(): Promise<void> {
    if (this.handle) {
      await this.handle.dispose();
      this.handle = undefined;
    }
  }
}
