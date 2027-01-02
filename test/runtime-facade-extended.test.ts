import { describe, expect, it, vi } from 'vitest';
import type { Context } from '@deepseek-ai/cordis';
import { Runtime } from '../src/runtime/runtime.ts';
import { RuntimeAuth } from '../src/runtime/runtime-auth.ts';
import { RuntimeRun } from '../src/runtime/runtime-run.ts';
import { RuntimeStats } from '../src/runtime/runtime-stats.ts';
import { RuntimeSessions } from '../src/runtime/runtime-sessions.ts';
import { RuntimeFS } from '../src/runtime/runtime-fs.ts';
import {
  RuntimeComputerUse,
  RuntimePluginMarket,
  RuntimePtc,
} from '../src/runtime/runtime-services.ts';

/**
 * Extended facade tests for Runtime: the agent-dependent delegates and
 * conditional branches the first suite did not pin. Deep module behavior
 * lives in the runtime-*.ts suites; this file pins the Runtime forwarding
 * contract and its guard/error branches.
 */

function makeOpenHarness(services: Record<string, unknown> = {}): {
  runtime: Runtime;
  mockCtx: Context;
  mockAgent: Record<string, unknown>;
} {
  const mockAgent = {
    model: {
      current: vi.fn(() => ({ provider: 'kilo', model: 'm-1', reasoningEffort: 'low' })),
      select: vi.fn(),
    },
    session: { id: 'sess-open', seq: 1, snapshotEvents: vi.fn(() => []) },
    status: 'idle',
    cancel: vi.fn(),
    whenIdle: vi.fn(() => Promise.resolve()),
  };
  const mockHandle = { agent: mockAgent, dispose: vi.fn(() => Promise.resolve()) };
  const mockCtx = {
    get: vi.fn((key: string) => services[key]),
    on: vi.fn(),
    effect: vi.fn(),
    agents: {
      create: vi.fn(() => Promise.resolve(mockHandle)),
      resume: vi.fn(() => Promise.resolve(mockHandle)),
    },
    workingDirectory: {
      ensure: vi.fn().mockResolvedValue('/work'),
      set: vi.fn().mockResolvedValue('/work'),
    },
    commands: { list: vi.fn().mockReturnValue([]) },
    attachments: {
      admitPromptContent: vi.fn().mockResolvedValue([]),
      admitEncodedFile: vi.fn().mockResolvedValue('admitted-attachment'),
    },
    llm: {
      resolveModelInfo: vi.fn().mockResolvedValue({
        reasoning: { defaultEffort: 'medium', efforts: [{ id: 'low' }, { id: 'high' }] },
      }),
      resolveCallConfig: vi.fn((options: unknown) => options),
      listConfigurableProviders: vi.fn(() => []),
      stream: vi.fn(() =>
        (async function* () {
          yield { type: 'finish', reason: { kind: 'stop' } };
        })()
      ),
    },
    sessionProjections: {
      snapshot: vi.fn().mockReturnValue({
        values: { contextPressure: { contextWindow: 100_000, projectedTokens: 50_000 } },
      }),
    },
  } as unknown as Context;
  return { runtime: new Runtime(mockCtx, { cwd: '/work' }), mockCtx, mockAgent };
}

describe('auth delegate', () => {
  it('forwards authenticate to RuntimeAuth', async () => {
    const spy = vi
      .spyOn(RuntimeAuth.prototype, 'authenticate')
      .mockResolvedValue({ kind: 'environment', label: 'KILO_API_KEY' });
    const { runtime } = makeOpenHarness();
    const signal = new AbortController().signal;
    const result = await runtime.authenticate(signal, { provider: 'kilo' });
    expect(result).toMatchObject({ kind: 'environment' });
    expect(spy).toHaveBeenCalledWith(signal, { provider: 'kilo' });
    spy.mockRestore();
  });

  it('propagates authenticate rejection', async () => {
    const spy = vi
      .spyOn(RuntimeAuth.prototype, 'authenticate')
      .mockRejectedValue(new Error('credential probe failed'));
    const { runtime } = makeOpenHarness();
    await expect(runtime.authenticate()).rejects.toThrow('credential probe failed');
    spy.mockRestore();
  });
});

