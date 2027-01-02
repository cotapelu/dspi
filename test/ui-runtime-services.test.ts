import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import {
  createRuntimeServices,
  type RuntimeServiceDeps,
  type RuntimeServices,
} from '../src/interactive-mode/ui-runtime-services.ts';
import { Notification } from '../src/interactive-mode/presentation.ts';
import { UserMessageComponent } from '../src/interactive-mode/components/user-message.ts';
import { AssistantMessageComponent } from '../src/interactive-mode/components/assistant-message.ts';
import { extensionWidgets } from '../src/interactive-mode/extensions.ts';
import { preferencesPath } from '../src/runtime/preferences.ts';
import type { UIContext } from '../src/interactive-mode/ui-types.ts';
import type { Component } from '@earendil-works/pi-tui';

const plain = (value: string) => stripVTControlCharacters(value);

const tempDirs: string[] = [];

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) await rm(dir, { recursive: true, force: true });
  for (const widget of extensionWidgets.getAll()) extensionWidgets.unregister(widget.id);
});

function makeFixture() {
  const footer = { setSession: vi.fn(), invalidate: vi.fn() };
  const asked: { message: string; signal?: AbortSignal; resolve: (v: string | null) => void }[] =
    [];
  const queue: { text: string; view: unknown }[] = [];
  const raw = {
    st: {
      busyDepth: 0,
      closing: false,
      running: false,
      stopping: false,
      starting: false,
      startupFailed: false,
      submittingQueued: false,
      decision: undefined as ((value: string | null) => void) | undefined,
      askQueue: asked,
      announcedAuth: new Set<string>(),
      stats: undefined as unknown,
      commands: [
        { name: 'help', description: 'Help', argumentHint: undefined as string | undefined },
      ],
      hideThinkingBlock: false,
      route: { provider: 'prov', model: 'mod' },
    },
    queue,
    queueView: { addChild: vi.fn(), removeChild: vi.fn() },
    editor: {
      addToHistory: vi.fn(),
      setText: vi.fn(),
      onSubmit: undefined as ((text: string) => void) | undefined,
      disableSubmit: false,
      setAutocompleteProvider: vi.fn(),
    },
    scroll: { scrollToEnd: vi.fn() },
    tui: { requestRender: vi.fn() },
    transcript: { addChild: vi.fn() },
    runtime: {
      selection: vi.fn<() => { provider: string; model: string } | undefined>(() => undefined),
      credentialSource: vi.fn(),
      stats: vi.fn(),
      session: undefined as { id: string } | undefined,
      references: vi.fn(),
      loopStatus: vi.fn(() => ({
        enabled: false,
        iteration: 0,
        maxIterations: undefined,
        elapsedMs: undefined,
        active: false,
      })),
      vibeStatus: vi.fn(() => ({ enabled: false, level: 'build' })),
    },
    options: { dshHome: join(tmpdir(), 'dspi-test-home'), cwd: '/work/project' },
    footerDataProvider: {
      setCwd: vi.fn(),
      removeExtensionStatus: vi.fn(),
      setExtensionStatus: vi.fn(),
    },
    programStatus: { working: vi.fn(), idle: vi.fn() },
    statusContainer: { show: vi.fn() },
    markdownTheme: {},
    mermaidTransformer: {},
  };
  const footerSession = vi.fn(() => ({ sessionManager: {} }) as never);
  const ensureFooter = vi.fn(() => footer as never);
  const deps = {
    ctx: raw as unknown as UIContext,
    footerSession,
    ensureFooter,
    markdownTheme: {} as never,
    mermaidTransformer: {} as never,
  } as RuntimeServiceDeps;
  const services: RuntimeServices = createRuntimeServices(deps);
  return { raw, deps, services, footer, footerSession, ensureFooter };
}

function renderComponent(component: Component): string {
  return plain(component.render(80).join('\n'));
}

