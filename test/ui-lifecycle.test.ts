import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  cancelTurn,
  copyLastMessage,
  copyWithSelection,
  cycleModel,
  cycleThinking,
  dequeueToEditor,
  forceExit,
  openExternalEditor,
  openInitialSession,
  renderToText,
  requestExit,
  runAfterFirstPaint,
  startNewConversation,
  stop,
  suspendToBackground,
  toggleThinkingBlockVisibility,
} from '../src/interactive-mode/ui-lifecycle.ts';
import type { UIContext } from '../src/interactive-mode/ui-types.ts';

/**
 * Unit tests for the session-lifecycle flows. The flow modules these functions
 * delegate to (streaming, clipboard, catalog, preferences, component panels)
 * are mocked at their module boundaries so the lifecycle logic itself —
 * guards, ordering, cleanup, error paths — runs for real.
 */

const hoisted = vi.hoisted(() => ({
  setupInstances: [] as {
    args: {
      onThemePreview(theme: string): void;
      onSubmit(result: { theme: string; shareAnalytics?: boolean }): void;
      onCancel(): void;
    };
  }[],
  noticeInstances: [] as {
    args: { notices: string[]; onCancel(): void };
  }[],
}));

vi.mock('../src/interactive-mode/ui-streaming.ts', () => ({
  clearGndspTimer: vi.fn(),
  handleSubmit: vi.fn(),
  executeTurn: vi.fn(),
}));
vi.mock('../src/interactive-mode/clipboard.ts', () => ({
  copyToClipboard: vi.fn(() => Promise.resolve(true)),
  copySelection: vi.fn(() => Promise.resolve(false)),
}));
vi.mock('../src/runtime/catalog.ts', () => ({
  providers: ['kilo', 'deepseek'],
  models: vi.fn((provider: string) => [{ id: `${provider}-model-1` }]),
}));
vi.mock('../src/runtime/preferences.ts', () => ({
  loadModel: vi.fn(() => Promise.resolve(undefined)),
  preferencesPath: vi.fn((dshHome: string) => join(dshHome, 'dspi-model.json')),
}));
vi.mock('../src/interactive-mode/model-cycle.ts', () => ({
  nextProvider: vi.fn(),
}));
vi.mock('../src/interactive-mode/startup-checks.ts', () => ({
  runStartupChecks: vi.fn(() => Promise.resolve([])),
}));
vi.mock('../src/interactive-mode/components/first-time-setup.ts', () => ({
  FirstTimeSetupComponent: class {
    constructor(args: (typeof hoisted.setupInstances)[number]['args']) {
      hoisted.setupInstances.push({ args });
    }
  },
}));
vi.mock('../src/interactive-mode/components/startup-notices.ts', () => ({
  StartupNoticesComponent: class {
    constructor(args: (typeof hoisted.noticeInstances)[number]['args']) {
      hoisted.noticeInstances.push({ args });
    }
  },
}));
vi.mock('../src/interactive-mode/theme/theme.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/interactive-mode/theme/theme.ts')>();
  return { ...actual, writeThemeSetting: vi.fn(() => Promise.resolve()) };
});

import { clearGndspTimer } from '../src/interactive-mode/ui-streaming.ts';
import { copySelection, copyToClipboard } from '../src/interactive-mode/clipboard.ts';
import { models } from '../src/runtime/catalog.ts';
import { loadModel } from '../src/runtime/preferences.ts';
import { nextProvider } from '../src/interactive-mode/model-cycle.ts';
import { runStartupChecks } from '../src/interactive-mode/startup-checks.ts';
import { writeThemeSetting } from '../src/interactive-mode/theme/theme.ts';

let xdgHome: string;
let priorXdg: string | undefined;
let priorExitCode: typeof process.exitCode;

