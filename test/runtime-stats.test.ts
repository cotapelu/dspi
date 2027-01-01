import { describe, expect, it, vi } from 'vitest';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { Context } from '@deepseek-ai/cordis';
import { RuntimeStats } from '../src/runtime/runtime-stats.ts';

const usage = {
  inputTokens: 70,
  outputTokens: 50,
  cacheReadTokens: 20,
  cacheWriteTokens: 10,
  reasoningTokens: 0,
};

/** An assistant/message event whose stream yields a 1000ms generation window. */
const messageEvent = {
  type: 'assistant/message',
  data: {
    usage,
    stream: [
      { type: 'reasoning-chunks', time0: 1000, index: 0, dt: [], texts: ['thinking'] },
      { type: 'text-chunks', time0: 1000, index: 0, dt: [], texts: ['answer'] },
      { type: 'chunk', time: 2000, chunk: { type: 'finish', reason: { kind: 'stop' } } },
    ],
  },
};

const modelInfo = {
  reasoning: {
    defaultEffort: 'medium',
    efforts: [{ id: 'low' }, { id: 'medium' }, { id: 'high' }],
  },
  context: { contextWindow: 131072 },
  defaultMaxTokens: 8192,
};

function makeCtx(
  overrides: {
    info?: unknown;
    snapshotValues?: Record<string, unknown>;
    presets?: unknown;
    planMode?: unknown;
  } = {}
) {
  return {
    llm: {
      resolveModelInfo: vi.fn().mockResolvedValue(overrides.info ?? modelInfo),
    },
    sessionProjections: {
      snapshot: vi.fn().mockReturnValue({ values: overrides.snapshotValues ?? {} }),
    },
    get: vi.fn((key: string) => {
      if (key === 'permissionPresets') return overrides.presets;
      if (key === 'planMode') return overrides.planMode;
      return undefined;
    }),
    credentials: {
      resolve: vi.fn().mockResolvedValue(undefined),
      readRecord: vi.fn().mockResolvedValue(undefined),
    },
  };
}

function makeAgent(
  overrides: {
    events?: unknown[];
    status?: string;
    current?: unknown;
  } = {}
) {
  const current =
    overrides.current === undefined
      ? { provider: 'deepseek', model: 'deepseek-chat' }
      : overrides.current;
  return {
    session: { id: 'sess-1', snapshotEvents: vi.fn().mockReturnValue(overrides.events ?? []) },
    status: overrides.status ?? 'idle',
    model: { current: vi.fn().mockReturnValue(current) },
  };
}