describe('run delegate', () => {
  it('forwards run to RuntimeRun.run', async () => {
    const spy = vi
      .spyOn(RuntimeRun.prototype, 'run')
      .mockResolvedValue({ ok: true, turn: 1 } as never);
    const { runtime } = makeOpenHarness();
    const onEvent = vi.fn();
    const attachments = [] as never;
    const result = await runtime.run('hello', onEvent, attachments, { cwd: '/tmp' });
    expect(result).toMatchObject({ ok: true });
    expect(spy).toHaveBeenCalledWith('hello', onEvent, attachments, { cwd: '/tmp' });
    spy.mockRestore();
  });
});

describe('probeConnectionForStats', () => {
  it('skips the snapshot callback when authFailed is true', async () => {
    const { runtime } = makeOpenHarness();
    vi.spyOn(RuntimeAuth.prototype, 'probeConnection').mockResolvedValue(undefined);
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    runtime.authFailed = true;
    const seen: unknown[] = [];
    await runtime.probeConnectionForStats((stats: unknown) => seen.push(stats));
    expect(seen).toHaveLength(0);
  });

  it('calls readConnectionLimits when a provider is resolved', async () => {
    const probe = vi.spyOn(RuntimeAuth.prototype, 'probeConnection').mockResolvedValue(undefined);
    const limits = vi
      .spyOn(RuntimeStats.prototype, 'readConnectionLimits')
      .mockResolvedValue(undefined);
    const { runtime } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    await runtime.probeConnectionForStats();
    expect(limits).toHaveBeenCalledWith('kilo');
    probe.mockRestore();
    limits.mockRestore();
  });

  it('skips readConnectionLimits when no provider is resolved', async () => {
    const probe = vi.spyOn(RuntimeAuth.prototype, 'probeConnection').mockResolvedValue(undefined);
    const limits = vi
      .spyOn(RuntimeStats.prototype, 'readConnectionLimits')
      .mockResolvedValue(undefined);
    const { runtime, mockAgent } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    (mockAgent as unknown as { model: { current: ReturnType<typeof vi.fn> } }).model.current =
      vi.fn(() => undefined);
    await runtime.probeConnectionForStats();
    expect(limits).not.toHaveBeenCalled();
    probe.mockRestore();
    limits.mockRestore();
  });
});

describe('routedModel', () => {
  it('returns undefined when current matches the selection', async () => {
    const { runtime } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    expect((runtime as unknown as { routedModel: unknown }).routedModel).toBeUndefined();
  });

  it('returns current model when it differs from the selection', async () => {
    const { runtime, mockAgent } = makeOpenHarness();
    // first call (routedModel's current) returns kilo/m-1,
    // second call (via selection()) returns a different provider/model.
    (mockAgent as unknown as { model: { current: ReturnType<typeof vi.fn> } }).model.current = vi
      .fn()
      .mockReturnValueOnce({ provider: 'kilo', model: 'm-1', reasoningEffort: 'low' })
      .mockReturnValue({ provider: 'other', model: 'm-2', reasoningEffort: 'high' });
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    const routed = (runtime as unknown as { routedModel: unknown }).routedModel;
    expect(routed).toMatchObject({ thinkingLevel: 'low' });
    expect((routed as { model: unknown }).model).toMatchObject({ provider: 'kilo', model: 'm-1' });
  });
});

describe('thinkingLevel', () => {
  it('returns the reasoning effort when a model is selected', async () => {
    const { runtime, mockAgent } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    expect((runtime as unknown as { thinkingLevel: unknown }).thinkingLevel).toBe('low');
  });

  it('throws No model selected without a model', () => {
    const { runtime } = makeOpenHarness();
    expect(() => (runtime as unknown as { thinkingLevel: unknown }).thinkingLevel).toThrow(
      'No model selected. Run /model.'
    );
  });
});

describe('contextUsage', () => {
  it('returns percent and contextWindow when contextPressure is complete', async () => {
    const { runtime, mockAgent } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    const usage = (runtime as unknown as { contextUsage: unknown }).contextUsage;
    expect(usage).toMatchObject({ percent: 50, contextWindow: 100_000 });
  });

  it('returns percent null when contextWindow is missing', async () => {
    const { runtime } = makeOpenHarness();
    (
      runtime.ctx as { sessionProjections: { snapshot: ReturnType<typeof vi.fn> } }
    ).sessionProjections.snapshot.mockReturnValue({
      values: { contextPressure: { projectedTokens: 50_000 } },
    });
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    const usage = (runtime as unknown as { contextUsage: unknown }).contextUsage;
    expect(usage).toMatchObject({ percent: null, contextWindow: undefined });
  });

  it('is undefined without a session', () => {
    const { runtime } = makeOpenHarness();
    expect((runtime as unknown as { contextUsage: unknown }).contextUsage).toBeUndefined();
  });
});

