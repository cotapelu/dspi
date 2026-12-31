/**
 * Model selection for a session route.
 *
 * Extracted from `runtime.ts` God Object (see P1-2). Pure logic: reads the
 * agent's current model and route, decides the reasoning effort, and selects
 * on the agent. No session lifecycle state of its own.
 */
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { ReasoningEffortId } from '@deepseek-ai/dsh-llm';
import type { Route, RuntimeOptions } from './contract.ts';
import { defaultReasoningEffort } from './runtime-session.ts';

/** Dependencies injected by the owning Runtime. */
export interface RuntimeSessionSelectDeps {
  /** Whether the user pinned a global reasoning effort. */
  reasoningEffort: ReasoningEffortId | undefined;
  /** Default effort per provider, resolved from domain module. */
  defaultReasoningEffort: (provider: string) => ReasoningEffortId | undefined;
}

/** Select a route on the agent, reusing the previous effort when unchanged. */
export function selectModel(agent: Agent, route: Route, deps: RuntimeSessionSelectDeps): void {
  const previous = agent.model.current();
  const reasoningEffort =
    deps.reasoningEffort ??
    (previous?.provider === route.provider && previous.model === route.model
      ? previous.reasoningEffort
      : undefined) ??
    deps.defaultReasoningEffort(route.provider);
  agent.model.select({
    ...route,
    ...(reasoningEffort ? { reasoningEffort } : {}),
  });
}

/** Build a selectModel callback bound to the runtime's options. */
export function makeSelectModel(options: RuntimeOptions): (agent: Agent, route: Route) => void {
  return (agent, route) => {
    selectModel(agent, route, {
      reasoningEffort: options.reasoningEffort,
      defaultReasoningEffort: (provider) =>
        defaultReasoningEffort(provider) as unknown as ReasoningEffortId | undefined,
    });
  };
}