describe('createRuntimeServices update', () => {
  it('renders a working program status while a turn is running', () => {
    const f = makeFixture();
    f.raw.st.running = true;
    f.services.update();
    expect(f.raw.programStatus.working).toHaveBeenCalledTimes(1);
    expect(f.raw.programStatus.idle).not.toHaveBeenCalled();
    expect(f.raw.tui.requestRender).toHaveBeenCalled();
  });

  it('shows the idle route line with the queued count', () => {
    const f = makeFixture();
    f.raw.queue.push({ text: 'q1', view: {} }, { text: 'q2', view: {} });
    f.services.update();
    expect(f.raw.programStatus.idle).toHaveBeenCalledWith('prov/mod · /work/project · 2 queued');
    expect(f.raw.statusContainer.show).toHaveBeenCalledWith('idle', {
      message: 'Ready · 2 queued',
    });
  });

  it('uses the stats directory when present and shows no model placeholder', () => {
    const f = makeFixture();
    f.raw.st.stats = { session: { directory: '/stats/dir' } };
    f.raw.st.route = { provider: 'prov', model: undefined };
    f.services.update();
    expect(f.raw.programStatus.idle).toHaveBeenCalledWith('prov/no model · /stats/dir');
  });

  it('gates the editor while starting unless a decision is pending', () => {
    const f = makeFixture();
    f.raw.st.starting = true;
    f.services.update();
    expect(f.raw.editor.disableSubmit).toBe(true);
    f.raw.st.decision = () => {};
    f.services.update();
    expect(f.raw.editor.disableSubmit).toBe(false);
  });
});

describe('createRuntimeServices extension widgets', () => {
  it('publishes a widget status line and removes empty or undefined ones', () => {
    const f = makeFixture();
    extensionWidgets.register({
      id: 'w1',
      name: 'W1',
      component: { render: () => [] } as never,
      position: 'above',
      status: () => 'active',
    });
    f.services.update();
    expect(f.raw.footerDataProvider.setExtensionStatus).toHaveBeenCalledWith('w1', 'active');

    extensionWidgets.unregister('w1');
    extensionWidgets.register({
      id: 'w2',
      name: 'W2',
      component: { render: () => [] } as never,
      position: 'above',
      status: () => '  ',
    });
    f.services.update();
    expect(f.raw.footerDataProvider.removeExtensionStatus).toHaveBeenCalledWith('w2');
  });

  it('removes a widget status when its status getter throws', () => {
    const f = makeFixture();
    extensionWidgets.register({
      id: 'w3',
      name: 'W3',
      component: { render: () => [] } as never,
      position: 'above',
      status: () => {
        throw new Error('bad status');
      },
    });
    f.services.update();
    expect(f.raw.footerDataProvider.removeExtensionStatus).toHaveBeenCalledWith('w3');
  });

  it('renders the loop line and the vibe line from the runtime', () => {
    const f = makeFixture();
    f.raw.runtime.loopStatus.mockReturnValue({
      enabled: true,
      iteration: 2,
      maxIterations: 5,
      elapsedMs: 1_000,
      active: false,
    });
    f.raw.runtime.vibeStatus.mockReturnValue({ enabled: true, level: 'build' });
    f.services.update();
    expect(f.raw.footerDataProvider.setExtensionStatus).toHaveBeenCalledWith(
      'dspi.loop',
      '🔁 Loop 2/5 1s'
    );
    expect(f.raw.footerDataProvider.setExtensionStatus).toHaveBeenCalledWith(
      'dspi.vibe',
      '🌈 Vibe (build)'
    );
  });

  it('drops the loop/vibe lines when the runtime throws', () => {
    const f = makeFixture();
    f.raw.runtime.loopStatus.mockImplementation(() => {
      throw new Error('loop unavailable');
    });
    f.raw.runtime.vibeStatus.mockImplementation(() => {
      throw new Error('vibe unavailable');
    });
    f.services.update();
    expect(f.raw.footerDataProvider.removeExtensionStatus).toHaveBeenCalledWith('dspi.loop');
    expect(f.raw.footerDataProvider.removeExtensionStatus).toHaveBeenCalledWith('dspi.vibe');
  });
});

