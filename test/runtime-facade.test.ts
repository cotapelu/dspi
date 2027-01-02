import { describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

// ─────────────────────────────────────────────────────────────────────────────
// Live-session harness: open() through a mocked agents service, then the
// agent-dependent delegates. The deep module behavior lives in the
// runtime-*.ts suites; this pins the facade's forwarding contract.
// ─────────────────────────────────────────────────────────────────────────────

interface OpenHarness {
  runtime: Runtime;
  mockCtx: Context;
  mockAgent: Record<string, unknown>;
  mockHandle: Record<string, unknown>;
}

function makeOpenHarness(services: Record<string, unknown> = {}): OpenHarness {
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
  const query = {
    listSessions: vi
      .fn()
      .mockResolvedValue([
        { header: { id: 'sess-1', cwd: '/cwd1', createdAt: 1000 }, persisted: true },
      ]),
    readSession: vi.fn().mockResolvedValue({ session: { cwd: '/cwd1' }, events: [] }),
    readTitleSnapshots: vi.fn().mockResolvedValue([]),
  };
  const sessionTitle = { rename: vi.fn().mockReturnValue({ title: 'Renamed' }) };
  const workspace = {
    archiveSession: vi.fn(() => Promise.resolve()),
    unarchiveSession: vi.fn(() => Promise.resolve()),
    pinSession: vi.fn(() => Promise.resolve()),
    unpinSession: vi.fn(() => Promise.resolve()),
    archivedSessionIds: [] as string[],
    pinnedSessionIds: [] as string[],
    get: vi.fn(),
    set: vi.fn(),
  };
  const credentials = {
    authProviders: vi.fn(() => [{ value: 'kilo', label: 'Kilo' }]),
    getAuthorizationFlows: vi.fn(() => [{ id: 'flow-1' }]),
    credentialSource: vi.fn(() => Promise.resolve({ kind: 'environment', label: 'KILO_API_KEY' })),
    hasCredentials: vi.fn(() => Promise.resolve(true)),
    ambientSources: vi.fn(() => Promise.resolve([])),
    deleteRecord: vi.fn(() => Promise.resolve()),
    unset: vi.fn(() => Promise.resolve()),
    describe: vi.fn(() => Promise.resolve({ configured: true, source: 'env' })),
    describeRecord: vi.fn(() => Promise.resolve({ configured: false, writable: false })),
  };
  const authorization = { begin: vi.fn(), cancel: vi.fn(), list: vi.fn(() => []) };
  const jobsRegistry = {
    list: vi.fn(() => [{ id: 'job-1', status: 'running' }]),
    get: vi.fn(() => ({ id: 'job-1', output: 'out' })),
    readAt: vi.fn(() => ({ chunks: [{ at: 0, text: 'out' }], next: 0, lossy: false })),
    kill: vi.fn(() => ({})),
  };
  const subagents = {
    listDescendants: vi.fn(() =>
      Promise.resolve([
        { id: 'child-1', kind: 'child', label: 'Child One', depth: 1 },
        { id: 'diag-1', kind: 'diagnostic' },
      ])
    ),
    waitForTreeWork: vi.fn(() => Promise.resolve(false)),
  };
  const mockCtx = {
    get: vi.fn((key: string) => {
      if (key === 'sessionQuery') return query;
      if (key === 'sessionTitle') return sessionTitle;
      if (key === 'workspaceRegistry') return workspace;
      if (key === 'jobs') return jobsRegistry;
      if (key === 'subagents') return subagents;
      return services[key];
    }),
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
    credentials,
    authorization,
  } as unknown as Context;
  return { runtime: new Runtime(mockCtx, { cwd: '/work' }), mockCtx, mockAgent, mockHandle };
}

describe('open() and the live-agent delegates', () => {
  it('opens a session through the agents service and exposes it', async () => {
    const { runtime, mockCtx } = makeOpenHarness();
    const id = await runtime.open({ provider: 'kilo', model: 'm-1' });
    expect(id).toBe('sess-open');
    expect(
      vi.mocked(
        (mockCtx as unknown as { agents: { create: ReturnType<typeof vi.fn> } }).agents.create
      )
    ).toHaveBeenCalledOnce();
    expect(runtime.session).toBeDefined();
  });

  it('routes a resume through the agents resume service', async () => {
    const { runtime, mockCtx } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' }, { resume: 'sess-older' });
    const agents = (
      mockCtx as unknown as {
        agents: { resume: ReturnType<typeof vi.fn> };
      }
    ).agents;
    expect(agents.resume).toHaveBeenCalledOnce();
  });

  it('reads efforts and selection from the live agent', async () => {
    const { runtime } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    await expect(runtime.efforts()).resolves.toEqual({
      current: 'low',
      defaultEffort: 'medium',
      options: ['low', 'high'],
    });
    expect(runtime.selection()).toEqual({ provider: 'kilo', model: 'm-1', effort: 'low' });
  });

  it('snapshots history from the live session', async () => {
    const { runtime, mockAgent } = makeOpenHarness();
    const session = mockAgent.session as { snapshotEvents: ReturnType<typeof vi.fn> };
    session.snapshotEvents.mockReturnValue([{ type: 'turn/end' }]);
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    await expect(runtime.history()).resolves.toEqual([{ type: 'turn/end' }]);
  });

  it('changes directory through the working-directory service', async () => {
    const { runtime, mockCtx } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    await expect(runtime.cd()).resolves.toBe('/work');
    await expect(runtime.cd('/tmp/elsewhere')).resolves.toBe('/work');
    const wd = (
      mockCtx as unknown as {
        workingDirectory: { set: ReturnType<typeof vi.fn> };
      }
    ).workingDirectory;
    expect(wd.set).toHaveBeenCalled();
  });

  it('cancels the live turn and waits for idle', async () => {
    const { runtime, mockAgent } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    await expect(runtime.cancel()).resolves.toBeUndefined();
    expect(mockAgent.cancel).toHaveBeenCalled();
  });

  it('waits for idle without a tree to drain', async () => {
    const { runtime } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    await expect(runtime.waitForIdle()).resolves.toBeUndefined();
  });

  it('closes the live session and disposes the handle', async () => {
    const { runtime, mockHandle } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    await expect(runtime.close()).resolves.toBeUndefined();
    expect(mockHandle.dispose).toHaveBeenCalled();
  });

  it('lists jobs from the jobs registry and refuses without it', async () => {
    const { runtime } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    const jobs = await runtime.jobs();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.id).toBe('job-1');

    const noJobs = makeOpenHarness();
    await noJobs.runtime.open({ provider: 'kilo', model: 'm-1' });
    // The harness always provides a jobs registry; drop it for the negative path.
    vi.mocked(noJobs.mockCtx.get).mockImplementation((key: string) =>
      key === 'jobs' ? undefined : (undefined as never)
    );
    await expect(noJobs.runtime.jobs()).rejects.toThrow('Background jobs are unavailable.');
  });

  it('reads one job output through the registry', async () => {
    const { runtime } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    const output = await runtime.job('job-1');
    expect(output && typeof output === 'object').toBe(true);
    expect((output as { text: string }).text).toContain('out');
  });

  it('maps child subagents and drops diagnostic rows', async () => {
    const { runtime } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    await expect(runtime.subagents()).resolves.toEqual([
      { id: 'child-1', label: 'Child One', depth: 1, activity: undefined, hasChildren: undefined },
    ]);
  });

  it('collects stats from the live agent', async () => {
    const { runtime } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    const stats = await runtime.stats();
    expect(stats.session).toMatchObject({ id: 'sess-open' });
  });

  it('builds fork points from completed turns', async () => {
    const { runtime, mockAgent } = makeOpenHarness();
    const session = mockAgent.session as { snapshotEvents: ReturnType<typeof vi.fn> };
    session.snapshotEvents.mockReturnValue([
      { type: 'turn/start', seq: 1, data: { turn: 1 } },
      { type: 'turn/end', seq: 2, data: { turn: 1 } },
    ]);
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    const points = runtime.forkPoints();
    expect(points).toHaveLength(1);
    expect(points[0]?.value).toBe('2');
  });

  it('manages sessions through the workspace registry', async () => {
    const { runtime } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    await runtime.manageSession('sess-1', 'archive');
    await runtime.manageSession('sess-1', 'restore');
    await runtime.manageSession('sess-1', 'pin');
    await runtime.manageSession('sess-1', 'unpin');
  });
});

