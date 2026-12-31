import { describe, expect, it } from 'vitest';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { ReasoningEffortId } from '@deepseek-ai/dsh-llm';
import { selectModel } from '../src/runtime/runtime-session-select.ts';

describe('selectModel', () => {
  let selected:
    | { model: string; provider: string; reasoningEffort?: ReasoningEffortId }
    | undefined;

  const agent = {
    model: {
      current: () => undefined,
      select: (params: {
        model: string;
        provider: string;
        reasoningEffort?: ReasoningEffortId;
      }) => {
        selected = params;
      },
    },
  } as unknown as Agent;

  const deps = {
    reasoningEffort: undefined as ReasoningEffortId | undefined,
    defaultReasoningEffort: (_provider: string) => undefined as ReasoningEffortId | undefined,
  };

  it('selects the route with no effort when nothing pinned', () => {
    agent.model.current = () => undefined;
    selectModel(agent, { model: 'm-1', provider: 'p-1' }, deps);
    expect(selected).toEqual({ model: 'm-1', provider: 'p-1' });
  });

  it('reuses previous reasoning effort when provider+model unchanged', () => {
    agent.model.current = () =>
      ({ model: 'm-1', provider: 'p-1', reasoningEffort: 'high' }) as unknown as {
        model: string;
        provider: string;
        reasoningEffort: ReasoningEffortId;
      };
    selectModel(agent, { model: 'm-1', provider: 'p-1' }, deps);
    expect(selected?.reasoningEffort).toBe('high');
  });

  it('uses pinned global effort when set', () => {
    agent.model.current = () => ({ model: 'm-2', provider: 'p-2' });
    deps.reasoningEffort = 'low' as unknown as ReasoningEffortId;
    selectModel(agent, { model: 'm-2', provider: 'p-2' }, deps);
    expect(selected?.reasoningEffort).toBe('low');
  });

  it('falls back to provider default when route changes', () => {
    agent.model.current = () =>
      ({ model: 'm-1', provider: 'p-1', reasoningEffort: 'high' }) as unknown as {
        model: string;
        provider: string;
        reasoningEffort: ReasoningEffortId;
      };
    deps.reasoningEffort = undefined;
    deps.defaultReasoningEffort = (_provider: string) => 'medium' as unknown as ReasoningEffortId;
    selectModel(agent, { model: 'm-2', provider: 'p-2' }, deps);
    expect(selected?.reasoningEffort).toBe('medium');
  });
});