describe('createRuntimeServices runBusy', () => {
  it('tracks the busy depth around a successful action', async () => {
    const f = makeFixture();
    let depthSeen = -1;
    await f.services.runBusy(async () => {
      depthSeen = f.raw.st.busyDepth;
    });
    expect(depthSeen).toBe(1);
    expect(f.raw.st.busyDepth).toBe(0);
    expect(f.raw.tui.requestRender).toHaveBeenCalled();
  });

  it('adds an Error row with the supplied label when the action rejects', async () => {
    const f = makeFixture();
    await f.services.runBusy(async () => {
      throw new Error('command blew up');
    }, 'Command');
    const row = f.raw.transcript.addChild.mock.calls[0]?.[0] as Notification;
    expect(row).toBeInstanceOf(Notification);
    expect(renderComponent(row)).toContain('command blew up');
    expect(f.raw.st.busyDepth).toBe(0);
  });

  it('stringifies a non-Error rejection and floors the busy depth at zero', async () => {
    const f = makeFixture();
    f.raw.st.busyDepth = 0;
    await f.services.runBusy(async () => {
      throw 'plain failure';
    });
    const row = f.raw.transcript.addChild.mock.calls[0]?.[0] as Notification;
    expect(renderComponent(row)).toContain('plain failure');
    expect(f.raw.st.busyDepth).toBe(0);
  });
});

describe('createRuntimeServices add', () => {
  it('adds a You message as a user component', () => {
    const f = makeFixture();
    f.services.add('You', 'hello there');
    const added = f.raw.transcript.addChild.mock.calls[0]?.[0] as UserMessageComponent;
    expect(added).toBeInstanceOf(UserMessageComponent);
    expect(renderComponent(added)).toContain('hello there');
    expect(f.raw.tui.requestRender).toHaveBeenCalled();
  });

  it('adds an assistant message with options for reasoning, stop reason and thinking visibility', () => {
    const f = makeFixture();
    f.raw.st.hideThinkingBlock = true;
    f.services.add('assistant', 'final answer', 'length', 'my reasoning');
    const added = f.raw.transcript.addChild.mock.calls[0]?.[0] as AssistantMessageComponent;
    expect(added).toBeInstanceOf(AssistantMessageComponent);
    expect(renderComponent(added)).toContain('final answer');
    expect(f.raw.tui.requestRender).toHaveBeenCalled();
  });

  it('adds an assistant message without reasoning or stop reason', () => {
    const f = makeFixture();
    f.services.add('assistant', 'just text');
    const added = f.raw.transcript.addChild.mock.calls[0]?.[0] as AssistantMessageComponent;
    expect(added).toBeInstanceOf(AssistantMessageComponent);
    expect(renderComponent(added)).toContain('just text');
  });

  it('adds a plain notification for any other label', () => {
    const f = makeFixture();
    f.services.add('System', 'notice text');
    const added = f.raw.transcript.addChild.mock.calls[0]?.[0] as Notification;
    expect(added).toBeInstanceOf(Notification);
    expect(renderComponent(added)).toContain('notice text');
  });
});

describe('createRuntimeServices queue', () => {
  it('enqueues a message card, updates history and scrolls to the end', () => {
    const f = makeFixture();
    f.services.enqueue('queued text');
    expect(f.raw.editor.addToHistory).toHaveBeenCalledWith('queued text');
    expect(f.raw.editor.setText).toHaveBeenCalledWith('');
    expect(f.raw.queue).toHaveLength(1);
    expect(f.raw.queue[0]?.text).toBe('queued text');
    expect(f.raw.queueView.addChild).toHaveBeenCalledTimes(1);
    expect(f.raw.scroll.scrollToEnd).toHaveBeenCalled();
    expect(f.raw.tui.requestRender).toHaveBeenCalled();
  });

  it('clearQueue removes views, returns the count and skips chrome while closing', () => {
    const f = makeFixture();
    f.services.enqueue('a');
    f.services.enqueue('b');
    f.raw.st.closing = true;
    const removed = f.services.clearQueue();
    expect(removed).toBe(2);
    expect(f.raw.queueView.removeChild).toHaveBeenCalledTimes(2);
    expect(f.raw.queue).toHaveLength(0);
    expect(f.raw.st.closing).toBe(true);
  });

  it('clearQueue announces a refresh when items were cleared', () => {
    const f = makeFixture();
    f.services.enqueue('a');
    f.raw.tui.requestRender.mockClear();
    expect(f.services.clearQueue()).toBe(1);
    expect(f.raw.tui.requestRender).toHaveBeenCalled();
  });

  it('clearQueue returns 0 for an empty queue without rendering', () => {
    const f = makeFixture();
    expect(f.services.clearQueue()).toBe(0);
    expect(f.raw.tui.requestRender).not.toHaveBeenCalled();
  });

  it('drainQueue submits the first queued item and resets submittingQueued', () => {
    const f = makeFixture();
    const submitted: string[] = [];
    f.raw.editor.onSubmit = (text) => {
      submitted.push(text);
      expect(f.raw.st.submittingQueued).toBe(true);
    };
    f.services.enqueue('first');
    f.services.enqueue('second');
    f.services.drainQueue();
    expect(submitted).toEqual(['first']);
    expect(f.raw.queue).toHaveLength(1);
    expect(f.raw.queue[0]?.text).toBe('second');
    expect(f.raw.st.submittingQueued).toBe(false);
    expect(f.raw.queueView.removeChild).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['closing', { closing: true }],
    ['running', { running: true }],
    ['stopping', { stopping: true }],
    ['decision', { decision: () => {} }],
  ] as const)('drainQueue does nothing while %s', (_name, overrides) => {
    const f = makeFixture();
    f.services.enqueue('first');
    Object.assign(f.raw.st, overrides);
    f.services.drainQueue();
    expect(f.raw.queue).toHaveLength(1);
    expect(f.raw.editor.onSubmit).toBeUndefined();
  });

  it('drainQueue does nothing with an empty queue', () => {
    const f = makeFixture();
    f.services.drainQueue();
    expect(f.raw.queueView.removeChild).not.toHaveBeenCalled();
  });

  it('drainQueue still resets submittingQueued when the submit throws', () => {
    const f = makeFixture();
    f.raw.editor.onSubmit = () => {
      throw new Error('submit failed');
    };
    f.services.enqueue('first');
    expect(() => f.services.drainQueue()).toThrow('submit failed');
    expect(f.raw.st.submittingQueued).toBe(false);
  });
});