describe('RuntimeStats', () => {
  it('assembles the status row from the current model and resolved info', async () => {
    const ctx = makeCtx();
    const stats = new RuntimeStats(ctx as unknown as Context);
    const agent = makeAgent();
    const result = await stats.getStats(agent as unknown as Agent, false, undefined);
    expect(ctx.llm.resolveModelInfo).toHaveBeenCalledWith('deepseek', 'deepseek-chat');
    expect(result.model).toEqual({
      provider: 'deepseek',
      name: 'deepseek-chat',
      effort: 'medium',
      maxOutput: 8192,
    });
    expect(result.session).toEqual({ id: 'sess-1', directory: '' });
    expect(result.totals).toEqual({
      uncachedInputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    });
    expect(result.context).toEqual({ contextWindow: 131072 });
    expect(result.limits).toBeUndefined();
  });

  it('throws the login error before collecting stats when auth failed', async () => {
    const ctx = makeCtx();
    const stats = new RuntimeStats(ctx as unknown as Context);
    await expect(stats.getStats(makeAgent() as unknown as Agent, true, undefined)).rejects.toThrow(
      'Login failed. Run /login.'
    );
    expect(ctx.llm.resolveModelInfo).not.toHaveBeenCalled();
  });

  it('throws a clear error when no model is selected', async () => {
    const ctx = makeCtx();
    const stats = new RuntimeStats(ctx as unknown as Context);
    const agent = makeAgent({ current: null });
    await expect(stats.getStats(agent as unknown as Agent, false, undefined)).rejects.toThrow(
      'No model selected. Run /model.'
    );
  });

  it('skips the probe while the agent is running', async () => {
    const ctx = makeCtx();
    const stats = new RuntimeStats(ctx as unknown as Context);
    const onSnapshot = vi.fn();
    const agent = makeAgent({ status: 'running' });
    const result = await stats.getStats(
      agent as unknown as Agent,
      false,
      { generationMs: 10 },
      true,
      onSnapshot
    );
    expect(onSnapshot).not.toHaveBeenCalled();
    expect(result.model).toBeDefined();
  });

  it('emits a local snapshot before the live probe when connecting', async () => {
    const ctx = makeCtx();
    const stats = new RuntimeStats(ctx as unknown as Context);
    const onSnapshot = vi.fn();
    await stats.getStats(makeAgent() as unknown as Agent, false, undefined, true, onSnapshot);
    expect(onSnapshot).toHaveBeenCalledTimes(1);
    const snapshot = onSnapshot.mock.calls[0]?.[0] as {
      model?: { provider: string };
      session?: { id: string };
    };
    expect(snapshot.model?.provider).toBe('deepseek');
    expect(snapshot.session?.id).toBe('sess-1');
  });

  it('prefers conversation usage over connection facts', async () => {
    const ctx = makeCtx();
    const stats = new RuntimeStats(ctx as unknown as Context);
    const agent = makeAgent({ events: [messageEvent] });
    const result = await stats.getStats(agent as unknown as Agent, false, {
      generationMs: 9999,
      outputTokensPerSecond: 1,
      latest: usage,
    });
    expect(result.latest).toEqual(usage);
    expect(result.generationMs).toBe(1000);
    expect(result.outputTokensPerSecond).toBe(50);
    expect(result.latestSource).toBeUndefined();
  });

  it('uses connection facts when the conversation has no usage', async () => {
    const ctx = makeCtx();
    const stats = new RuntimeStats(ctx as unknown as Context);
    const result = await stats.getStats(makeAgent() as unknown as Agent, false, {
      generationMs: 1234,
      outputTokensPerSecond: 7,
      latest: usage,
    });
    expect(result.latestSource).toBe('connection check');
    expect(result.generationMs).toBe(1234);
    expect(result.outputTokensPerSecond).toBe(7);
  });

  it('resolves effort as explicit selection first', async () => {
    const ctx = makeCtx();
    const stats = new RuntimeStats(ctx as unknown as Context);
    const agent = makeAgent({
      current: { provider: 'p', model: 'm', reasoningEffort: 'high' },
    });
    const result = await stats.getStats(agent as unknown as Agent, false, undefined);
    expect(result.model?.effort).toBe('high');
  });

  it('falls back to the Provider default label when efforts exist but no default', async () => {
    const ctx = makeCtx({ info: { reasoning: { efforts: [{ id: 'low' }] } } });
    const stats = new RuntimeStats(ctx as unknown as Context);
    const result = await stats.getStats(makeAgent() as unknown as Agent, false, undefined);
    expect(result.model?.effort).toBe('Provider default');
  });

  it('leaves effort undefined when the model declares nothing', async () => {
    const ctx = makeCtx({ info: {} });
    const stats = new RuntimeStats(ctx as unknown as Context);
    const result = await stats.getStats(makeAgent() as unknown as Agent, false, undefined);
    expect(result.model?.effort).toBeUndefined();
  });

  it('keeps the projection context window over the model info fallback', async () => {
    const ctx = makeCtx({ snapshotValues: { contextPressure: { contextWindow: 262144 } } });
    const stats = new RuntimeStats(ctx as unknown as Context);
    const result = await stats.getStats(makeAgent() as unknown as Agent, false, undefined);
    expect(result.context).toEqual({ contextWindow: 262144 });
  });

  it('reports plan mode and resolved permission policy in settings', async () => {
    const presets = {
      current: vi.fn().mockReturnValue('safe'),
      resolve: vi.fn().mockReturnValue({ sandbox: 'workspace-write', approval: 'always' }),
    };
    const planMode = { get: vi.fn().mockReturnValue({ pending: true, active: false }) };
    const ctx = makeCtx({ presets, planMode });
    const stats = new RuntimeStats(ctx as unknown as Context);
    const result = await stats.getStats(makeAgent() as unknown as Agent, false, undefined);
    expect(result.settings).toEqual({
      mode: 'Plan',
      permission: 'safe',
      sandbox: 'workspace-write',
      approval: 'always',
    });
    expect(presets.resolve).toHaveBeenCalledWith('safe');
  });

  it('does not resolve a policy for the custom preset', async () => {
    const presets = {
      current: vi.fn().mockReturnValue('custom'),
      resolve: vi.fn(),
    };
    const ctx = makeCtx({ presets });
    const stats = new RuntimeStats(ctx as unknown as Context);
    const result = await stats.getStats(makeAgent() as unknown as Agent, false, undefined);
    expect(result.settings?.permission).toBe('custom');
    expect(result.settings?.sandbox).toBeUndefined();
    expect(presets.resolve).not.toHaveBeenCalled();
  });

  it('shows Default mode when no plan is pending or active', async () => {
    const planMode = { get: vi.fn().mockReturnValue({ pending: false, active: false }) };
    const ctx = makeCtx({ planMode });
    const stats = new RuntimeStats(ctx as unknown as Context);
    const result = await stats.getStats(makeAgent() as unknown as Agent, false, undefined);
    expect(result.settings?.mode).toBe('Default');
  });

  it('passes token usage projections through to totals', async () => {
    const tokenUsage = {
      uncachedInputTokens: 100,
      outputTokens: 200,
      cacheReadTokens: 300,
      cacheWriteTokens: 400,
    };
    const ctx = makeCtx({ snapshotValues: { tokenUsage } });
    const stats = new RuntimeStats(ctx as unknown as Context);
    const result = await stats.getStats(makeAgent() as unknown as Agent, false, undefined);
    expect(result.totals).toEqual(tokenUsage);
  });

  it('readConnectionLimits reports unreported providers without touching credentials', async () => {
    const ctx = makeCtx();
    const stats = new RuntimeStats(ctx as unknown as Context);
    const limits = await stats.readConnectionLimits('provider-without-limit-endpoint');
    expect(limits).toEqual({ windows: [], unavailable: 'Not reported by provider' });
    expect(ctx.credentials.readRecord).not.toHaveBeenCalled();
  });
});
