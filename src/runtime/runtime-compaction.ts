/**
 * Runtime Compaction — extracted from Runtime class.
 * Handles session history summarization.
 */

import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';

export class RuntimeCompaction {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get compaction(): import('./contract.ts').CompactionEngine {
    const svc = this.ctx.get('compaction');
    if (!svc) throw new Error('Compaction service unavailable; deferred plugins not attached yet');
    return svc as import('./contract.ts').CompactionEngine;
  }

  private get activities(): import('./activities.ts').ActivitySet {
    const activities = this.ctx.get('activities') as import('./activities.ts').ActivitySet;
    if (!activities) throw new Error('ActivitySet unavailable; deferred plugins not attached yet');
    return activities;
  }

  /** Get the raw compaction engine for getters that need it. */
  getEngine(): import('./contract.ts').CompactionEngine {
    return this.compaction;
  }

  /** Check if compaction is needed and run it automatically. */
  async compactIfNeeded(
    agent: Agent,
    trigger: import('./contract.ts').CompactionTrigger,
    signal: AbortSignal,
  ): Promise<import('./contract.ts').CompactionResult | null> {
    const agentContext: import('./contract.ts').CompactionAgentContext = {
      session: agent.session,
      options: {
        provider: agent.model.current()?.provider,
        model: agent.model.current()?.model,
      },
    };
    return this.compaction.compactIfNeeded(agentContext, trigger, signal);
  }

  /** Explicitly trigger compaction now (for /compact command). */
  async compactNow(
    agent: Agent,
    signal: AbortSignal,
    sourceCommandId?: string,
  ): Promise<import('./contract.ts').CompactionResult | null> {
    return this.compaction.compactNow(
      this.compactAgentContext(agent, signal),
      signal,
      sourceCommandId as unknown as import('./contract.ts').CommandId | undefined,
    );
  }

  /**
   * The context a manual compaction runs in: the live session, the active
   * route, and a maintenance runner that borrows the activity tracker so a
   * compaction cannot fire while the agent is busy.
   */
  private compactAgentContext(
    agent: Agent,
    signal: AbortSignal,
  ): import('./contract.ts').ManualCompactAgentContext {
    const model = agent.model.current();
    return {
      session: agent.session,
      options: { provider: model?.provider, model: model?.model },
      runMaintenance: async <T>(task: (signal: AbortSignal) => Promise<T>): Promise<T> => {
        const activity = this.activities.add(new AbortController());
        try {
          return await task(AbortSignal.any([signal, activity.signal]));
        } finally {
          this.activities.delete(activity);
        }
      },
    };
  }
}
