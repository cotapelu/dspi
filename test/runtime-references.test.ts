import { describe, expect, it, vi } from 'vitest';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { Context } from '@deepseek-ai/cordis';
import type { Session } from '@deepseek-ai/dsh-session';
import type { SessionSummary } from '../src/runtime/runtime.ts';
import { RuntimeReferences } from '../src/runtime/runtime-references.ts';

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...actual,
    readdir: vi.fn().mockResolvedValue([
      { name: 'src', isDirectory: () => true },
      { name: 'test', isDirectory: () => true },
      { name: 'README.md', isDirectory: () => false },
    ]),
  };
});

describe('RuntimeReferences', () => {
  const ctx = new Map<string, unknown>() as unknown as Context;

  const agent = {
    session: { id: 'sess-1' },
  } as unknown as Agent;

  const deps = {
    ctx,
    agent: () => agent,
    session: () => ({ id: 'sess-1' }) as unknown as Session,
    sessions: async () =>
      [
        {
          id: 'sess-2',
          archived: false,
          pinned: true,
          title: 'Two',
          directory: '/two',
          modified: 0,
          messageCount: 0,
        },
        {
          id: 'sess-3',
          archived: false,
          pinned: false,
          title: 'Three',
          directory: '/three',
          modified: 0,
          messageCount: 0,
        },
        {
          id: 'sess-4',
          archived: true,
          pinned: false,
          title: 'Four',
          directory: '/four',
          modified: 0,
          messageCount: 0,
        },
      ] as SessionSummary[],
    cd: async () => '/cwd',
  };

  it('sessionChoices lists resumable sessions pinned first, excluding current', async () => {
    const refs = new RuntimeReferences(deps);
    const result = await refs.choices('sessions');
    expect(result.options.map((o) => o.value)).toEqual(['sess-2', 'sess-3']);
    expect(result.options[0].label).toContain('★');
  });

  it('choices delegates to the right sub-resolver', async () => {
    const refs = new RuntimeReferences(deps);
    const sessions = await refs.choices('sessions');
    const dirs = await refs.choices('directories');
    expect(sessions.options.length).toBeGreaterThan(0);
    expect(dirs.options.map((o) => o.value)).toEqual(['..', 'src', 'test']);
  });

  it('modeChoices throws when planMode unavailable', async () => {
    const refs = new RuntimeReferences({
      ...deps,
      ctx: new Map() as unknown as Context,
    });
    await expect(refs.choices('mode')).rejects.toThrow('Plan mode is unavailable.');
  });

  it('permissionChoices throws when permissionPresets unavailable', async () => {
    const refs = new RuntimeReferences({
      ...deps,
      ctx: new Map() as unknown as Context,
    });
    await expect(refs.choices('permissions')).rejects.toThrow(
      'Permission presets are unavailable.'
    );
  });

  it('fileReferences skips entries without a mention shape', () => {
    const refs = new RuntimeReferences(deps);
    const out = refs.fileReferences([
      { path: 'a.ts', kind: 'file' },
      { path: 'sub', kind: 'directory' },
    ]);
    expect(out.map((o) => o.value)).toEqual(['@a.ts', '@sub/']);
  });
});
