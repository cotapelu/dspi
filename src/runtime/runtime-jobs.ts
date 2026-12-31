/**
 * Background job listing and control for a session.
 *
 * Extracted from `runtime.ts` God Object (see P1-2). Reads the DSH job
 * registry, deduplicates by job id across session + subagent owners, and
 * formats truncated output for display. No session lifecycle state of its own.
 */
import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import { SessionId } from '@deepseek-ai/dsh-session';
import { JobId } from '@deepseek-ai/dsh-jobs';
import type { JobOutput } from './contract.ts';

/** Dependencies injected by the owning Runtime. */
export interface RuntimeJobsDeps {
  /** Cordis context holding the `jobs` registry. */
  ctx: Context;
  /** Current agent (used for the session id). */
  agent: () => Agent;
  /** Max output length before truncation. */
  maxJobOutputLength: number;
}

/** One deduped job view returned to the TUI. */
export interface JobView {
  id: string;
  label: string;
  status: string;
  owner: string;
  progress: string;
}

/** List and dedupe jobs across session + subagent owners. */
export async function listJobs(deps: RuntimeJobsDeps): Promise<JobView[]> {
  const registry = deps.ctx.get('jobs');
  if (!registry) throw new Error('Background jobs are unavailable.');
  const descendants =
    (await deps.ctx.get('subagents')?.listDescendants(deps.agent().session.id)) ?? [];
  const owners = [
    deps.agent().session.id,
    ...(descendants ?? []).filter((child) => child.kind === 'child').map((child) => child.id),
  ];
  return [
    ...new Map(
      owners.flatMap((owner) => registry.list(owner)).map((job) => [job.id, job])
    ).values(),
  ].map((job): JobView => ({
    id: job.id,
    label: job.label,
    status: job.status,
    owner: job.owner ?? '',
    progress: String(job.progress ?? ''),
  }));
}

/** Read or stop one job by id. */
export async function job(
  deps: RuntimeJobsDeps,
  id: string,
  stop = false
): Promise<JobOutput | string | undefined> {
  const job = (await listJobs(deps)).find((job) => job.id === id);
  if (!job) throw new Error('Job not found in this session.');
  const registry = deps.ctx.get('jobs')!;
  const owner = job.owner ? SessionId(job.owner) : deps.agent().session.id;
  if (stop) return registry.kill(JobId(id), owner, 'Stopped from dspi');
  const output = registry.readAt(JobId(id), 0, owner);
  const text = output.chunks.map((chunk) => chunk.text).join('');
  return {
    text: `${job.label} · ${job.status} · ${job.id}\n${output.lossy || text.length > deps.maxJobOutputLength ? '[Earlier output omitted]\n' : ''}${text.slice(-deps.maxJobOutputLength)}`,
    lossy: output.lossy,
    chunks: output.chunks,
  };
}
