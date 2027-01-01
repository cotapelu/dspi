import { describe, expect, it, vi } from 'vitest';
import type { AgentHandle } from '@deepseek-ai/dsh-agent';
import type { Context } from '@deepseek-ai/cordis';
import { RuntimeRun } from '../src/runtime/runtime-run.ts';

describe('RuntimeRun', () => {
  const commands = {
    list: vi.fn((): any[] => []),
    execute: vi.fn(),
  } as any;
  const attachments = {
    readImage: vi.fn(),
  } as any;
  const skills = {
    list: vi.fn(),
    get: vi.fn(),
  };

  const ctx = {
    get: vi.fn((key: string) => {
      if (key === 'commands') return commands;
      if (key === 'attachments') return attachments;
      if (key === 'skills') return skills;
      return undefined;
    }),
    on: vi.fn(() => vi.fn()),
    commands,
    attachments,
    agents: new Map(),
  } as unknown as Context;

  const agent = {
    session: { id: 'sess-1' },
    status: 'idle',
    model: {
      current: vi.fn(() => ({ provider: 'p-1', model: 'm-1' })),
    },
    followup: vi.fn(),
  } as any;

  const handle = {
    agent,
    dispose: vi.fn(),
  } as unknown as AgentHandle;

  function makeRun() {
    const getHandle = vi.fn().mockReturnValue(handle);
    const deps = {
      ctx,
      getHandle,
      hasCredentialsDelegate: vi.fn().mockResolvedValue(true),
      authenticateDelegate: vi.fn().mockResolvedValue(undefined),
      emitToolEventDelegate: vi.fn(),
      waitDelegate: vi.fn().mockResolvedValue(undefined),
      cdDelegate: vi.fn().mockResolvedValue('/cwd'),
    };
    const run = new RuntimeRun(
      deps.ctx,
      deps.getHandle,
      deps.hasCredentialsDelegate,
      deps.authenticateDelegate,
      deps.emitToolEventDelegate,
      deps.waitDelegate,
      deps.cdDelegate
    );
    return { run, deps };
  }

  beforeEach(() => {
    vi.resetAllMocks();
    agent.status = 'idle';
    agent.model.current.mockReturnValue({ provider: 'p-1', model: 'm-1' });
    commands.list.mockReturnValue([]);
    commands.execute.mockResolvedValue({
      result: { text: 'cmd result', kind: 'ok' },
    });
    attachments.readImage.mockResolvedValue({
      data: new Uint8Array(),
      ref: { mediaType: 'image/png' },
    });
    skills.list.mockResolvedValue([]);
    skills.get.mockResolvedValue(undefined);
  });

  it('run returns session id and empty response when no assistant event', async () => {
    const { run } = makeRun();
    const result: { sessionId: string; finalResponse: string; finishReason: string } =
      await run.run('hello world');
    expect(result.sessionId).toBe('sess-1');
    expect(result.finalResponse).toBe('');
    expect(result.finishReason).toBe('completed');
    expect(agent.followup).toHaveBeenCalled();
  });

  it('run throws when no credentials and authenticate not disabled', async () => {
    const getHandle = vi.fn().mockReturnValue(handle);
    const run = new RuntimeRun(
      ctx,
      getHandle,
      vi.fn().mockResolvedValue(false),
      vi.fn().mockResolvedValue(undefined),
      vi.fn(),
      vi.fn().mockResolvedValue(undefined),
      vi.fn().mockResolvedValue('/cwd')
    );
    await expect(run.run('hello world')).rejects.toThrow('Not logged in to p-1.');
  });

  it('run returns login-required error when authenticate is false and no credentials', async () => {
    const getHandle = vi.fn().mockReturnValue(handle);
    const run = new RuntimeRun(
      ctx,
      getHandle,
      vi.fn().mockResolvedValue(false),
      vi.fn().mockResolvedValue(undefined),
      vi.fn(),
      vi.fn().mockResolvedValue(undefined),
      vi.fn().mockResolvedValue('/cwd')
    );
    await expect(run.run('hello world', undefined, [], { authenticate: false })).rejects.toThrow(
      'Login required.'
    );
  });

  it('run with concurrent command input does not call wait', async () => {
    agent.status = 'running';
    const { run, deps } = makeRun();
    try {
      await run.run('/skill:foo');
    } catch {
      // command not found is expected since commands.list returns []
    }
    expect(deps.waitDelegate).not.toHaveBeenCalled();
  });

  it('clearHandle then run throws No model selected', async () => {
    const getHandle = vi.fn().mockReturnValue(handle);
    const run = new RuntimeRun(
      ctx,
      getHandle,
      vi.fn().mockResolvedValue(true),
      vi.fn().mockResolvedValue(undefined),
      vi.fn(),
      vi.fn().mockResolvedValue(undefined),
      vi.fn().mockResolvedValue('/cwd')
    );
    (run as { clearHandle: () => void }).clearHandle();
    getHandle.mockReturnValue(undefined);
    await expect(run.run('hello world')).rejects.toThrow('No model selected.');
  });

  it('after setHandle, run works again', async () => {
    const getHandle = vi.fn().mockReturnValue(handle);
    const run = new RuntimeRun(
      ctx,
      getHandle,
      vi.fn().mockResolvedValue(true),
      vi.fn().mockResolvedValue(undefined),
      vi.fn(),
      vi.fn().mockResolvedValue(undefined),
      vi.fn().mockResolvedValue('/cwd')
    );
    (run as { clearHandle: () => void }).clearHandle();
    getHandle.mockReturnValue(undefined);
    await expect(run.run('hello world')).rejects.toThrow('No model selected.');
    getHandle.mockReturnValue(handle);
    (run as { setHandle: (h: AgentHandle) => void }).setHandle(handle);
    const result = await run.run('hello world');
    expect(result.sessionId).toBe('sess-1');
  });

  it('onEvent receives session.event events', async () => {
    const onEvent = vi.fn();
    const { run } = makeRun();
    await run.run('hello world', onEvent);
    expect(ctx.on).toHaveBeenCalledWith('session/event', expect.any(Function));
  });

  it('auth-retry hook refuses with a clear error when no model is selected', async () => {
    type RequestFinishHook = (
      payload: { agent: unknown; reason: { kind: string; failure?: unknown }; signal: AbortSignal },
      next: () => unknown
    ) => Promise<unknown>;
    let requestFinishHook: RequestFinishHook | undefined;
    const captureCtx = {
      ...ctx,
      on: vi.fn((event: string, listener: (...args: never[]) => unknown) => {
        if (event === 'agent/request-finish')
          requestFinishHook = listener as RequestFinishHook | undefined;
        return vi.fn();
      }),
    } as unknown as Context;
    const run = new RuntimeRun(
      captureCtx,
      vi.fn().mockReturnValue(handle),
      vi.fn().mockResolvedValue(true),
      vi.fn().mockResolvedValue(undefined),
      vi.fn(),
      vi.fn().mockResolvedValue(undefined),
      vi.fn().mockResolvedValue('/cwd')
    );
    await run.run('hello world');
    expect(requestFinishHook).toBeTypeOf('function');
    agent.model.current.mockReturnValue(undefined);
    await expect(
      requestFinishHook?.(
        {
          agent,
          reason: { kind: 'error', failure: { status: 401 } },
          signal: new AbortController().signal,
        },
        () => 'next'
      )
    ).rejects.toThrow('No model selected. Run /model.');
  });
});