function makeCtx(overrides: Record<string, unknown> = {}): {
  ctx: UIContext;
  raw: Record<string, unknown>;
} {
  const statusContainer = { show: vi.fn() };
  const raw: Record<string, unknown> = {
    starting: false,
    startupFailed: false,
    options: { dshHome: '/tmp/dspi-lifecycle-dsh-home' },
    statusContainer,
    tui: {
      requestRender: vi.fn(),
      renderNow: vi.fn(),
      stop: vi.fn(),
      start: vi.fn(),
      setFocus: vi.fn(),
      resetTextSelection: vi.fn(),
    },
    update: vi.fn(),
    add: vi.fn(),
    extensionUi: { tag: 'ext' },
    themeSetting: 'dark',
    themeController: {
      preview: vi.fn(),
      setThemeSetting: vi.fn(),
      applyTerminalScheme: vi.fn(() => Promise.resolve()),
      applyFromSettings: vi.fn(),
      rebindTui: vi.fn(),
    },
    dismissPanel: vi.fn(),
    showPanel: vi.fn(),
    closing: false,
    route: { provider: 'kilo', model: 'kilo-model-1' },
    resume: undefined as string | undefined,
    connect: vi.fn(() => Promise.resolve()),
    switchModel: vi.fn(() => Promise.resolve()),
    pickProviderModel: vi.fn(() => Promise.resolve()),
    pickModel: vi.fn(() => Promise.resolve()),
    busyDepth: 0,
    running: false,
    programResume: { reportAgain: vi.fn() },
    editor: { getText: vi.fn(() => ''), setText: vi.fn() },
    queue: [] as { text: string; view: unknown }[],
    queueView: { removeChild: vi.fn() },
    uiSettings: { confirmExit: false, hideThinkingBlock: false },
    ask: vi.fn(() => Promise.resolve(null)),
    stop: vi.fn(() => Promise.resolve()),
    finish: vi.fn(),
    decision: undefined as ((value: null) => void) | undefined,
    selecting: false,
    transcript: { children: [] as { render(width: number): readonly string[] }[], clear: vi.fn() },
    scroll: { scrollToEnd: vi.fn(), scrollToReset: vi.fn() },
    runtime: {
      authProviders: vi.fn(() => []),
      selection: vi.fn(() => undefined),
      session: { id: 'sess-1' },
      efforts: vi.fn(() =>
        Promise.resolve({ current: 'default', defaultEffort: undefined, options: [] })
      ),
      run: vi.fn(() => Promise.resolve()),
      cancel: vi.fn(() => Promise.resolve()),
      close: vi.fn(() => Promise.resolve()),
    },
    stopping: false,
    ctrlCPending: false,
    programStatus: { working: vi.fn(), idle: vi.fn() },
    drainQueue: vi.fn(),
    editorCommand: vi.fn(() => Promise.resolve(undefined)),
    editInExternalEditor: vi.fn(() => Promise.resolve({ status: 'complete' as const })),
    liveAssistant: undefined,
    AssistantMessageComponent: class AssistantMessageComponent {},
    hideThinkingBlock: false,
    bashContext: 'old',
    refreshStats: vi.fn(() => Promise.resolve()),
    ...overrides,
  };
  return { ctx: raw as unknown as UIContext, raw };
}

beforeEach(() => {
  priorXdg = process.env.XDG_CONFIG_HOME;
  xdgHome = mkdtempSync(join(tmpdir(), 'dspi-lifecycle-'));
  process.env.XDG_CONFIG_HOME = xdgHome;
  priorExitCode = process.exitCode;
  hoisted.setupInstances.length = 0;
  hoisted.noticeInstances.length = 0;
  // Re-establish module-mock defaults: implementations set inside one test
  // must not leak into the next.
  vi.mocked(runStartupChecks).mockResolvedValue([]);
  vi.mocked(copyToClipboard).mockResolvedValue(true);
  vi.mocked(copySelection).mockResolvedValue(false);
  vi.mocked(nextProvider).mockReturnValue(undefined);
  vi.mocked(loadModel).mockResolvedValue(undefined);
});

