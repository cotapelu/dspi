import { describe, expect, it, vi } from 'vitest';
import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type {
  CreateGoalRequest,
  EditGoalRequest,
  GoalBlockReason,
  GoalRef,
  GoalService,
  GoalView,
} from '../src/runtime/contract.ts';
import { RuntimeGoals } from '../src/runtime/runtime-goals.ts';

/**
 * Mock-boundary sentinel for opaque goal argument types. The delegation
 * contract under test is argument pass-through, so the sentinel identity is
 * what matters, never its shape.
 */
function sentinel<T>(): T {
  return undefined as unknown as T;
}

function makeGoalsService() {
  return {
    get: vi.fn(),
    disarm: vi.fn(),
    create: vi.fn(),
    edit: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    complete: vi.fn(),
    block: vi.fn(),
    clear: vi.fn(),
  };
}

function makeCtx(goals: unknown): Context {
  return {
    get: vi.fn((key: string) => (key === 'goals' ? goals : undefined)),
  } as unknown as Context;
}

describe('RuntimeGoals', () => {
  it('throws when the goals service is not attached yet', () => {
    const goals = new RuntimeGoals(makeCtx(undefined));
    expect(() => goals.getGoals()).toThrow(
      'Goal service unavailable; deferred plugins not attached yet'
    );
    expect(() => goals.getGoal(sentinel<Agent>())).toThrow('Goal service unavailable');
  });

  it('getGoals returns the attached service', () => {
    const service = makeGoalsService();
    expect(new RuntimeGoals(makeCtx(service)).getGoals()).toBe(service);
  });

  it('getGoal forwards the agent', () => {
    const service = makeGoalsService();
    const view = sentinel<GoalView>();
    service.get.mockReturnValue(view);
    const agent = sentinel<Agent>();
    const result = new RuntimeGoals(makeCtx(service)).getGoal(agent);
    expect(service.get).toHaveBeenCalledWith(agent);
    expect(result).toBe(view);
  });

  it('disarmGoal forwards the agent', () => {
    const service = makeGoalsService();
    const view = sentinel<GoalView>();
    service.disarm.mockReturnValue(view);
    const agent = sentinel<Agent>();
    const result = new RuntimeGoals(makeCtx(service)).disarmGoal(agent);
    expect(service.disarm).toHaveBeenCalledWith(agent);
    expect(result).toBe(view);
  });

  it('createGoal forwards agent and request', () => {
    const service = makeGoalsService();
    const view = sentinel<GoalView>();
    service.create.mockReturnValue(view);
    const agent = sentinel<Agent>();
    const request = sentinel<CreateGoalRequest>();
    const result = new RuntimeGoals(makeCtx(service)).createGoal(agent, request);
    expect(service.create).toHaveBeenCalledWith(agent, request);
    expect(result).toBe(view);
  });

  it('editGoal forwards agent, ref and request', () => {
    const service = makeGoalsService();
    const view = sentinel<GoalView>();
    service.edit.mockReturnValue(view);
    const agent = sentinel<Agent>();
    const ref = sentinel<GoalRef>();
    const request = sentinel<EditGoalRequest>();
    const result = new RuntimeGoals(makeCtx(service)).editGoal(agent, ref, request);
    expect(service.edit).toHaveBeenCalledWith(agent, ref, request);
    expect(result).toBe(view);
  });

  it('pauseGoal forwards agent and ref', () => {
    const service = makeGoalsService();
    const view = sentinel<GoalView>();
    service.pause.mockReturnValue(view);
    const agent = sentinel<Agent>();
    const ref = sentinel<GoalRef>();
    const result = new RuntimeGoals(makeCtx(service)).pauseGoal(agent, ref);
    expect(service.pause).toHaveBeenCalledWith(agent, ref);
    expect(result).toBe(view);
  });

  it('resumeGoal forwards agent and ref', () => {
    const service = makeGoalsService();
    const view = sentinel<GoalView>();
    service.resume.mockReturnValue(view);
    const agent = sentinel<Agent>();
    const ref = sentinel<GoalRef>();
    const result = new RuntimeGoals(makeCtx(service)).resumeGoal(agent, ref);
    expect(service.resume).toHaveBeenCalledWith(agent, ref);
    expect(result).toBe(view);
  });

  it('completeGoal forwards agent and ref', () => {
    const service = makeGoalsService();
    const view = sentinel<GoalView>();
    service.complete.mockReturnValue(view);
    const agent = sentinel<Agent>();
    const ref = sentinel<GoalRef>();
    const result = new RuntimeGoals(makeCtx(service)).completeGoal(agent, ref);
    expect(service.complete).toHaveBeenCalledWith(agent, ref);
    expect(result).toBe(view);
  });

  it('blockGoal forwards agent, ref and reason', () => {
    const service = makeGoalsService();
    const view = sentinel<GoalView>();
    service.block.mockReturnValue(view);
    const agent = sentinel<Agent>();
    const ref = sentinel<GoalRef>();
    const reason = sentinel<GoalBlockReason>();
    const result = new RuntimeGoals(makeCtx(service)).blockGoal(agent, ref, reason);
    expect(service.block).toHaveBeenCalledWith(agent, ref, reason);
    expect(result).toBe(view);
  });

  it('clearGoal forwards agent and ref, returning the ref not a view', () => {
    const service = makeGoalsService();
    const ref = sentinel<GoalRef>();
    service.clear.mockReturnValue(ref);
    const agent = sentinel<Agent>();
    const result = new RuntimeGoals(makeCtx(service)).clearGoal(agent, ref);
    expect(service.clear).toHaveBeenCalledWith(agent, ref);
    expect(result).toBe(ref);
  });
});