describe('forkSession', () => {
  it('updates the runtime handle when the forked handle exists', async () => {
    const spy = vi.spyOn(RuntimeSessions.prototype, 'forkSession').mockResolvedValue('child-id');
    const getOwn = vi
      .spyOn(RuntimeSessions.prototype, 'getOwnHandle')
      .mockReturnValue({ agent: {}, dispose: vi.fn() } as never);
    const { runtime } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    await runtime.forkSession(1);
    expect(spy).toHaveBeenCalledWith(1);
    expect(getOwn).toHaveBeenCalled();
    spy.mockRestore();
    getOwn.mockRestore();
  });

  it('keeps the handle when getOwnHandle returns undefined', async () => {
    const spy = vi.spyOn(RuntimeSessions.prototype, 'forkSession').mockResolvedValue('child-id');
    vi.spyOn(RuntimeSessions.prototype, 'getOwnHandle').mockReturnValue(undefined);
    const { runtime } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    await runtime.forkSession(1);
    expect(spy).toHaveBeenCalledWith(1);
    spy.mockRestore();
  });

  describe('additional delegates not yet pinned', () => {
    it('forwards testModelConnection to RuntimeAuth', async () => {
      const spy = vi
        .spyOn(RuntimeAuth.prototype, 'testModelConnection')
        .mockResolvedValue(undefined);
      const { runtime } = makeOpenHarness();
      await runtime.open({ provider: 'kilo', model: 'm-1' });
      await runtime.testModelConnection('kilo', 'm-1');
      expect(spy).toHaveBeenCalledWith('kilo', 'm-1', undefined);
      spy.mockRestore();
    });

    it('propagates testModelConnection rejection', async () => {
      const spy = vi
        .spyOn(RuntimeAuth.prototype, 'testModelConnection')
        .mockRejectedValue(new Error('probe failed'));
      const { runtime } = makeOpenHarness();
      await runtime.open({ provider: 'kilo', model: 'm-1' });
      await expect(runtime.testModelConnection('kilo', 'm-1')).rejects.toThrow('probe failed');
      spy.mockRestore();
    });

    it('forwards moveFileFs to the filesystem module', async () => {
      const spy = vi.spyOn(RuntimeFS.prototype, 'moveFileFs').mockResolvedValue({} as never);
      const { runtime } = makeOpenHarness();
      await runtime.open({ provider: 'kilo', model: 'm-1' });
      const source = { kind: 'path', path: '/a' } as never;
      const dest = { kind: 'path', path: '/b' } as never;
      await runtime.moveFileFs(source, dest, {});
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });
  });

  describe('remaining delegates', () => {
    it('forwards getComputerUseProviderName', () => {
      const spy = vi
        .spyOn(RuntimeComputerUse.prototype, 'getProviderName')
        .mockReturnValue('computer-use-provider');
      const { runtime } = makeOpenHarness();
      expect(runtime.getComputerUseProviderName()).toBe('computer-use-provider');
      spy.mockRestore();
    });

    it('forwards listPluginMarketIndexes', () => {
      const spy = vi
        .spyOn(RuntimePluginMarket.prototype, 'listIndexes')
        .mockReturnValue([] as never);
      const { runtime } = makeOpenHarness();
      expect(runtime.listPluginMarketIndexes()).toEqual([]);
      spy.mockRestore();
    });

    it('forwards getPtcRuntimeLanguage', () => {
      const spy = vi.spyOn(RuntimePtc.prototype, 'getLanguage').mockReturnValue('python');
      const { runtime } = makeOpenHarness();
      expect(runtime.getPtcRuntimeLanguage()).toBe('python');
      spy.mockRestore();
    });

    it('forwards switchToForkedSession', async () => {
      const spy = vi.spyOn(RuntimeSessions.prototype, 'switchToForkedSession').mockResolvedValue({
        sessionId: 'forked',
        cwdChanged: false,
        newCwd: '/work',
      } as never);
      const { runtime } = makeOpenHarness();
      await runtime.open({ provider: 'kilo', model: 'm-1' });
      const result = await runtime.switchToForkedSession(1);
      expect(result).toMatchObject({ sessionId: 'forked', cwdChanged: false });
      expect(spy).toHaveBeenCalledWith(1);
      spy.mockRestore();
    });
  });
});
