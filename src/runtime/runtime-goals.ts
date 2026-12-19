/**
 * Runtime Goals — extracted from Runtime class.
 * Handles session goals.
 */

import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';

export class RuntimeGoals {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get goals(): import('./contract.ts').GoalService {
    const svc = this.ctx.get('goals');
    if (!svc) throw new Error('Goal service unavailable; deferred plugins not attached yet');
    return svc as import('./contract.ts').GoalService;
  }

  /** Expose the raw goals service for getters that need it. */
  getGoals(): import('./contract.ts').GoalService {
    return this.goals;
  }

  /** Get current goal. */
  getGoal(agent: Agent): import('./contract.ts').GoalView | undefined {
    return this.goals.get(agent);
  }

  /** Disarm current goal. */
  disarmGoal(agent: Agent): import('./contract.ts').GoalView | undefined {
    return this.goals.disarm(agent);
  }

  /** Create a new goal. */
  createGoal(
    agent: Agent,
    request: import('./contract.ts').CreateGoalRequest,
  ): import('./contract.ts').GoalView {
    return this.goals.create(agent, request);
  }

  /** Edit current goal. */
  editGoal(
    agent: Agent,
    ref: import('./contract.ts').GoalRef,
    request: import('./contract.ts').EditGoalRequest,
  ): import('./contract.ts').GoalView {
    return this.goals.edit(agent, ref, request);
  }

  /** Pause current goal. */
  pauseGoal(agent: Agent, ref: import('./contract.ts').GoalRef): import('./contract.ts').GoalView {
    return this.goals.pause(agent, ref);
  }

  /** Resume current goal. */
  resumeGoal(agent: Agent, ref: import('./contract.ts').GoalRef): import('./contract.ts').GoalView {
    return this.goals.resume(agent, ref);
  }

  /** Complete current goal. */
  completeGoal(
    agent: Agent,
    ref: import('./contract.ts').GoalRef,
  ): import('./contract.ts').GoalView {
    return this.goals.complete(agent, ref);
  }

  /** Block current goal. */
  blockGoal(
    agent: Agent,
    ref: import('./contract.ts').GoalRef,
    reason: import('./contract.ts').GoalBlockReason,
  ): import('./contract.ts').GoalView {
    return this.goals.block(agent, ref, reason);
  }

  /** Clear current goal. */
  clearGoal(agent: Agent, ref: import('./contract.ts').GoalRef): import('./contract.ts').GoalRef {
    return this.goals.clear(agent, ref);
  }
}