afterEach(() => {
  if (priorXdg === undefined) delete process.env.XDG_CONFIG_HOME;
  else process.env.XDG_CONFIG_HOME = priorXdg;
  process.exitCode = priorExitCode;
  rmSync(xdgHome, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('renderToText', () => {
  it('returns undefined for an empty render', () => {
    expect(renderToText({ render: () => [] })).toBeUndefined();
  });

  it('strips ANSI colors, joins, and trims the whole block', () => {
    const component = { render: () => ['  \x1b[31mhello\x1b[0m ', 'world  '] };
    // Trim applies to the joined block, not per line.
    expect(renderToText(component)).toBe('hello \nworld');
  });
});

describe('runAfterFirstPaint', () => {
  it('returns immediately without an afterFirstPaint hook', async () => {
    const { ctx, raw } = makeCtx();
    await runAfterFirstPaint(ctx);
    expect(raw.starting).toBe(false);
    expect(raw.statusContainer !== undefined).toBe(true);
  });

  it('marks success, registers the extension UI, and removes the progress listener', async () => {
    const { ctx, raw } = makeCtx();
    const onSpy = vi.spyOn(process, 'on');
    const offSpy = vi.spyOn(process, 'off');
    const registerExtensionUi = vi.fn();

    await runAfterFirstPaint(ctx, {
      afterFirstPaint: vi.fn(() => Promise.resolve()),
      registerExtensionUi,
    });

    expect(registerExtensionUi).toHaveBeenCalledWith({ tag: 'ext' });
    expect(raw.startupFailed).toBe(false);
    expect(onSpy).toHaveBeenCalledWith('dspi:boot-progress', expect.any(Function));
    expect(offSpy).toHaveBeenCalledWith('dspi:boot-progress', expect.any(Function));
    const status = raw.statusContainer as { show: ReturnType<typeof vi.fn> };
    expect(status.show).toHaveBeenLastCalledWith('idle', { message: 'Ready' });
    expect((raw.tui as { renderNow: ReturnType<typeof vi.fn> }).renderNow).toHaveBeenCalledOnce();
  });

  it('reports boot progress while the hook runs', async () => {
    const { ctx, raw } = makeCtx();
    let progress: ((loaded: number, total: number, id: string) => void) | undefined;
    vi.spyOn(process, 'on').mockImplementation(((event: string, handler: never) => {
      if (event === 'dspi:boot-progress') progress = handler;
      return process;
    }) as never);

    await runAfterFirstPaint(ctx, {
      afterFirstPaint: vi.fn(() => {
        progress?.(1, 3, 'some-plugin');
        return Promise.resolve();
      }),
    });

    const status = raw.statusContainer as { show: ReturnType<typeof vi.fn> };
    expect(status.show).toHaveBeenCalledWith('working', {
      message: 'Loading plugins 1/3: some-plugin',
    });
  });

  it('flags a failed boot with an Error message and a retry hint', async () => {
    const { ctx, raw } = makeCtx();
    await runAfterFirstPaint(ctx, {
      afterFirstPaint: vi.fn(() => Promise.reject(new Error('plugin timeout'))),
    });
    expect(raw.startupFailed).toBe(true);
    expect(raw.add).toHaveBeenCalledWith('Error', 'plugin timeout');
    expect(raw.add).toHaveBeenCalledWith('Boot', 'Press Enter to retry, or /quit to exit.');
    const status = raw.statusContainer as { show: ReturnType<typeof vi.fn> };
    expect(status.show).toHaveBeenLastCalledWith('idle', {
      message: 'Startup failed · Enter to retry',
    });
    expect(raw.starting).toBe(false);
  });

  it('stringifies non-Error boot failures', async () => {
    const { ctx, raw } = makeCtx();
    await runAfterFirstPaint(ctx, {
      afterFirstPaint: vi.fn(() => Promise.reject('plain failure')),
    });
    expect(raw.add).toHaveBeenCalledWith('Error', 'plain failure');
  });
});

describe('openInitialSession', () => {
  it('does nothing after a failed boot', async () => {
    const { ctx } = makeCtx({ startupFailed: true });
    await openInitialSession(ctx);
    expect(ctx.connect).not.toHaveBeenCalled();
    expect(hoisted.setupInstances).toHaveLength(0);
  });

  it('connects the saved route when a model is chosen', async () => {
    const { ctx } = makeCtx();
    await openInitialSession(ctx);
    expect(ctx.connect).toHaveBeenCalledWith(
      { provider: 'kilo', model: 'kilo-model-1' },
      { sessionId: undefined, startup: true }
    );
  });

  it('runs first-run theme setup and persists the chosen theme', async () => {
    const { ctx, raw } = makeCtx({ themeSetting: '' });
    const pending = openInitialSession(ctx);
    await vi.waitFor(() => expect(hoisted.setupInstances).toHaveLength(1));
    expect(ctx.showPanel).toHaveBeenCalledOnce();

    hoisted.setupInstances[0]?.args.onThemePreview('light');
    expect(
      (raw.themeController as { preview: ReturnType<typeof vi.fn> }).preview
    ).toHaveBeenCalledWith('light');

    hoisted.setupInstances[0]?.args.onSubmit({ theme: 'light', shareAnalytics: true });
    await pending;
    expect(writeThemeSetting).toHaveBeenCalledWith('light');
    expect(raw.dismissPanel).toHaveBeenCalled();
    expect(raw.add).toHaveBeenCalledWith('Theme', 'Set to light');
    expect(raw.add).toHaveBeenCalledWith('Analytics', 'Anonymous usage data sharing enabled');
    expect(ctx.connect).toHaveBeenCalledOnce();
  });

  it('persists the system theme when first-run setup is skipped', async () => {
    const { ctx, raw } = makeCtx({ themeSetting: undefined });
    const pending = openInitialSession(ctx);
    await vi.waitFor(() => expect(hoisted.setupInstances).toHaveLength(1));
    hoisted.setupInstances[0]?.args.onCancel();
    await pending;
    expect(writeThemeSetting).toHaveBeenCalledWith('system');
    expect(
      (raw.themeController as { applyTerminalScheme: ReturnType<typeof vi.fn> }).applyTerminalScheme
    ).toHaveBeenCalledOnce();
  });

  it('surfaces startup notices and resolves them on cancel', async () => {
    const { ctx } = makeCtx();
    vi.mocked(runStartupChecks).mockResolvedValue(['tmux keys not set']);
    const pending = openInitialSession(ctx);
    await vi.waitFor(() => expect(hoisted.noticeInstances).toHaveLength(1));
    hoisted.noticeInstances[0]?.args.onCancel();
    await pending;
    expect(ctx.dismissPanel).toHaveBeenCalled();
  });

  it('treats a failing startup check as advisory', async () => {
    const { ctx } = makeCtx();
    vi.mocked(runStartupChecks).mockRejectedValue(new Error('check exploded'));
    await expect(openInitialSession(ctx)).resolves.toBeUndefined();
    expect(ctx.connect).toHaveBeenCalledOnce();
  });

  it('offers the provider picker for a known provider without a model', async () => {
    const { ctx } = makeCtx({ route: { provider: 'kilo', model: undefined } });
    await openInitialSession(ctx);
    expect(ctx.pickProviderModel).toHaveBeenCalledWith('kilo', undefined);
    expect(ctx.pickModel).not.toHaveBeenCalled();
  });

  it('falls back to the full model list for an unknown provider', async () => {
    const { ctx } = makeCtx({ route: { provider: 'mystery', model: undefined } });
    await openInitialSession(ctx);
    expect(ctx.pickModel).toHaveBeenCalledOnce();
    expect(ctx.pickProviderModel).not.toHaveBeenCalled();
  });
});

describe('suspendToBackground', () => {
  it('refuses to suspend mid-turn', () => {
    const { ctx, raw } = makeCtx({ running: true });
    suspendToBackground(ctx);
    expect(raw.add).toHaveBeenCalledWith(
      'Suspend',
      'Wait for the current turn to finish before suspending.'
    );
  });

  it('leaves the alt screen, stops the process, and restores on SIGCONT', () => {
    const { ctx, raw } = makeCtx();
    const kill = vi.spyOn(process, 'kill').mockImplementation(() => true);
    let onCont: (() => void) | undefined;
    const off = vi.fn();
    vi.spyOn(process, 'on').mockImplementation(((event: string, handler: () => void) => {
      if (event === 'SIGCONT') onCont = handler;
      return process;
    }) as never);
    vi.spyOn(process, 'off').mockImplementation(off as never);

    suspendToBackground(ctx);

    expect((raw.tui as { stop: ReturnType<typeof vi.fn> }).stop).toHaveBeenCalledWith({
      preserveScreen: false,
    });
    expect(kill).toHaveBeenCalledWith(process.pid, 'SIGTSTP');
    expect(onCont).toBeInstanceOf(Function);

    onCont?.();
    expect(
      (raw.themeController as { applyFromSettings: ReturnType<typeof vi.fn> }).applyFromSettings
    ).toHaveBeenCalledOnce();
    expect((raw.tui as { start: ReturnType<typeof vi.fn> }).start).toHaveBeenCalledOnce();
    expect(
      (raw.programResume as { reportAgain: ReturnType<typeof vi.fn> }).reportAgain
    ).toHaveBeenCalledOnce();
    expect(off).toHaveBeenCalledWith('SIGCONT', onCont);
  });
});

describe('cycleModel', () => {
  it('refuses mid-turn switches', async () => {
    const { ctx, raw } = makeCtx({ busyDepth: 1 });
    await cycleModel(ctx, 1);
    expect(raw.add).toHaveBeenCalledWith(
      'Model',
      'Wait for the current operation to finish before switching models.'
    );
    expect(nextProvider).not.toHaveBeenCalled();
  });

  it('notices when no provider is logged in', async () => {
    const { ctx, raw } = makeCtx();
    vi.mocked(nextProvider).mockReturnValue(undefined);
    await cycleModel(ctx, 1);
    expect(raw.add).toHaveBeenCalledWith(
      'Model',
      'No logged-in providers to cycle. Run /login first.'
    );
    expect(ctx.switchModel).not.toHaveBeenCalled();
  });

  it('switches to the saved model of the next provider', async () => {
    const { ctx, raw } = makeCtx();
    vi.mocked(ctx.runtime.authProviders).mockReturnValue([{ value: 'kilo' }] as never);
    vi.mocked(ctx.runtime.selection).mockReturnValue({ provider: 'deepseek' } as never);
    vi.mocked(nextProvider).mockReturnValue('kilo');
    vi.mocked(loadModel).mockResolvedValue({ provider: 'kilo', model: 'saved-model' } as never);

    await cycleModel(ctx, 1);

    expect(raw.add).toHaveBeenCalledWith('Model', 'deepseek → kilo/saved-model');
    expect(ctx.switchModel).toHaveBeenCalledWith(
      { provider: 'kilo', model: 'saved-model' },
      { sessionId: 'sess-1', notifyModel: false }
    );
  });

  it('falls back to the first catalog model when nothing is saved', async () => {
    const { ctx } = makeCtx();
    vi.mocked(ctx.runtime.authProviders).mockReturnValue([{ value: 'kilo' }] as never);
    vi.mocked(nextProvider).mockReturnValue('kilo');
    vi.mocked(loadModel).mockResolvedValue(undefined);

    await cycleModel(ctx, 1);

    expect(ctx.switchModel).toHaveBeenCalledWith(
      { provider: 'kilo', model: 'kilo-model-1' },
      { sessionId: 'sess-1', notifyModel: false }
    );
  });

  it('notices when the next provider has no models', async () => {
    const { ctx, raw } = makeCtx();
    vi.mocked(ctx.runtime.authProviders).mockReturnValue([{ value: 'kilo' }] as never);
    vi.mocked(nextProvider).mockReturnValue('kilo');
    vi.mocked(models).mockReturnValueOnce([]);

    await cycleModel(ctx, 1);

    expect(raw.add).toHaveBeenCalledWith('Model', 'kilo has no models in the catalog.');
    expect(ctx.switchModel).not.toHaveBeenCalled();
  });
});

describe('dequeueToEditor', () => {
  it('notices on an empty queue', () => {
    const { ctx, raw } = makeCtx();
    dequeueToEditor(ctx);
    expect(raw.add).toHaveBeenCalledWith('Queue', 'No queued messages.');
  });

  it('restores queued messages as one block appended to the draft', () => {
    const { ctx, raw } = makeCtx();
    const view = { tag: 'view' };
    raw.queue = [
      { text: 'first', view },
      { text: 'second', view },
    ];
    vi.mocked(ctx.editor.getText).mockReturnValue('draft');
    dequeueToEditor(ctx);
    expect(raw.queue).toHaveLength(0);
    expect(
      (raw.queueView as { removeChild: ReturnType<typeof vi.fn> }).removeChild
    ).toHaveBeenCalledWith(view);
    expect(ctx.editor.setText).toHaveBeenCalledWith('draft\n\nfirst\n\nsecond');
    expect(raw.update).toHaveBeenCalled();
  });
});

describe('requestExit', () => {
  it('stops directly without the confirm preference', async () => {
    const { ctx } = makeCtx();
    await requestExit(ctx);
    expect(ctx.stop).toHaveBeenCalledOnce();
  });

  it('stops when the user answers yes (case and whitespace insensitive)', async () => {
    const { ctx } = makeCtx({ uiSettings: { confirmExit: true } });
    vi.mocked(ctx.ask).mockResolvedValue(' Y \n');
    await requestExit(ctx);
    expect(ctx.ask).toHaveBeenCalledWith('Exit dspi? (y/n)');
    expect(ctx.stop).toHaveBeenCalledOnce();
  });

  it('keeps running on no, null, or anything else', async () => {
    for (const answer of ['n', null, 'maybe']) {
      const { ctx, raw } = makeCtx({ uiSettings: { confirmExit: true } });
      vi.mocked(ctx.ask).mockResolvedValue(answer);
      await requestExit(ctx);
      expect(ctx.stop).not.toHaveBeenCalled();
      expect(raw.update).toHaveBeenCalled();
    }
  });
});

describe('stop', () => {
  it('is a no-op while already closing', async () => {
    const { ctx } = makeCtx({ closing: true });
    await stop(ctx);
    expect(ctx.runtime.close).not.toHaveBeenCalled();
    expect(ctx.finish).not.toHaveBeenCalled();
  });

  it('closes the runtime, settles the decision, and finishes', async () => {
    const { ctx, raw } = makeCtx();
    const decision = vi.fn();
    raw.decision = decision;
    raw.selecting = true;

    await stop(ctx);

    expect(raw.closing).toBe(true);
    expect(clearGndspTimer).toHaveBeenCalledWith(ctx);
    expect(decision).toHaveBeenCalledWith(null);
    expect(raw.selecting).toBe(false);
    expect(ctx.runtime.close).toHaveBeenCalledOnce();
    expect(ctx.finish).toHaveBeenCalledOnce();
  });

  it('reports a close failure and still finishes', async () => {
    const { ctx, raw } = makeCtx();
    vi.mocked(ctx.runtime.close).mockRejectedValue(new Error('close exploded'));
    await stop(ctx);
    expect(raw.add).toHaveBeenCalledWith('Error', 'close exploded');
    expect(process.exitCode).toBe(1);
    expect(ctx.finish).toHaveBeenCalledOnce();
  });
});

describe('forceExit', () => {
  it('lets a graceful stop win without tearing the terminal down', async () => {
    const { ctx, raw } = makeCtx();
    await forceExit(ctx);
    expect(ctx.stop).toHaveBeenCalledOnce();
    expect((raw.tui as { stop: ReturnType<typeof vi.fn> }).stop).not.toHaveBeenCalled();
  });

  it('tears down and exits after the grace period when stop hangs', async () => {
    vi.useFakeTimers();
    try {
      const { ctx, raw } = makeCtx();
      vi.mocked(ctx.stop).mockImplementation(() => new Promise(() => {}));
      const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);

      const pending = forceExit(ctx);
      await vi.advanceTimersByTimeAsync(2_100);
      await pending;

      expect((raw.tui as { stop: ReturnType<typeof vi.fn> }).stop).toHaveBeenCalledWith({
        preserveScreen: true,
      });
      expect(exit).toHaveBeenCalledWith(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('cancelTurn', () => {
  it('is a no-op while already stopping', () => {
    const { ctx } = makeCtx({ stopping: true });
    cancelTurn(ctx);
    expect(ctx.runtime.cancel).not.toHaveBeenCalled();
  });

  it('stops the turn, notices, and drains when nothing is queued', async () => {
    const { ctx, raw } = makeCtx();
    cancelTurn(ctx);
    expect(raw.stopping).toBe(true);
    expect(ctx.runtime.cancel).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(raw.stopping).toBe(false));
    expect(raw.add).toHaveBeenCalledWith('Interrupted');
    expect(raw.ctrlCPending).toBe(false);
    expect(ctx.drainQueue).toHaveBeenCalledOnce();
    expect((raw.programStatus as { idle: ReturnType<typeof vi.fn> }).idle).toHaveBeenCalledOnce();
  });

  it('stays quiet when a queued prompt starts the next turn', async () => {
    const { ctx, raw } = makeCtx();
    raw.queue = [{ text: 'q', view: {} }];
    cancelTurn(ctx);
    await vi.waitFor(() => expect(raw.stopping).toBe(false));
    expect(raw.add).not.toHaveBeenCalledWith('Interrupted');
  });

  it('reports a cancel failure', async () => {
    const { ctx, raw } = makeCtx();
    vi.mocked(ctx.runtime.cancel).mockRejectedValue(new Error('cancel exploded'));
    cancelTurn(ctx);
    await vi.waitFor(() => expect(raw.stopping).toBe(false));
    expect(raw.add).toHaveBeenCalledWith('Error', 'cancel exploded');
  });
});

describe('openExternalEditor', () => {
  it('notices when no editor is configured', async () => {
    const { ctx, raw } = makeCtx();
    await openExternalEditor(ctx);
    expect(raw.add).toHaveBeenCalledWith('Error', 'No editor configured. Set $EDITOR or $VISUAL.');
    expect((raw.tui as { stop: ReturnType<typeof vi.fn> }).stop).not.toHaveBeenCalled();
  });

  it('reads the edited draft back and restores the TUI', async () => {
    const { ctx, raw } = makeCtx();
    vi.mocked(ctx.editorCommand).mockResolvedValue('vim');
    vi.mocked(ctx.editInExternalEditor).mockResolvedValue({
      status: 'complete',
      content: 'edited draft',
    });

    await openExternalEditor(ctx);

    expect(ctx.editor.setText).toHaveBeenCalledWith('edited draft');
    expect(raw.add).toHaveBeenCalledWith('Editor', 'Saved from vim.');
    expect((raw.tui as { stop: ReturnType<typeof vi.fn> }).stop).toHaveBeenCalledWith({
      preserveScreen: true,
    });
    expect(
      (raw.themeController as { rebindTui: ReturnType<typeof vi.fn> }).rebindTui
    ).toHaveBeenCalledWith(raw.tui);
    expect((raw.tui as { setFocus: ReturnType<typeof vi.fn> }).setFocus).toHaveBeenCalledWith(
      raw.editor
    );
  });

  it('reports a cancelled edit and still restores the TUI', async () => {
    const { ctx, raw } = makeCtx();
    vi.mocked(ctx.editorCommand).mockResolvedValue('vim');
    vi.mocked(ctx.editInExternalEditor).mockResolvedValue({
      status: 'cancelled',
      message: 'Editor exited non-zero.',
    });
    await openExternalEditor(ctx);
    expect(raw.add).toHaveBeenCalledWith('Editor', 'Editor exited non-zero.');
    expect((raw.tui as { start: ReturnType<typeof vi.fn> }).start).toHaveBeenCalledOnce();
  });

  it('restores the TUI even when the editor call rejects', async () => {
    const { ctx, raw } = makeCtx();
    vi.mocked(ctx.editorCommand).mockResolvedValue('vim');
    vi.mocked(ctx.editInExternalEditor).mockRejectedValue(new Error('editor crashed'));
    await expect(openExternalEditor(ctx)).rejects.toThrow('editor crashed');
    expect((raw.tui as { start: ReturnType<typeof vi.fn> }).start).toHaveBeenCalledOnce();
  });
});

describe('copyLastMessage / copyWithSelection', () => {
  it('copies the newest non-empty transcript row', async () => {
    const { ctx, raw } = makeCtx();
    raw.transcript = {
      children: [{ render: () => [] }, { render: () => ['\x1b[31manswer\x1b[0m'] }],
      clear: vi.fn(),
    };
    await copyLastMessage(ctx);
    expect(copyToClipboard).toHaveBeenCalledWith('answer');
    expect(raw.add).toHaveBeenCalledWith('Copied', 'Last message copied to clipboard.');
  });

  it('notices when the clipboard is unavailable', async () => {
    const { ctx, raw } = makeCtx();
    raw.transcript = { children: [{ render: () => ['text'] }], clear: vi.fn() };
    vi.mocked(copyToClipboard).mockResolvedValueOnce(false);
    await copyLastMessage(ctx);
    expect(raw.add).toHaveBeenCalledWith('Error', 'No clipboard mechanism available.');
  });

  it('notices when there is nothing to copy', async () => {
    const { ctx, raw } = makeCtx();
    await copyLastMessage(ctx);
    expect(raw.add).toHaveBeenCalledWith('Error', 'Nothing to copy yet.');
  });

  it('prefers the active selection', async () => {
    const { ctx, raw } = makeCtx();
    vi.mocked(copySelection).mockResolvedValueOnce(true);
    await copyWithSelection(ctx);
    expect(raw.add).toHaveBeenCalledWith('Copied', 'Selection copied to clipboard.');
    expect(copyToClipboard).not.toHaveBeenCalled();
  });

  it('falls back to the last message without a selection', async () => {
    const { ctx, raw } = makeCtx();
    raw.transcript = { children: [{ render: () => ['fallback'] }], clear: vi.fn() };
    await copyWithSelection(ctx);
    expect(copyToClipboard).toHaveBeenCalledWith('fallback');
  });
});

describe('cycleThinking', () => {
  it('notices without a session', async () => {
    const { ctx, raw } = makeCtx();
    (raw.runtime as { session: undefined }).session = undefined;
    await cycleThinking(ctx);
    expect(raw.add).toHaveBeenCalledWith('Error', 'No model selected. Run /model.');
  });

  it('reports an efforts lookup failure', async () => {
    const { ctx, raw } = makeCtx();
    vi.mocked(ctx.runtime.efforts).mockRejectedValue(new Error('no info'));
    await cycleThinking(ctx);
    expect(raw.add).toHaveBeenCalledWith('Error', 'no info');
  });

  it('wraps from the last effort back to the provider default', async () => {
    const { ctx, raw } = makeCtx();
    vi.mocked(ctx.runtime.efforts).mockResolvedValue({
      current: 'high',
      defaultEffort: undefined,
      options: ['medium', 'high'],
    });
    await cycleThinking(ctx);
    expect(ctx.runtime.run).toHaveBeenCalledWith('/effort default', undefined, [], {
      commands: false,
    });
    expect(raw.add).toHaveBeenCalledWith('Reasoning', 'Reasoning effort: provider default');
    expect(ctx.refreshStats).toHaveBeenCalledOnce();
  });

  it('advances to the next named effort', async () => {
    const { ctx, raw } = makeCtx();
    vi.mocked(ctx.runtime.efforts).mockResolvedValue({
      current: 'default',
      defaultEffort: undefined,
      options: ['low'],
    });
    await cycleThinking(ctx);
    expect(ctx.runtime.run).toHaveBeenCalledWith('/effort low', undefined, [], {
      commands: false,
    });
    expect(raw.add).toHaveBeenCalledWith('Reasoning', 'Reasoning effort: low');
  });

  it('reports a failed effort switch', async () => {
    const { ctx, raw } = makeCtx();
    vi.mocked(ctx.runtime.run).mockRejectedValue(new Error('run failed'));
    await cycleThinking(ctx);
    expect(raw.add).toHaveBeenCalledWith('Error', 'run failed');
  });
});

describe('toggleThinkingBlockVisibility', () => {
  it('flips, persists, and applies the flag to live components', async () => {
    class AssistantMessageComponent {
      hidden: boolean | undefined;
      setHideThinkingBlock(value: boolean): void {
        this.hidden = value;
      }
    }
    const child = new AssistantMessageComponent();
    const live = new AssistantMessageComponent();
    const { ctx, raw } = makeCtx({
      AssistantMessageComponent,
      transcript: { children: [child, { render: () => [] }], clear: vi.fn() },
      liveAssistant: live,
    });

    await toggleThinkingBlockVisibility(ctx);

    expect(raw.hideThinkingBlock).toBe(true);
    expect(child.hidden).toBe(true);
    expect(live.hidden).toBe(true);
    expect(raw.add).toHaveBeenCalledWith('Preferences', 'Reasoning blocks: hidden');
    expect((raw.uiSettings as { hideThinkingBlock: boolean }).hideThinkingBlock).toBe(true);
    // writeUiSettings persisted to the XDG temp dir (beforeEach seam).
    expect(raw.update).toHaveBeenCalled();
  });

  it('toggles back to visible', async () => {
    const { ctx, raw } = makeCtx({ hideThinkingBlock: true });
    await toggleThinkingBlockVisibility(ctx);
    expect(raw.hideThinkingBlock).toBe(false);
    expect(raw.add).toHaveBeenCalledWith('Preferences', 'Reasoning blocks: visible');
  });
});

describe('startNewConversation', () => {
  it('clears the bash context and resets bash context only', async () => {
    const { ctx, raw } = makeCtx({ route: { provider: 'kilo', model: undefined } });
    await startNewConversation(ctx, false);
    expect(raw.bashContext).toBe('');
    expect(ctx.pickModel).toHaveBeenCalledOnce();
    expect(ctx.connect).not.toHaveBeenCalled();
  });

  it('wipes the transcript for a clear conversation', async () => {
    const { ctx, raw } = makeCtx();
    await startNewConversation(ctx, true);
    expect((raw.transcript as { clear: ReturnType<typeof vi.fn> }).clear).toHaveBeenCalledOnce();
    expect(
      (raw.scroll as { scrollToEnd: ReturnType<typeof vi.fn> }).scrollToEnd
    ).toHaveBeenCalled();
    expect(
      (raw.tui as { resetTextSelection: ReturnType<typeof vi.fn> }).resetTextSelection
    ).toHaveBeenCalled();
  });

  it('connects with the kept transcript and reports the new session', async () => {
    const { ctx, raw } = makeCtx();
    await startNewConversation(ctx, false);
    expect(ctx.connect).toHaveBeenCalledWith(
      { provider: 'kilo', model: 'kilo-model-1' },
      { keepTranscript: true }
    );
    expect(raw.add).toHaveBeenCalledWith('New conversation', 'sess-1');
  });

  it('stays quiet while closing or without a session', async () => {
    const closing = makeCtx({ closing: true });
    await startNewConversation(closing.ctx, false);
    expect(closing.raw.add).not.toHaveBeenCalledWith('New conversation', expect.anything());

    const noSession = makeCtx();
    (noSession.raw.runtime as { session: undefined }).session = undefined;
    await startNewConversation(noSession.ctx, false);
    expect(noSession.raw.add).not.toHaveBeenCalledWith('New conversation', expect.anything());
  });
});