describe('sessions delegate', () => {
  it('lists persisted sessions from the session query', async () => {
    const { runtime } = makeOpenHarness();
    const sessions = await runtime.sessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.id).toBe('sess-1');
  });

  it('reads a session directory from the session log', async () => {
    const { runtime } = makeOpenHarness();
    await expect(runtime.sessionDirectory('sess-1')).resolves.toBe('/cwd1');
  });

  it('renames the live session through the title service', async () => {
    const { runtime } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    // The live-session path renames directly; a saved-session rename would
    // need sessionPersistence.stat to prove the root record exists.
    await expect(runtime.renameSession('sess-open', 'New name')).resolves.toBe('Renamed');
  });
});

describe('commands, attach, references, choices', () => {
  it('lists commands from the commands service', async () => {
    const { runtime } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    await expect(runtime.commands()).resolves.toEqual([]);
  });

  it('attaches a real file through the attachments service', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dspi-attach-'));
    const file = join(dir, 'note.txt');
    writeFileSync(file, 'hello attachment');
    const { runtime } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    const part = await runtime.attach(file);
    expect(part).toEqual({ type: 'file', attachment: 'admitted-attachment' });
    rmSync(dir, { recursive: true, force: true });
  });

  it('resolves empty mentions when no reference sources are mounted', async () => {
    const { runtime } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    await expect(runtime.references('query', new AbortController().signal)).resolves.toEqual([]);
  });

  it('builds choice sets', async () => {
    const { runtime } = makeOpenHarness();
    const choices = await runtime.choices('sessions');
    expect(choices).toBeDefined();
  });
});

