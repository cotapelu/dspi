/**
 * Shared agent resolution and ownership checks.
 *
 * The Runtime facade (./runtime.ts) and the extracted delegate modules
 * (./runtime-run.ts, ./runtime-sessions.ts, ./runtime-commands.ts,
 * ./runtime-auth-credentials.ts, ./runtime-auth-probe.ts, ./runtime-auth.ts)
 * all describe "the live agent" as the handle's agent, and "owns" as the
 * handle's own agent plus its subagent tree. They used to copy that logic
 * per class; the copies drifted (runtime.ts and runtime-run.ts differ in
 * the no-handle ordering), so the canonical behavior lives here and each
 * class delegates.
 */
import type { Agent, AgentHandle } from '@deepseek-ai/dsh-agent';
import type { Context } from '@deepseek-ai/cordis';

/**
 * Resolve the live agent: the handle's agent, or the canonical
 * "No model selected" error when no handle exists.
 */
export function resolveAgent(getHandle: () => AgentHandle | undefined): Agent {
  const handle = getHandle();
  if (!handle) throw new Error('No model selected. Run /model.');
  return handle.agent;
}

/**
 * Whether `agent` belongs to this runtime's agent: the handle's own agent,
 * or any subagent of it (via the subagents service's rootOf).
 */
export function ownsAgent(
  agent: Agent,
  ctx: Context,
  getHandle: () => AgentHandle | undefined
): boolean {
  const handle = getHandle();
  if (agent === handle?.agent) return true;
  if (!handle) return false;
  const subagents = ctx.get('subagents');
  if (!subagents) return false;
  try {
    return subagents.rootOf(agent) === handle.agent;
  } catch (error) {
    if (isUnauthorizedError(error)) return false;
    throw error;
  }
}

function isUnauthorizedError(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && 'code' in error && error.code === 'UNAUTHORIZED'
  );
}
