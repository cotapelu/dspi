import { describe, expect, it, vi } from 'vitest';
import type { Context } from '@deepseek-ai/cordis';
import { Runtime } from '../src/runtime/runtime.ts';

/**
 * Unit tests for the Runtime facade surface: the lazy service getters
 * (absent → precise error, present → identity), the agent-dependent guards
 * before a session is open, and the small stateful members. The deep module
 * behavior lives in the runtime-*.ts suites; this file pins the facade's own
 * contract — the seam the TUI and plugins touch.
 */

const NO_MODEL = 'No model selected. Run /model.';

function makeHarness(services: Record<string, unknown> = {}): {
  runtime: Runtime;
  mockCtx: Context;
} {
  const mockCtx = {
    get: vi.fn((key: string) => services[key]),
    on: vi.fn(),
    effect: vi.fn(),
    workingDirectory: {
      ensure: vi.fn().mockResolvedValue('/tmp'),
      set: vi.fn().mockResolvedValue('/tmp'),
    },
    commands: { list: vi.fn().mockReturnValue([]) },
    llm: {
      resolveModelInfo: vi.fn().mockResolvedValue({
        reasoning: { defaultEffort: 'medium', efforts: [{ id: 'low' }, { id: 'high' }] },
      }),
    },
    sessionProjections: {
      snapshot: vi.fn().mockReturnValue({
        values: { contextPressure: { contextWindow: 100_000, projectedTokens: 50_000 } },
      }),
    },
    attachments: {
      admitPromptContent: vi.fn().mockResolvedValue([]),
      admitEncodedFile: vi.fn().mockResolvedValue('test'),
    },
  } as unknown as Context;
  return { runtime: new Runtime(mockCtx, { cwd: '/tmp' }), mockCtx };
}

/** [getter name, cordis service key, absent-error fragment] */
const LAZY_GETTERS: [string, string, string][] = [
  ['approval', 'approval', 'Approval service unavailable'],
  ['compaction', 'compaction', 'Compaction service unavailable'],
  ['userQuestions', 'userQuestions', 'User questions service unavailable'],
  ['mcpManager', 'mcpManager', 'MCP manager unavailable'],
  ['sessionReference', 'sessionReferenceResolver', 'Session reference resolver unavailable'],
  ['goals', 'goals', 'Goal service unavailable'],
  ['actionCards', 'actionCards', 'Action cards service unavailable'],
  ['sessionTelemetry', 'sessionTelemetry', 'Session telemetry backend unavailable'],
  ['pluginManager', 'pluginManager', 'Plugin manager unavailable'],
  ['tokenMeter', 'tokenMeter', 'Token meter unavailable'],
  ['fs', 'fs', 'Filesystem service unavailable'],
  ['schedule', 'schedule', 'Schedule service unavailable'],
  ['sessionLogDeepSeek', 'sessionLogDeepSeek', 'Session log DeepSeek service unavailable'],
  ['computerUse', 'computerUse', 'Computer use registry unavailable'],
  ['configEditor', 'configEditor', 'Config editor unavailable'],
  ['pluginMarket', 'pluginMarket', 'Plugin market unavailable'],
  ['ptcRuntime', 'ptcRuntime', 'PTC runtime unavailable'],
  ['mcpResources', 'mcpResources', 'MCP resources unavailable'],
  ['pluginRecommendations', 'pluginRecommendations', 'Plugin recommendations unavailable'],
  ['deepseekAccount', 'deepseekAccount', 'DeepSeek account unavailable'],
  ['officeKit', 'officeKit', 'Office Kit unavailable'],
];

describe('lazy service getters — absent', () => {
  for (const [getter, , message] of LAZY_GETTERS) {
    it(`reports ${getter} with a precise error when the service is absent`, () => {
      const { runtime } = makeHarness();
      expect(() => (runtime as unknown as Record<string, unknown>)[getter]).toThrow(message);
    });
  }

  it('reports the session manager with its dedicated message', () => {
    const { runtime } = makeHarness();
    expect(() => runtime.sessionManager).toThrow('dspi: sessionPersistence is not available');
  });

  it('explains why the LSP getter never resolves in this profile', () => {
    const { runtime } = makeHarness();
    expect(() => runtime.lsp).toThrow('LSP service not mounted');
  });
});

