import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Unit tests for the context wiring layer (`ui-runtime.ts`).
 *
 * The module is a pure adapter: every `ctx.*` entry point must forward to the
 * extracted flow function with `ctx` first and the arguments verbatim. The
 * flow modules are mocked so the test asserts the wiring contract itself, not
 * the flows' behavior (covered by their own suites).
 */

vi.mock('../src/interactive-mode/ui-connect.ts', () => ({
  connect: vi.fn(),
  switchModel: vi.fn(),
}));
vi.mock('../src/interactive-mode/ui-commands.ts', () => ({
  handleSlashCommand: vi.fn(),
}));
vi.mock('../src/interactive-mode/ui-streaming.ts', () => ({
  handleSubmit: vi.fn(),
  executeTurn: vi.fn(),
}));
vi.mock('../src/interactive-mode/ui-lifecycle.ts', () => ({
  suspendToBackground: vi.fn(),
  cycleModel: vi.fn(),
  dequeueToEditor: vi.fn(),
  requestExit: vi.fn(),
  stop: vi.fn(),
  cancelTurn: vi.fn(),
  runBash: vi.fn(),
  startNewConversation: vi.fn(),
  runAfterFirstPaint: vi.fn(),
  openInitialSession: vi.fn(),
  openExternalEditor: vi.fn(),
  copyLastMessage: vi.fn(),
  renderToText: vi.fn(),
  cycleThinking: vi.fn(),
  toggleThinkingBlockVisibility: vi.fn(),
  copyWithSelection: vi.fn(),
}));
vi.mock('../src/interactive-mode/ui-panels.ts', () => ({
  openThemePicker: vi.fn(),
  openThinkingSelector: vi.fn(),
  openScopedModelsPicker: vi.fn(),
  openConfigSelector: vi.fn(),
  openTrustSelector: vi.fn(),
  openTreeSelector: vi.fn(),
  openImportSession: vi.fn(),
  reloadResources: vi.fn(),
  openLoopPanel: vi.fn(),
  openSessionPicker: vi.fn(),
  openSessionActionPicker: vi.fn(),
  openTodoPanel: vi.fn(),
  openSubagentPanel: vi.fn(),
  openShowImagesSelector: vi.fn(),
  openSettingsSubmenu: vi.fn(),
  dismissPanel: vi.fn(),
  delegateToTopPanel: vi.fn(),
  showPanel: vi.fn(),
  panelHeight: vi.fn(),
  select: vi.fn(),
  persistThemeSetting: vi.fn(),
  chooseResumeDirectory: vi.fn(),
}));
vi.mock('../src/interactive-mode/model-picker.ts', () => ({
  pickModel: vi.fn(),
  pickProviderModel: vi.fn(),
}));
vi.mock('../src/interactive-mode/auth-flow.ts', () => ({
  signIn: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock('../src/interactive-mode/ui-runtime-services.ts', () => ({
  createRuntimeServices: vi.fn(() => ({ update: vi.fn(), refreshStats: vi.fn() })),
}));
vi.mock('../src/interactive-mode/extension-ui-context.ts', () => ({
  createExtensionUIContext: vi.fn(() => ({ tag: 'extension-ui' })),
}));
vi.mock('../src/interactive-mode/ui-keybindings.ts', () => ({
  setupKeybindings: vi.fn(),
}));
// theme.ts is imported across the component graph (accent/dim/…); keep the
// real exports and override only the two hooks the wiring layer owns.
vi.mock('../src/interactive-mode/theme.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/interactive-mode/theme.ts')>();
  return {
    ...actual,
    currentThemeName_: vi.fn(() => 'default'),
    setThemeByName: vi.fn(() => ({ success: true })),
  };
});

import {
  wireShellContext,
  wireServices,
  wireFlowFunctions,
  wireHosts,
  wireExtensionUi,
  wireInput,
} from '../src/interactive-mode/ui-runtime.ts';
import { connect, switchModel } from '../src/interactive-mode/ui-connect.ts';
import { handleSlashCommand } from '../src/interactive-mode/ui-commands.ts';
import { handleSubmit, executeTurn } from '../src/interactive-mode/ui-streaming.ts';
import * as lifecycle from '../src/interactive-mode/ui-lifecycle.ts';
import * as panels from '../src/interactive-mode/ui-panels.ts';
import { pickModel, pickProviderModel } from '../src/interactive-mode/model-picker.ts';
import { signIn, signOut } from '../src/interactive-mode/auth-flow.ts';
import { createRuntimeServices } from '../src/interactive-mode/ui-runtime-services.ts';
import { createExtensionUIContext } from '../src/interactive-mode/extension-ui-context.ts';
import { setupKeybindings } from '../src/interactive-mode/ui-keybindings.ts';
import { setThemeByName, theme as themeProxy } from '../src/interactive-mode/theme.ts';
import {
  builtinThemeNames,
  markdownTheme,
  mermaidMode,
  mermaidTransformer,
} from '../src/interactive-mode/ui-markdown.ts';
import type { UIContext } from '../src/interactive-mode/ui-types.ts';

interface Shell {
  shell: ShellMock;
  ctx: UIContext;
}

interface ShellMock {
  ctx: UIContext;
  footerSession: () => Record<string, never>;
  footerHost: { ensureFooter: ReturnType<typeof vi.fn> };
  core: Record<string, unknown>;
  editor: { onSubmit?: (text: string) => void };
  runtime: Record<string, unknown>;
  hooks: Record<string, unknown>;
  [key: string]: unknown;
}

function makeShell(): Shell {
  const statusContainer = { show: vi.fn() };
  const footerContainer = { clear: vi.fn(), addChild: vi.fn() };
  const ctx: Record<string, unknown> = {
    overlayHandles: [] as unknown[],
    st: {
      overlayHandles: [] as unknown[],
      closing: false,
      announcedAuth: new Set<string>(),
      blockedPrompt: undefined as string | undefined,
      resume: undefined as string | undefined,
      route: { provider: 'p-1', model: undefined as string | undefined },
    },
    add: vi.fn(),
    update: vi.fn(),
    refreshStats: vi.fn(),
    runBusy: vi.fn(),
    chooseResumeDirectory: vi.fn(),
    connect: vi.fn(),
    switchModel: vi.fn(),
    select: vi.fn(),
    showPanel: vi.fn(),
    dismissPanel: vi.fn(),
  };
  const shell: ShellMock = {
    ctx: ctx as unknown as UIContext,
    options: { dshHome: '/dsh-home', signal: undefined },
    initial: { provider: 'p-1', model: 'm-1' },
    runtime: {
      session: { id: 'sess-1' },
      credentialSource: vi.fn(() => Promise.resolve({ kind: 'environment', label: 'env' })),
    },
    hooks: { afterFirstPaint: vi.fn() },
    tui: { requestRender: vi.fn() },
    core: {
      header: {},
      transcript: {},
      queueView: {},
      queue: [],
      statusContainer,
      programStatus: {},
      programResume: {},
      footerDataProvider: {},
      footerContainer,
    },
    editor: { onSubmit: undefined as ((text: string) => void) | undefined },
    editorTheme: {},
    themeController: {},
    st: ctx.st,
    footerSession: vi.fn(() => ({})),
    footerHost: { ensureFooter: vi.fn() },
    layout: { scroll: {}, history: {}, widgetsAbove: {}, widgetsBelow: {} },
  };
  return { shell, ctx: ctx as unknown as UIContext };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('wireShellContext', () => {
  it('attaches state, components, runtime, and static references', () => {
    const { shell, ctx } = makeShell();
    wireShellContext(shell as never);
    const assigned = ctx as unknown as Record<string, unknown>;
    expect(assigned.tui).toBe(shell.tui);
    expect(assigned.runtime).toBe(shell.runtime);
    expect(assigned.options).toBe(shell.options);
    expect(assigned.initial).toBe(shell.initial);
    expect(assigned.st).toBe(shell.st);
    expect(assigned.editor).toBe(shell.editor);
    expect(assigned.editorTheme).toBe(shell.editorTheme);
    expect(assigned.themeController).toBe(shell.themeController);
    expect(assigned.footerSession).toBe(shell.footerSession);
    expect(assigned.mermaidMode).toBe(mermaidMode);
    expect(assigned.markdownTheme).toBe(markdownTheme);
    expect(assigned.mermaidTransformer).toBe(mermaidTransformer);
    expect(assigned.ensureFooter).toBe(shell.footerHost.ensureFooter);
    expect(typeof assigned.AssistantMessageComponent).toBe('function');
    expect(typeof assigned.ToolRow).toBe('function');
    expect(typeof assigned.BashExecutionComponent).toBe('function');
    expect(typeof assigned.editInExternalEditor).toBe('function');
    expect(typeof assigned.editorCommand).toBe('function');
  });
});

describe('wireServices', () => {
  it('builds services from the shell and assigns them onto ctx', () => {
    const { shell, ctx } = makeShell();
    wireServices(shell as never);
    expect(createRuntimeServices).toHaveBeenCalledWith({
      ctx,
      footerSession: shell.footerSession,
      ensureFooter: shell.footerHost.ensureFooter,
      markdownTheme,
      mermaidTransformer,
    });
    const assigned = ctx as unknown as Record<string, unknown>;
    expect(typeof assigned.update).toBe('function');
    expect(typeof assigned.refreshStats).toBe('function');
  });
});

describe('wireFlowFunctions', () => {
  it('forwards connect/switchModel with a default connection object', () => {
    const { shell, ctx } = makeShell();
    wireFlowFunctions(shell as never);
    const route = { provider: 'p', model: 'm' };
    (ctx.connect as unknown as (r: unknown) => void)(route);
    expect(connect).toHaveBeenCalledWith(ctx, route, {});
    (ctx.switchModel as unknown as (r: unknown, c: unknown) => void)(route, { x: 1 });
    expect(switchModel).toHaveBeenCalledWith(ctx, route, { x: 1 });
  });

  it('forwards slash commands and the turn runner', () => {
    const { shell, ctx } = makeShell();
    wireFlowFunctions(shell as never);
    (ctx.handleSlashCommand as unknown as (t: string) => void)('/model');
    expect(handleSlashCommand).toHaveBeenCalledWith(ctx, '/model');
    const runTurn = ctx.executeTurn as unknown as (
      c: unknown,
      text: string,
      fromQueue: boolean,
      draft: string | undefined
    ) => void;
    runTurn(ctx, 'hello', true, 'draft');
    expect(executeTurn).toHaveBeenCalledWith(ctx, 'hello', true, 'draft');
  });

  it('forwards panel plumbing with the documented defaults', () => {
    const { shell, ctx } = makeShell();
    wireFlowFunctions(shell as never);
    (ctx.dismissPanel as unknown as () => void)();
    expect(panels.dismissPanel).toHaveBeenCalledWith(ctx, false);
    (ctx.dismissPanel as unknown as (clear: boolean) => void)(true);
    expect(panels.dismissPanel).toHaveBeenCalledWith(ctx, true);
    (ctx.delegateToTopPanel as unknown as (d: string) => void)('\x1b');
    expect(panels.delegateToTopPanel).toHaveBeenCalledWith(ctx, '\x1b');
    const panel = { tag: 'panel' };
    (ctx.showPanel as unknown as (p: unknown) => void)(panel);
    expect(panels.showPanel).toHaveBeenCalledWith(ctx, panel);
    (ctx.panelHeight as unknown as () => void)();
    expect(panels.panelHeight).toHaveBeenCalledWith(ctx);
    (ctx.persistThemeSetting as unknown as (s: string) => void)('dark');
    expect(panels.persistThemeSetting).toHaveBeenCalledWith(ctx, 'dark');
  });

  it('forwards lifecycle flows and renderToText without ctx', () => {
    const { shell, ctx } = makeShell();
    wireFlowFunctions(shell as never);
    (ctx.requestExit as unknown as () => void)();
    expect(lifecycle.requestExit).toHaveBeenCalledWith(ctx);
    (ctx.stop as unknown as () => void)();
    expect(lifecycle.stop).toHaveBeenCalledWith(ctx);
    (ctx.cancelTurn as unknown as () => void)();
    expect(lifecycle.cancelTurn).toHaveBeenCalledWith(ctx);
    (ctx.cycleModel as unknown as (d: 1 | -1) => void)(-1);
    expect(lifecycle.cycleModel).toHaveBeenCalledWith(ctx, -1);
    (ctx.dequeueToEditor as unknown as () => void)();
    expect(lifecycle.dequeueToEditor).toHaveBeenCalledWith(ctx);
    (ctx.startNewConversation as unknown as (clear: boolean) => void)(true);
    expect(lifecycle.startNewConversation).toHaveBeenCalledWith(ctx, true);
    (ctx.runAfterFirstPaint as unknown as () => void)();
    expect(lifecycle.runAfterFirstPaint).toHaveBeenCalledWith(ctx, shell.hooks);
    (ctx.openInitialSession as unknown as () => void)();
    expect(lifecycle.openInitialSession).toHaveBeenCalledWith(ctx);
    const component = { render: () => ['line'] };
    (ctx.renderToText as unknown as (c: unknown) => void)(component);
    expect(lifecycle.renderToText).toHaveBeenCalledWith(component);
  });

  it('forwards the remaining lifecycle wrappers', () => {
    const { shell, ctx } = makeShell();
    wireFlowFunctions(shell as never);
    (ctx.openExternalEditor as unknown as () => void)();
    expect(lifecycle.openExternalEditor).toHaveBeenCalledWith(ctx);
    (ctx.copyLastMessage as unknown as () => void)();
    expect(lifecycle.copyLastMessage).toHaveBeenCalledWith(ctx);
    (ctx.copyWithSelection as unknown as () => void)();
    expect(lifecycle.copyWithSelection).toHaveBeenCalledWith(ctx);
    (ctx.cycleThinking as unknown as () => void)();
    expect(lifecycle.cycleThinking).toHaveBeenCalledWith(ctx);
    (ctx.toggleThinkingBlockVisibility as unknown as () => void)();
    expect(lifecycle.toggleThinkingBlockVisibility).toHaveBeenCalledWith(ctx);
    (ctx.suspendToBackground as unknown as () => void)();
    expect(lifecycle.suspendToBackground).toHaveBeenCalledWith(ctx);
    const intent = { kind: 'run', command: 'ls' } as never;
    (ctx.runBash as unknown as (i: unknown) => void)(intent);
    expect(lifecycle.runBash).toHaveBeenCalledWith(ctx, intent);
    const items = [{ label: 'a', value: 'a' }];
    const onSelect = vi.fn();
    (
      ctx.select as unknown as (
        i: unknown,
        t: string,
        cb: () => void,
        s?: string,
        search?: boolean
      ) => void
    )(items, 'title', onSelect);
    expect(panels.select).toHaveBeenCalledWith(ctx, items, 'title', onSelect, undefined, true);
    (ctx.chooseResumeDirectory as unknown as (s: string) => void)('sess-1');
    expect(panels.chooseResumeDirectory).toHaveBeenCalledWith(ctx, 'sess-1');
  });

  it('wires every panel opener with ctx as its first argument', () => {
    const { shell, ctx } = makeShell();
    wireFlowFunctions(shell as never);
    const openers = ctx as unknown as Record<string, (...args: unknown[]) => void>;
    const simple: [string, keyof typeof panels][] = [
      ['openThemePicker', 'openThemePicker'],
      ['openThinkingSelector', 'openThinkingSelector'],
      ['openScopedModelsPicker', 'openScopedModelsPicker'],
      ['openConfigSelector', 'openConfigSelector'],
      ['openTrustSelector', 'openTrustSelector'],
      ['openTreeSelector', 'openTreeSelector'],
      ['openImportSession', 'openImportSession'],
      ['reloadResources', 'reloadResources'],
      ['openLoopPanel', 'openLoopPanel'],
      ['openSessionPicker', 'openSessionPicker'],
      ['openTodoPanel', 'openTodoPanel'],
      ['openSubagentPanel', 'openSubagentPanel'],
      ['openShowImagesSelector', 'openShowImagesSelector'],
      ['openSettingsSubmenu', 'openSettingsSubmenu'],
    ];
    for (const [method, flow] of simple) {
      openers[method]();
      expect(panels[flow]).toHaveBeenCalledWith(ctx);
    }
    openers.openSessionActionPicker('archive');
    expect(panels.openSessionActionPicker).toHaveBeenCalledWith(ctx, 'archive');
  });
});

describe('wireHosts', () => {
  it('assigns callbacks and host objects onto ctx', () => {
    const { shell, ctx } = makeShell();
    wireHosts(shell as never);
    const assigned = ctx as unknown as Record<string, unknown>;
    expect(assigned.callbacks).toBeDefined();
    expect(assigned.modelPickerHost).toBeDefined();
    expect(assigned.authHost).toBeDefined();
  });

  it('routes pickModel through the session id with fallbacks', () => {
    const { shell, ctx } = makeShell();
    wireHosts(shell as never);
    const pick = ctx.pickModel as unknown as (sessionId?: string) => void;
    pick();
    expect(pickModel).toHaveBeenCalledOnce();
    const host = vi.mocked(pickModel).mock.calls[0]?.[0] as { runtime: unknown };
    expect(host.runtime).toBe(shell.runtime);
    expect(vi.mocked(pickModel).mock.calls[0]?.[1]).toBe('sess-1');

    pick('sess-9');
    expect(vi.mocked(pickModel).mock.calls[1]?.[1]).toBe('sess-9');

    const noSession = makeShell();
    (noSession.shell.runtime as { session: undefined }).session = undefined;
    (noSession.ctx.st as { resume: string }).resume = 'sess-resume';
    wireHosts(noSession.shell as never);
    (noSession.ctx.pickModel as unknown as () => void)();
    expect(vi.mocked(pickModel).mock.calls.at(-1)?.[1]).toBe('sess-resume');
  });

  it('forwards provider model picking and auth flows', () => {
    const { shell, ctx } = makeShell();
    wireHosts(shell as never);
    (ctx.pickProviderModel as unknown as (p: string, s?: string) => void)('kilo', 'sess-2');
    expect(pickProviderModel).toHaveBeenCalledOnce();
    expect(vi.mocked(pickProviderModel).mock.calls[0]?.slice(1)).toEqual(['kilo', 'sess-2']);
    (ctx.signIn as unknown as (p?: string) => void)('kilo');
    expect(signIn).toHaveBeenCalledOnce();
    (ctx.signOut as unknown as () => void)();
    expect(signOut).toHaveBeenCalledOnce();
  });

  it('applyResume refuses without a model, honours a cancelled directory, and connects otherwise', async () => {
    const { shell, ctx } = makeShell();
    wireHosts(shell as never);
    const applyResume = ctx.applyResume as unknown as (value: string) => Promise<void>;
    await expect(applyResume('sess-3')).rejects.toThrow('Select a model first with /model.');

    vi.mocked(ctx.chooseResumeDirectory).mockResolvedValue(null);
    (ctx.st as { route: { model: string } }).route.model = 'm-2';
    await applyResume('sess-3');
    expect(ctx.connect).not.toHaveBeenCalled();

    vi.mocked(ctx.chooseResumeDirectory).mockResolvedValue('/work/dir');
    await applyResume('sess-3');
    expect(vi.mocked(ctx.connect)).toHaveBeenCalledWith(
      { provider: 'p-1', model: 'm-2' },
      { sessionId: 'sess-3', directory: '/work/dir' }
    );
  });

  it('announces an environment credential source exactly once', () => {
    const { shell, ctx } = makeShell();
    wireHosts(shell as never);
    const announce = ctx.announceCredentialSource as unknown as (
      provider: string,
      source: { kind: string; label: string }
    ) => void;
    announce('kilo', { kind: 'store', label: 'keychain' });
    expect(ctx.st.announcedAuth.has('kilo')).toBe(false);
    expect(ctx.add).not.toHaveBeenCalled();

    announce('kilo', { kind: 'environment', label: 'KILO_API_KEY' });
    expect(ctx.st.announcedAuth.has('kilo')).toBe(true);
    expect(ctx.add).toHaveBeenCalledWith(
      'Credentials',
      'Using KILO_API_KEY for kilo. Unset it to switch.'
    );

    announce('kilo', { kind: 'environment', label: 'KILO_API_KEY' });
    expect(ctx.add).toHaveBeenCalledOnce();
  });

  it('probeCredentialSource never interrupts the UI', async () => {
    const { shell, ctx } = makeShell();
    wireHosts(shell as never);
    const probe = ctx.probeCredentialSource as unknown as (p: string) => Promise<void>;
    await expect(probe('kilo')).resolves.toBeUndefined();
    expect(ctx.add).toHaveBeenCalledOnce();

    const failing = makeShell();
    wireHosts(failing.shell as never);
    vi.mocked(
      (failing.shell.runtime as { credentialSource: ReturnType<typeof vi.fn> }).credentialSource
    ).mockRejectedValue(new Error('probe failed'));
    await expect(
      (failing.ctx.probeCredentialSource as unknown as (p: string) => Promise<void>)('kilo')
    ).resolves.toBeUndefined();
  });

  it('authHost reads and clears the blocked prompt and tracks closings', () => {
    const { shell, ctx } = makeShell();
    wireHosts(shell as never);
    const authHost = ctx.authHost as unknown as {
      isClosing(): boolean;
      takeBlockedPrompt(): string | undefined;
      forgetAnnounced(provider: string): void;
    };
    expect(authHost.isClosing()).toBe(false);
    (ctx.st as { blockedPrompt: string }).blockedPrompt = 'prompt-1';
    expect(authHost.takeBlockedPrompt()).toBe('prompt-1');
    expect(authHost.takeBlockedPrompt()).toBeUndefined();
    (ctx.st as { announcedAuth: Set<string> }).announcedAuth.add('kilo');
    authHost.forgetAnnounced('kilo');
    expect((ctx.st as { announcedAuth: Set<string> }).announcedAuth.has('kilo')).toBe(false);
  });

  it('modelPickerHost forwards connect/switchModel/select to ctx', () => {
    const { shell, ctx } = makeShell();
    wireHosts(shell as never);
    const host = ctx.modelPickerHost as unknown as {
      connect(route: unknown, connection?: unknown): void;
      switchModel(route: unknown, connection?: unknown): void;
      select(items: unknown, title: string, onSelect: () => void): void;
    };
    const route = { provider: 'p', model: 'm' };
    host.connect(route, { sessionId: 's' });
    expect(ctx.connect).toHaveBeenCalledWith(route, { sessionId: 's' });
    host.switchModel(route);
    expect(ctx.switchModel).toHaveBeenCalledWith(route, undefined);
    const onSelect = vi.fn();
    host.select(['item'], 'title', onSelect);
    expect(ctx.select).toHaveBeenCalledWith(['item'], 'title', onSelect, undefined, undefined);
  });

  it('authHost bridges busy state, rendering, and stats onto ctx', () => {
    const { shell, ctx } = makeShell();
    // wireHosts snapshots ctx.editor at build time; the real orchestrator
    // runs wireShellContext first.
    (ctx as unknown as { editor: unknown }).editor = shell.editor;
    wireHosts(shell as never);
    const authHost = ctx.authHost as unknown as {
      runBusy(action: unknown, label: string): void;
      showPanel(panel: unknown): void;
      dismissPanel(): void;
      requestRender(): void;
      refreshStats(): void;
      editor: unknown;
    };
    const action = vi.fn();
    authHost.runBusy(action, 'Signing in');
    expect(ctx.runBusy).toHaveBeenCalledWith(action, 'Signing in');
    authHost.showPanel({ tag: 'p' });
    expect(ctx.showPanel).toHaveBeenCalledWith({ tag: 'p' });
    authHost.dismissPanel();
    expect(ctx.dismissPanel).toHaveBeenCalledWith();
    authHost.requestRender();
    expect(ctx.update).toHaveBeenCalledOnce();
    authHost.refreshStats();
    expect(ctx.refreshStats).toHaveBeenCalledOnce();
    expect(authHost.editor).toBe(shell.editor);
  });

  it('modelPickerHost reflects overlay state and forwards editor actions', () => {
    const { shell, ctx } = makeShell();
    wireHosts(shell as never);
    const host = ctx.modelPickerHost as unknown as {
      hasOverlays(): boolean;
      add(label: string, text: string): void;
      showPanel(panel: unknown): void;
      dismissPanel(clearAll?: boolean): void;
    };
    expect(host.hasOverlays()).toBe(false);
    (ctx.st as unknown as { overlayHandles: unknown[] }).overlayHandles.push({});
    expect(host.hasOverlays()).toBe(true);
    host.add('Label', 'text');
    expect(ctx.add).toHaveBeenCalledWith('Label', 'text');
    host.showPanel({ tag: 'p' });
    expect(ctx.showPanel).toHaveBeenCalledWith({ tag: 'p' });
    host.dismissPanel(true);
    expect(ctx.dismissPanel).toHaveBeenCalledWith(true);
  });
});

describe('wireExtensionUi', () => {
  it('builds the extension context over the shell and adapts every host hook', () => {
    const { shell, ctx } = makeShell();
    wireExtensionUi(shell as never);
    expect(createExtensionUIContext).toHaveBeenCalledOnce();
    const host = vi.mocked(createExtensionUIContext).mock.calls[0]?.[0] as {
      keybindings: { matches(data: string, key: string): boolean };
      status: { show(kind: string, message?: string): void };
      setFooter(component: unknown): void;
      getAllThemes(): { name: string; path: string }[];
      getTheme(name: string): unknown;
      setTheme(themeOrName: unknown): { success: boolean; error?: string };
    };
    expect((ctx as unknown as Record<string, unknown>).extensionUi).toEqual({
      tag: 'extension-ui',
    });

    // Keybindings adapt pi-tui's typed matches to the (string, string) seam.
    expect(host.keybindings.matches('\x03', 'app.clear')).toBe(true);

    // Status rows route through the status container and repaint.
    host.status.show('idle');
    expect(
      (shell.core as { statusContainer: { show: ReturnType<typeof vi.fn> } }).statusContainer.show
    ).toHaveBeenCalledWith('idle');
    host.status.show('working', 'msg');
    expect(
      (shell.core as { statusContainer: { show: ReturnType<typeof vi.fn> } }).statusContainer.show
    ).toHaveBeenCalledWith('working', { message: 'msg' });

    // Footer replacement clears the container first.
    const footerContainer = (
      shell.core as {
        footerContainer: { clear: ReturnType<typeof vi.fn>; addChild: ReturnType<typeof vi.fn> };
      }
    ).footerContainer;
    host.setFooter({ tag: 'footer' });
    expect(footerContainer.clear).toHaveBeenCalledOnce();
    expect(footerContainer.addChild).toHaveBeenCalledWith({ tag: 'footer' });

    expect(host.getAllThemes()).toEqual(builtinThemeNames().map((name) => ({ name, path: name })));
    expect(host.getTheme('default')).toBe(themeProxy);
    expect(host.getTheme('other')).toBeUndefined();
    host.setTheme('light');
    expect(setThemeByName).toHaveBeenCalledWith('light');
    expect(host.setTheme({ custom: true })).toEqual({
      success: false,
      error: 'Theme objects are not selectable in this build',
    });
  });

  it('showPanelTracked returns the handle of the panel just shown', () => {
    const { shell, ctx } = makeShell();
    wireExtensionUi(shell as never);
    const host = vi.mocked(createExtensionUIContext).mock.calls[0]?.[0] as {
      showPanel(panel: unknown): void;
      showPanelTracked(panel: unknown): unknown;
    };
    const tracked = (ctx as unknown as { overlayHandles: unknown[] }).overlayHandles;
    vi.mocked(ctx.showPanel).mockImplementation((panel: unknown) => {
      tracked.push({ panel });
    });
    const handle = host.showPanelTracked({ tag: 'p' });
    expect(handle).toEqual({ panel: { tag: 'p' } });
  });
});

describe('wireInput', () => {
  it('wires the editor submit handler and the app keybindings', () => {
    const { shell, ctx } = makeShell();
    wireInput(shell as never);
    const editor = shell.editor as { onSubmit?: (text: string) => void };
    expect(typeof editor.onSubmit).toBe('function');
    editor.onSubmit?.('hello world');
    expect(handleSubmit).toHaveBeenCalledWith(ctx, 'hello world');
    expect(setupKeybindings).toHaveBeenCalledWith(ctx);
  });
});
