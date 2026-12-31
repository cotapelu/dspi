import { describe, expect, it, vi } from 'vitest';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { Context } from '@deepseek-ai/cordis';
import type { SessionReferenceResolver } from '../src/runtime/contract.ts';
import { RuntimeSessionRef } from '../src/runtime/runtime-session-ref.ts';

describe('RuntimeSessionRef', () => {
  const ctx = {
    get: vi.fn(),
  } as any;

  const resolver = {
    listCandidates: vi.fn(),
    prepare: vi.fn(),
    remoteExportCandidates: vi.fn(),
  } as any;

  const agent = {
    session: { id: 'sess-1' },
  } as unknown as Agent;

  beforeEach(() => {
    vi.resetAllMocks();
    ctx.get.mockReturnValue(resolver);
  });

  it('getResolver returns the resolver from ctx', () => {
    const ref = new RuntimeSessionRef(ctx);
    expect(ref.getResolver()).toBe(resolver);
    expect(ctx.get).toHaveBeenCalledWith('sessionReferenceResolver');
  });

  it('getResolver throws when resolver unavailable', () => {
    ctx.get.mockReturnValue(undefined);
    const ref = new RuntimeSessionRef(ctx);
    expect(() => ref.getResolver()).toThrow(
      'Session reference resolver unavailable; deferred plugins not attached yet'
    );
  });

  it('listSessionReferenceCandidates delegates to resolver', async () => {
    const ref = new RuntimeSessionRef(ctx);
    const expected = [{ sessionId: 's1', label: 'Session 1' }];
    resolver.listCandidates.mockResolvedValue(expected);
    const result = await ref.listSessionReferenceCandidates(agent, 'query', 5);
    expect(resolver.listCandidates).toHaveBeenCalledWith(agent, 'query', 5, undefined);
    expect(result).toBe(expected);
  });

  it('listSessionReferenceCandidates with signal', async () => {
    const ref = new RuntimeSessionRef(ctx);
    const signal = new AbortController().signal;
    resolver.listCandidates.mockResolvedValue([]);
    await ref.listSessionReferenceCandidates(agent, 'q', 3, signal);
    expect(resolver.listCandidates).toHaveBeenCalledWith(agent, 'q', 3, signal);
  });

  it('prepareSessionReferences delegates to resolver.prepare', async () => {
    const ref = new RuntimeSessionRef(ctx);
    const content = [{ type: 'text', text: 'hello' }] as any;
    const references = [{ sessionId: 's1', type: 'session' }] as any;
    const route = { provider: 'p-1', model: 'm-1' };
    const expected = { mentions: [], content };
    resolver.prepare.mockResolvedValue(expected);
    const result = await ref.prepareSessionReferences(
      agent,
      content,
      references,
      route,
      new AbortController().signal
    );
    expect(resolver.prepare).toHaveBeenCalledWith(
      agent,
      content,
      references,
      route,
      expect.anything()
    );
    expect(result).toBe(expected);
  });

  it('remoteExportSessionReferenceCandidates delegates to resolver.remoteExportCandidates', async () => {
    const ref = new RuntimeSessionRef(ctx);
    const expected = [{ sessionId: 's1', label: 'Session 1' }];
    resolver.remoteExportCandidates.mockResolvedValue(expected);
    const signal = new AbortController().signal;
    const result = await ref.remoteExportSessionReferenceCandidates(agent, 'q', signal);
    expect(resolver.remoteExportCandidates).toHaveBeenCalledWith(agent, 'q', signal);
    expect(result).toBe(expected);
  });
});