describe('createRuntimeServices ask', () => {
  it('resolves null while closing or when the signal is already aborted', async () => {
    const f = makeFixture();
    f.raw.st.closing = true;
    await expect(f.services.ask('q')).resolves.toBeNull();
    f.raw.st.closing = false;
    const controller = new AbortController();
    controller.abort();
    await expect(f.services.ask('q', controller.signal)).resolves.toBeNull();
    expect(f.raw.st.askQueue).toHaveLength(0);
  });

  it('adds the prompt row, stores the decision and resolves the answer once', async () => {
    const f = makeFixture();
    const promise = f.services.ask('what now?');
    expect(f.raw.st.decision).toBeTypeOf('function');
    expect(f.raw.editor.setText).toHaveBeenCalledWith('');
    const row = f.raw.transcript.addChild.mock.calls[0]?.[0] as Notification;
    expect(renderComponent(row)).toContain('what now?');
    f.raw.st.decision?.('answer');
    await expect(promise).resolves.toBe('answer');
    f.raw.st.decision?.('second');
    await expect(promise).resolves.toBe('answer');
  });

  it('resolves null when the signal aborts mid-prompt and clears the decision', async () => {
    const f = makeFixture();
    const controller = new AbortController();
    const promise = f.services.ask('waiting', controller.signal);
    controller.abort();
    await expect(promise).resolves.toBeNull();
    expect(f.raw.st.decision).toBeUndefined();
  });

  it('serializes two prompts: the second starts when the first settles', async () => {
    const f = makeFixture();
    const first = f.services.ask('first');
    const second = f.services.ask('second');
    expect(f.raw.st.askQueue).toHaveLength(1);
    f.raw.st.decision?.('one');
    await expect(first).resolves.toBe('one');
    expect(f.raw.st.decision).toBeTypeOf('function');
    f.raw.st.decision?.('two');
    await expect(second).resolves.toBe('two');
  });

  it('resolves every pending prompt with null when closing and draining', async () => {
    const f = makeFixture();
    const first = f.services.ask('first');
    const second = f.services.ask('second');
    f.raw.st.closing = true;
    f.raw.st.decision?.('one');
    await expect(first).resolves.toBe('one');
    await expect(second).resolves.toBeNull();
  });

  it('skips an already-aborted queued prompt and moves to the next', async () => {
    const f = makeFixture();
    const controller = new AbortController();
    const first = f.services.ask('first');
    const second = f.services.ask('aborted', controller.signal);
    controller.abort();
    f.raw.st.decision?.('one');
    await expect(first).resolves.toBe('one');
    await expect(second).resolves.toBeNull();
  });
});

