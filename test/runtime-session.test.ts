import { describe, expect, it, vi } from 'vitest';
import type { Agent, AgentHandle } from '@deepseek-ai/dsh-agent';
import type { Context } from '@deepseek-ai/cordis';
import type { Route } from '../src/runtime/contract.ts';
import { RuntimeSession, defaultReasoningEffort } from '../src/runtime/runtime-session.ts';

describe('defaultReasoningEffort', () => {
  it('returns high for ofm-kilo and nvidia', () => {
    expect(defaultReasoningEffort('ofm-kilo')).toBe('high');
    expect(defaultReasoningEffort('nvidia')).toBe('high');
  });

  it('returns undefined for other providers', () => {
    expect(defaultReasoningEffort('openai')).toBeUndefined();
    expect(defaultReasoningEffort('unknown')).toBeUndefined();
  });
});

describe('RuntimeSession', () => {
  const ctx = {
    get: vi.fn(),
    agents: {
      resume: vi.fn(),
      create: vi.fn(),
    },
    llm: {
      resolveCallConfig: vi.fn(async (o: object) => o),
    },
  } as any;

  const agent = {
    session: { id: 'sess-1' },
    model: {
      current: vi.fn(() => ({ provider: 'p-1', model: 'm-1', reasoningEffort: 'high' })),
      select: vi.fn(),
    },
    followup: vi.fn(),
  } as any;

  const handle = {
    agent,
    dispose: vi.fn(),
  } as unknown as AgentHandle;

  const route: Route = { provider: 'p-1', model: 'm-1' };

  beforeEach(() => {
    vi.resetAllMocks();
    agent.model.current.mockReturnValue({
      provider: 'p-1',
      model: 'm-1',
      reasoningEffort: 'high',
    });
    agent.model.select.mockResolvedValue(undefined);
    agent.followup.mockResolvedValue(undefined);
    ctx.get.mockImplementation((key: string) => {
      if (key === 'workspaceRegistry')
        return {
          archivedSessionIds: [],
          pinnedSessionIds: [],
        };
      if (key === 'sessionPersistence') {
        return {
          stat: vi.fn().mockResolvedValue({
            header: { origin: 'user' },
          }),
        };
      }
      return undefined;
    });
    ctx.agents.resume.mockResolvedValue(handle);
    ctx.agents.create.mockImplementation(async (args: any) => {
      const setup =
        args.setup ||
        ((_scope: any, agent: any) => {
          agent.model.select(agent.model.current());
        });
      setup(undefined, agent);
      return handle;
    });
  });

  it('setHandle/getHandle', () => {
    const session = new RuntimeSession(ctx);
    session.setHandle(handle);
    expect(session.getHandle()).toBe(handle);
  });

  it('setCallbacks/getCallbacks', () => {
    const session = new RuntimeSession(ctx);
    const cb = { onAuth: vi.fn() };
    session.setCallbacks(cb);
    expect(session.getCallbacks()).toBe(cb);
  });

  it('getAgent throws when no handle', () => {
    const session = new RuntimeSession(ctx);
    expect(() => session.getAgent()).toThrow('No model selected. Run /model.');
  });

  it('getSession returns undefined when no handle', () => {
    const session = new RuntimeSession(ctx);
    expect(session.getSession()).toBeUndefined();
  });

  it('getSession returns session when handle exists', () => {
    const session = new RuntimeSession(ctx);
    session.setHandle(handle);
    expect(session.getSession()).toBe(agent.session);
  });

  it('open creates a new session', async () => {
    const session = new RuntimeSession(ctx, { cwd: '/cwd' });
    const result = await session.open(route, {});
    expect(result).toBe(handle);
    expect(ctx.agents.create).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: expect.stringMatching(/^session-/),
        meta: { cwd: '/cwd' },
        agentOptions: expect.objectContaining({ provider: 'p-1', model: 'm-1' }),
      })
    );
    expect(agent.model.select).toHaveBeenCalled();
  });

  it('open with resume calls assertResumeAllowed', async () => {
    const session = new RuntimeSession(ctx);
    await session.open(route, { resume: 'sess-2' });
    expect(ctx.get).toHaveBeenCalledWith('sessionPersistence');
    expect(ctx.agents.resume).toHaveBeenCalledWith(
      expect.objectContaining({ resumeSessionId: 'sess-2' })
    );
  });

  it('open throws when session is archived', async () => {
    ctx.get.mockReturnValue({
      archivedSessionIds: ['archived-1'],
      pinnedSessionIds: [],
    });
    const session = new RuntimeSession(ctx);
    await expect(session.open(route, { resume: 'archived-1' })).rejects.toThrow(
      'Session is archived. Run /restore.'
    );
  });

  it('switchModel calls selectModel on existing handle', () => {
    const session = new RuntimeSession(ctx);
    session.setHandle(handle);
    session.switchModel({ provider: 'p-2', model: 'm-2' });
    expect(agent.model.select).toHaveBeenCalled();
  });

  it('switchModel does nothing when no handle', () => {
    const session = new RuntimeSession(ctx);
    expect(() => session.switchModel(route)).not.toThrow();
  });

  it('close disposes handle and clears it', async () => {
    const session = new RuntimeSession(ctx);
    session.setHandle(handle);
    await session.close();
    expect(handle.dispose).toHaveBeenCalled();
    expect(session.getHandle()).toBeUndefined();
  });

  it('close does nothing when no handle', async () => {
    const session = new RuntimeSession(ctx);
    await expect(session.close()).resolves.toBeUndefined();
    expect(handle.dispose).not.toHaveBeenCalled();
  });

  it('assertResumeAllowed throws for subagent origin', async () => {
    ctx.get.mockImplementation((key: string) => {
      if (key === 'sessionPersistence') {
        return {
          stat: vi.fn().mockResolvedValue({
            header: { origin: 'subagent' },
          }),
        };
      }
      return undefined;
    });
    const session = new RuntimeSession(ctx);
    await expect(session.assertResumeAllowed('sess-1')).rejects.toThrow(
      'Resume the root session instead of a subagent.'
    );
  });
});