describe('lazy service getters — present', () => {
  for (const [getter, key] of LAZY_GETTERS) {
    it(`returns the mounted ${key} service for ${getter}`, () => {
      const service = { tag: key };
      const { runtime } = makeHarness({ [key]: service });
      expect((runtime as unknown as Record<string, unknown>)[getter]).toBe(service);
    });
  }

  it('returns the mounted session persistence service', () => {
    const service = { tag: 'persistence' };
    const { runtime } = makeHarness({ sessionPersistence: service });
    expect(runtime.sessionManager).toBe(service);
  });

  it('returns the mounted lsp service', () => {
    const service = { tag: 'lsp' };
    const { runtime } = makeHarness({ lsp: service });
    expect(runtime.lsp).toBe(service);
  });
});

describe('agent-dependent guards before a session is open', () => {
  it('exposes an undefined session and empty history', async () => {
    const { runtime } = makeHarness();
    expect(runtime.session).toBeUndefined();
    await expect(runtime.history()).resolves.toEqual([]);
    expect(runtime.contextUsage).toBeUndefined();
  });

  it('refuses loop and vibe control without a model', () => {
    const { runtime } = makeHarness();
    expect(() => runtime.startLoop()).toThrow(NO_MODEL);
    expect(() => runtime.stopLoop()).toThrow(NO_MODEL);
    expect(() => runtime.loopStatus()).toThrow(NO_MODEL);
    expect(() => runtime.startVibe()).toThrow(NO_MODEL);
    expect(() => runtime.stopVibe()).toThrow(NO_MODEL);
    expect(() => runtime.vibeStatus()).toThrow(NO_MODEL);
    expect(() => runtime.disarmGoal()).toThrow(NO_MODEL);
  });

  it('refuses effort and selection reads without a model', async () => {
    const { runtime } = makeHarness();
    await expect(runtime.efforts()).rejects.toThrow(NO_MODEL);
    expect(() => runtime.selection()).toThrow(NO_MODEL);
    expect(() => (runtime as unknown as Record<string, unknown>).routedModel).toThrow(NO_MODEL);
    expect(() => (runtime as unknown as Record<string, unknown>).thinkingLevel).toThrow(NO_MODEL);
  });

  it('rejects compaction, stats, and cd without a model', async () => {
    const { runtime } = makeHarness();
    const signal = new AbortController().signal;
    await expect(runtime.compactIfNeeded('pressure', signal)).rejects.toThrow(NO_MODEL);
    await expect(runtime.compactNow(signal)).rejects.toThrow(NO_MODEL);
    await expect(runtime.stats()).rejects.toThrow(NO_MODEL);
    await expect(runtime.cd()).rejects.toThrow(NO_MODEL);
  });
});

describe('stateful members', () => {
  it('exposes the owning context and the model runtime', () => {
    const { runtime, mockCtx } = makeHarness();
    expect(runtime.context).toBe(mockCtx);
    expect(runtime.modelRuntime).toBe(mockCtx.llm);
  });

  it('starts with no auth failure and passes connection facts through', () => {
    const { runtime } = makeHarness();
    expect(runtime.authFailed).toBe(false);
    const facts = { provider: 'kilo', ok: true };
    runtime.connectionFacts = facts as never;
    expect(runtime.connectionFacts).toBe(facts);
  });

  it('unsubscribes tool-event listeners safely', () => {
    const { runtime } = makeHarness();
    const listener = vi.fn();
    const unsubscribe = runtime.on('tool_execution_start', listener as never);
    expect(typeof unsubscribe).toBe('function');
    unsubscribe();
    // Double unsubscribe and listeners for other event families stay safe.
    expect(() => unsubscribe()).not.toThrow();
    const other = runtime.on('tool_execution_end', vi.fn() as never);
    expect(() => other()).not.toThrow();
  });

  it('reports the missing shell executor', async () => {
    const { runtime } = makeHarness();
    await expect(runtime.shell('echo hi')).rejects.toThrow(
      'Shell executor is unavailable; is the tool set loaded?'
    );
  });
});