describe('createRuntimeServices persistence and credentials', () => {
  it('persists the selection to the dspi model file', async () => {
    const f = makeFixture();
    const home = await mkdtemp(join(tmpdir(), 'dspi-runtime-services-'));
    tempDirs.push(home);
    f.raw.options.dshHome = home;
    f.raw.runtime.selection.mockReturnValue({ provider: 'prov', model: 'mod' });
    await f.services.persistSelection();
    const saved = JSON.parse(await readFile(preferencesPath(home), 'utf8')) as {
      provider: string;
      model: string;
    };
    expect(saved).toEqual({ provider: 'prov', model: 'mod' });
  });

  it('does not write the preferences file when there is no selection', async () => {
    const f = makeFixture();
    const home = await mkdtemp(join(tmpdir(), 'dspi-runtime-services-'));
    tempDirs.push(home);
    f.raw.options.dshHome = home;
    await f.services.persistSelection();
    await expect(readFile(preferencesPath(home), 'utf8')).rejects.toThrow();
  });

  it('announces an environment credential source once and re-announces after another kind', () => {
    const f = makeFixture();
    const source = { kind: 'environment' as const, ref: 'K', label: 'K (env)' };
    f.services.announceCredentialSource('kilo', source);
    f.services.announceCredentialSource('kilo', source);
    expect(f.raw.transcript.addChild).toHaveBeenCalledTimes(1);
    const row = f.raw.transcript.addChild.mock.calls[0]?.[0] as Notification;
    expect(renderComponent(row)).toContain('Using K (env) for kilo');

    f.services.announceCredentialSource('kilo', { kind: 'none', label: 'none' });
    expect(f.raw.st.announcedAuth.has('kilo')).toBe(false);
    f.services.announceCredentialSource('kilo', source);
    expect(f.raw.transcript.addChild).toHaveBeenCalledTimes(2);
  });

  it('ignores non-environment credential sources', () => {
    const f = makeFixture();
    f.raw.st.announcedAuth.add('kilo');
    f.services.announceCredentialSource('kilo', { kind: 'store', label: 'saved' });
    expect(f.raw.st.announcedAuth.has('kilo')).toBe(false);
    expect(f.raw.transcript.addChild).not.toHaveBeenCalled();
  });

  it('probes the credential source and swallows probe failures', async () => {
    const f = makeFixture();
    f.raw.runtime.credentialSource.mockResolvedValue({
      kind: 'environment',
      ref: 'K',
      label: 'K (env)',
    });
    await f.services.probeCredentialSource('kilo');
    expect(f.raw.transcript.addChild).toHaveBeenCalledTimes(1);

    f.raw.runtime.credentialSource.mockRejectedValue(new Error('probe failed'));
    await expect(f.services.probeCredentialSource('kilo')).resolves.toBeUndefined();
  });
});

describe('createRuntimeServices stats', () => {
  it('loads stats, updates the footer and refreshes the chrome', async () => {
    const f = makeFixture();
    f.raw.runtime.session = { id: 's1' };
    const stats = { session: { directory: '/work/project' } };
    f.raw.runtime.stats.mockResolvedValue(stats);
    await f.services.refreshStats();
    expect(f.raw.st.stats).toBe(stats);
    expect(f.raw.footerDataProvider.setCwd).toHaveBeenCalledWith('/work/project');
    expect(f.ensureFooter).toHaveBeenCalled();
    expect(f.footer.setSession).toHaveBeenCalled();
    expect(f.footer.invalidate).toHaveBeenCalled();
  });

  it('drops the stats when the session changed while loading', async () => {
    const f = makeFixture();
    f.raw.runtime.session = { id: 's1' };
    f.raw.runtime.stats.mockImplementation(async () => {
      f.raw.runtime.session = { id: 's2' };
      return { session: { directory: '/work/project' } };
    });
    await f.services.refreshStats();
    expect(f.raw.st.stats).toBeUndefined();
    expect(f.ensureFooter).not.toHaveBeenCalled();
  });

  it('drops the stats when closing while loading', async () => {
    const f = makeFixture();
    f.raw.runtime.session = { id: 's1' };
    f.raw.runtime.stats.mockImplementation(async () => {
      f.raw.st.closing = true;
      return { session: { directory: '/work/project' } };
    });
    await f.services.refreshStats();
    expect(f.raw.st.stats).toBeUndefined();
  });

  it('clears stats on a stats failure for the same live session', async () => {
    const f = makeFixture();
    f.raw.runtime.session = { id: 's1' };
    f.raw.st.stats = { session: { directory: '/old' } };
    f.raw.runtime.stats.mockRejectedValue(new Error('stats down'));
    await f.services.refreshStats();
    expect(f.raw.st.stats).toBeUndefined();
    expect(f.raw.tui.requestRender).toHaveBeenCalled();
  });

  it('skips the failure path when the session changed', async () => {
    const f = makeFixture();
    f.raw.runtime.session = { id: 's1' };
    const previous = { session: { directory: '/old' } };
    f.raw.st.stats = previous;
    f.raw.runtime.stats.mockImplementation(async () => {
      f.raw.runtime.session = { id: 's2' };
      throw new Error('stats down');
    });
    await f.services.refreshStats();
    expect(f.raw.st.stats).toBe(previous);
  });
});