describe('auth delegates', () => {
  it('forwards the read-only credential queries', async () => {
    const { runtime } = makeOpenHarness();
    // authProviders merges the fixed DeepSeek entry with the custom catalog;
    // the facade contract is that the merge happens and kilo stays listed.
    const providers = runtime.authProviders();
    expect(providers[0]?.value).toBe('deepseek-official');
    expect(providers.some((provider) => provider.value === 'kilo')).toBe(true);
    expect(Array.isArray(runtime.getAuthorizationFlows())).toBe(true);
    await expect(runtime.credentialSource('kilo')).resolves.toMatchObject({ kind: 'environment' });
    await expect(runtime.hasCredentials('kilo')).resolves.toBe(true);
    await expect(runtime.ambientSources('kilo')).resolves.toEqual([]);
  });

  it('deletes the credential record on logout', async () => {
    const { runtime, mockCtx } = makeOpenHarness();
    await expect(runtime.logout('kilo')).resolves.toEqual(['KILO_API_KEY']);
    const credentials = (
      mockCtx as unknown as {
        credentials: { unset: ReturnType<typeof vi.fn> };
      }
    ).credentials;
    expect(credentials.unset).toHaveBeenCalled();
  });
});

describe('stats connection probe (facade)', () => {
  it('probes the connection when stats is called with connect=true and the agent is idle', async () => {
    const { runtime } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    const stats = await runtime.stats(true);
    expect(stats.session).toMatchObject({ id: 'sess-open' });
  });

  it('skips the probe while the agent is running', async () => {
    const { runtime, mockCtx, mockAgent } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    (mockAgent as unknown as { status: string }).status = 'running';
    const stats = await runtime.stats(true);
    expect(stats.session).toMatchObject({ id: 'sess-open' });
    const llm = (mockCtx as unknown as { llm: { stream: ReturnType<typeof vi.fn> } }).llm;
    expect(llm.stream).not.toHaveBeenCalled();
  });

  it('probeConnectionForStats reports a snapshot and then probes', async () => {
    const { runtime } = makeOpenHarness();
    await runtime.open({ provider: 'kilo', model: 'm-1' });
    const seen: unknown[] = [];
    await runtime.probeConnectionForStats((stats: unknown) => seen.push(stats));
    expect(seen).toHaveLength(1);
  });

  it('releaseSessionResources is safe without a live session', () => {
    const { runtime } = makeHarness();
    expect(() => runtime.releaseSessionResources()).not.toThrow();
  });
});
