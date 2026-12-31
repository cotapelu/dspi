import { describe, expect, it, vi } from 'vitest';
import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import { listJobs, job } from '../src/runtime/runtime-jobs.ts';

const ctx = {
  get: vi.fn((key: string) => {
    if (key === 'jobs') return jobRegistry;
    if (key === 'subagents') return subagents;
    return undefined;
  }),
} as unknown as Context;

const agent = {
  session: { id: 'sess-1' },
} as unknown as Agent;

const jobRegistry = {
  list: vi.fn((owner: string) => [
    { id: 'job-1', label: 'job 1', status: 'running', owner: 'sess-1', progress: 50 },
    { id: 'job-2', label: 'job 2', status: 'done', owner: owner, progress: 100 },
  ]),
  kill: vi.fn(),
  readAt: vi.fn(() => ({
    chunks: [{ text: 'output' }],
    lossy: false,
  })),
};

const subagents = {
  listDescendants: vi
    .fn()
    .mockResolvedValue([{ kind: 'child', id: 'child-1', path: 'child/1', activity: 'running' }]),
};

const deps = {
  ctx,
  agent: () => agent,
  maxJobOutputLength: 1000,
};

describe('listJobs', () => {
  it('lists jobs across session and subagent owners, deduped by id', async () => {
    const result = await listJobs(deps);
    expect(result.map((j) => j.id)).toEqual(['job-1', 'job-2']);
    expect(result.map((j) => j.owner)).toEqual(['sess-1', 'child-1']);
  });

  it('throws when jobs registry is unavailable', async () => {
    const noJobs = { ...deps, ctx: { get: vi.fn(() => undefined) } as unknown as Context };
    await expect(listJobs(noJobs)).rejects.toThrow('Background jobs are unavailable.');
  });
});

describe('job', () => {
  it('returns formatted output for an existing job', async () => {
    const result = await job(deps, 'job-1');
    expect(typeof result).toBe('object');
    expect((result as { text: string }).text).toContain('job 1');
    expect((result as { text: string }).text).toContain('running');
    expect(jobRegistry.readAt).toHaveBeenCalled();
  });

  it('kills the job when stop is true', async () => {
    await job(deps, 'job-1', true);
    expect(jobRegistry.kill).toHaveBeenCalled();
  });

  it('throws when job not found', async () => {
    await expect(job(deps, 'nope')).rejects.toThrow('Job not found in this session.');
  });
});