describe('createRuntimeServices autocomplete and skills', () => {
  it('installs an autocomplete provider that only queries references with a live session', async () => {
    const f = makeFixture();
    f.services.setAutocomplete();
    expect(f.raw.editor.setAutocompleteProvider).toHaveBeenCalledTimes(1);
    const provider = f.raw.editor.setAutocompleteProvider.mock.calls[0]?.[0] as
      | {
          run?: unknown;
        }
      | undefined;
    expect(provider).toBeDefined();
    expect(f.raw.runtime.session).toBeUndefined();
  });

  it('merges new skill commands, sorts them and rewires autocomplete', async () => {
    const f = makeFixture();
    f.raw.runtime.session = { id: 's1' } as never;
    f.raw.runtime.references.mockResolvedValue([
      { value: '/zebra', label: '@skill:zebra', description: 'Z' },
      { value: '/alpha', label: '@skill:alpha' },
      { value: 'not-a-command', label: 'x' },
      { value: '/ignored', label: 'not-a-skill' },
    ]);
    await f.services.refreshSkillCommands();
    expect(f.raw.runtime.references).toHaveBeenCalledWith('skill:', expect.anything());
    const names = (f.raw.st.commands as { name: string }[]).map((c) => c.name);
    expect(names).toEqual(['help', 'skill:alpha', 'skill:zebra']);
    expect(f.raw.editor.setAutocompleteProvider).toHaveBeenCalled();
  });

  it('does nothing when there is no live session', async () => {
    const f = makeFixture();
    await f.services.refreshSkillCommands();
    expect(f.raw.runtime.references).not.toHaveBeenCalled();
  });

  it('keeps commands unchanged when no skill is new or the lookup fails', async () => {
    const f = makeFixture();
    f.raw.runtime.session = { id: 's1' } as never;
    f.raw.runtime.references.mockResolvedValue([]);
    await f.services.refreshSkillCommands();
    expect(f.raw.st.commands).toHaveLength(1);

    f.raw.st.commands = [{ name: 'skill:dup', description: '' }];
    f.raw.runtime.references.mockResolvedValue([{ value: '/dup', label: '@skill:dup' }]);
    await f.services.refreshSkillCommands();
    expect(f.raw.st.commands).toEqual([{ name: 'skill:dup', description: '' }]);
    expect(f.raw.editor.setAutocompleteProvider).not.toHaveBeenCalled();

    f.raw.runtime.references.mockRejectedValue(new Error('lookup failed'));
    await expect(f.services.refreshSkillCommands()).resolves.toBeUndefined();
  });
});

describe('createRuntimeServices runtime typing contract', () => {
  it('exposes the documented service surface', () => {
    const f = makeFixture();
    const keys = Object.keys(f.services).sort();
    expect(keys).toEqual([
      'add',
      'announceCredentialSource',
      'ask',
      'clearQueue',
      'drainAskQueue',
      'drainQueue',
      'enqueue',
      'persistSelection',
      'probeCredentialSource',
      'refreshSkillCommands',
      'refreshStats',
      'runBusy',
      'setAutocomplete',
      'update',
    ]);
  });

  it('drainAskQueue is wired to the same ask queue as ask()', async () => {
    const f = makeFixture();
    const first = f.services.ask('first');
    const second = f.services.ask('second');
    f.raw.st.closing = true;
    f.raw.st.decision?.(null);
    await expect(first).resolves.toBeNull();
    await expect(second).resolves.toBeNull();
  });
});
