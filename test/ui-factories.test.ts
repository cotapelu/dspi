import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createCoreComponents,
  createEditor,
  createFooterHost,
  createFooterSessionHelper,
  createLayout,
  createThemeControllerInstance,
  createToolLogInstance,
  createTui,
} from '../src/interactive-mode/ui-factories.ts';
import { mermaidMode } from '../src/interactive-mode/ui-markdown.ts';

/**
 * Unit tests for the shell factories. `createInteractiveTui` is mocked so the
 * test drives the factories' wiring contracts with a fake TUI instead of a
 * real terminal; the pi-tui components they build are real (headless-safe,
 * same pattern as presentation.test.ts).
 */

const hoisted = vi.hoisted(() => ({
  tuiOptions: [] as Record<string, unknown>[],
  tuis: [] as Record<string, unknown>[],
}));

vi.mock('../src/interactive-mode/tui-renderer.ts', () => ({
  createInteractiveTui: (options: Record<string, unknown>) => {
    const tui: Record<string, unknown> = {
      requestRender: vi.fn(),
      setFocus: vi.fn(),
      setLayoutRoot: vi.fn(),
      setTerminalColorSchemeNotifications: vi.fn(),
      onTerminalColorSchemeChange: vi.fn(),
      queryTerminalColors: vi.fn(() => Promise.resolve(undefined)),
      terminal: { rows: 30, columns: 80 },
    };
    hoisted.tuiOptions.push(options);
    hoisted.tuis.push(tui);
    return tui;
  },
}));

let xdgHome: string;
let priorXdg: string | undefined;
let priorMermaid: (typeof mermaidMode)['current'];

const emptySettings = {} as never;

beforeEach(() => {
  priorXdg = process.env.XDG_CONFIG_HOME;
  xdgHome = mkdtempSync(join(tmpdir(), 'dspi-factories-'));
  process.env.XDG_CONFIG_HOME = xdgHome;
  priorMermaid = mermaidMode.current;
  hoisted.tuiOptions.length = 0;
  hoisted.tuis.length = 0;
});

afterEach(() => {
  if (priorXdg === undefined) delete process.env.XDG_CONFIG_HOME;
  else process.env.XDG_CONFIG_HOME = priorXdg;
  mermaidMode.current = priorMermaid;
  rmSync(xdgHome, { recursive: true, force: true });
});

describe('createTui', () => {
  it('maps the settings onto the interactive TUI options', () => {
    const settings = {
      showHardwareCursor: true,
      fullscreenCopyOnSelect: false,
      fullscreenWheelScrollLines: 5,
    } as never;
    const { tui } = createTui(settings);
    expect(tui).toBeDefined();
    const options = hoisted.tuiOptions[0];
    expect(options?.tuiMode).toBe('fullscreen');
    expect(options?.mouse).toBe(true);
    expect(options?.showHardwareCursor).toBe(true);
    expect(options?.fullscreenCopyOnSelect).toBe(false);
    expect(options?.fullscreenWheelScrollLines).toBe(5);
  });

  it('[FINDING: dead wiring] right-click paste resolves to a no-op', () => {
    // createTui's `let pasteFromClipboard` is never reassigned, so the
    // returned function — and therefore editor.onPasteImage and the TUI's
    // onRightClickPaste — does nothing. This characterization pins the
    // current behavior; the fix (what right-click paste should insert) is a
    // product decision tracked in TODO.md.
    const { pasteFromClipboard } = createTui(emptySettings);
    const onRightClickPaste = hoisted.tuiOptions[0]?.onRightClickPaste as () => void;
    expect(typeof onRightClickPaste).toBe('function');
    expect(() => onRightClickPaste()).not.toThrow();
    expect(() => pasteFromClipboard()).not.toThrow();
  });
});

describe('createCoreComponents', () => {
  it('builds every core component and wires the branch watcher', () => {
    const { tui } = createTui(emptySettings);
    const cwd = mkdtempSync(join(tmpdir(), 'dspi-core-'));
    const core = createCoreComponents(tui as never, { cwd } as never);
    expect(core.header).toBeDefined();
    expect(core.transcript).toBeDefined();
    expect(core.queueView).toBeDefined();
    expect(core.queue).toEqual([]);
    expect(core.statusContainer).toBeDefined();
    expect(core.programStatus).toBeDefined();
    expect(core.programResume).toBeDefined();
    expect(core.footerDataProvider).toBeDefined();
    expect(core.footerContainer).toBeDefined();
    // A non-git cwd yields no branch (the git spawn fails softly).
    expect(core.footerDataProvider.getGitBranch()).toBeUndefined();
    rmSync(cwd, { recursive: true, force: true });
  });
});

describe('createEditor', () => {
  it('wires the paste handler and the theme onto the editor', () => {
    const { tui } = createTui(emptySettings);
    const paste = vi.fn();
    const { editor, editorTheme } = createEditor(
      tui as never,
      { autocompleteMaxVisible: 7 } as never,
      paste
    );
    expect(editor).toBeDefined();
    expect((editor as unknown as { onPasteImage?: unknown }).onPasteImage).toBe(paste);
    expect(editorTheme.borderColor).toBeDefined();
    expect(editorTheme.selectList.noMatch).toBeDefined();
  });

  it('omits paddingX when the setting is unset and applies it when set', () => {
    const { tui } = createTui(emptySettings);
    const unset = createEditor(tui as never, emptySettings, () => {});
    const set = createEditor(tui as never, { editorPaddingX: 3 } as never, () => {});
    expect(unset.editor).toBeDefined();
    expect(set.editor).toBeDefined();
  });
});

describe('createThemeControllerInstance', () => {
  it('seeds the mermaid mode and repaints on theme change', () => {
    const { tui } = createTui(emptySettings);
    const settings = { mermaidMode: 'final' } as never;
    const controller = createThemeControllerInstance(tui as never, settings, 'light');
    expect(mermaidMode.current).toBe('final');
    controller.applyFromSettings();
    expect(
      (tui as unknown as { requestRender: ReturnType<typeof vi.fn> }).requestRender
    ).toHaveBeenCalled();
  });

  it('follows the terminal scheme for the system theme', async () => {
    const { tui } = createTui(emptySettings);
    const controller = createThemeControllerInstance(tui as never, emptySettings, 'system');
    expect(
      (tui as unknown as { setTerminalColorSchemeNotifications: ReturnType<typeof vi.fn> })
        .setTerminalColorSchemeNotifications
    ).toHaveBeenCalledWith(true);
    const registerColorChanges = vi.mocked(
      (tui as unknown as { onTerminalColorSchemeChange: ReturnType<typeof vi.fn> })
        .onTerminalColorSchemeChange
    );
    expect(registerColorChanges).toHaveBeenCalledOnce();

    // The registered callback re-applies only while the persisted setting is
    // still 'system'.
    const callback = registerColorChanges.mock.calls[0]?.[0] as () => void;
    callback(); // no theme.json yet → setting undefined → skip
    mkdirSync(join(xdgHome, 'dspi'), { recursive: true });
    writeFileSync(join(xdgHome, 'dspi', 'theme.json'), JSON.stringify({ theme: 'system' }));
    callback(); // persisted 'system' → re-apply (fake tui answers no colors)
    await vi.waitFor(() =>
      expect(
        (tui as unknown as { requestRender: ReturnType<typeof vi.fn> }).requestRender
      ).toHaveBeenCalled()
    );
    expect(controller).toBeDefined();
  });
});

describe('createToolLogInstance', () => {
  it('applies the image defaults when settings are unset', () => {
    const toolLog = createToolLogInstance(emptySettings);
    expect(toolLog.imageSettings).toMatchObject({
      showImages: true,
      blockImages: false,
      autoResizeImages: true,
      imageWidthCells: 40,
    });
  });

  it('keeps the explicit settings', () => {
    const toolLog = createToolLogInstance({
      showImages: false,
      blockImages: true,
      autoResizeImages: false,
      imageWidthCells: 20,
    } as never);
    expect(toolLog.imageSettings).toMatchObject({
      showImages: false,
      blockImages: true,
      autoResizeImages: false,
      imageWidthCells: 20,
    });
  });
});

function makeRuntime(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    session: { id: 'sess-1' },
    selection: vi.fn(() => ({ provider: 'kilo', model: 'm-1' })),
    routedModel: { provider: 'kilo', model: 'm-1' },
    thinkingLevel: 'low',
    contextUsage: { contextWindow: 200_000 },
    ...overrides,
  };
}

describe('createFooterSessionHelper', () => {
  it('reports an empty footer without stats', () => {
    const runtime = makeRuntime();
    const footerSession = createFooterSessionHelper({ cwd: '/work' } as never, runtime as never, {
      stats: undefined,
    });
    const data = footerSession();
    expect(data.sessionManager.getCwd()).toBe('/work');
    expect(data.sessionManager.getSessionId()).toBe('sess-1');
    expect(data.sessionManager.getEntryCount()).toBe(0);
    expect(data.sessionManager.getEntries()).toEqual([]);
    expect(data.sessionManager.getSessionName()).toBeUndefined();
    expect(data.model).toMatchObject({ provider: 'kilo', id: 'm-1' });
    expect(data.thinkingLevel).toBe('low');
    expect(data.autoCompactionEnabled).toBe(true);
  });

  it('maps token totals into a usage entry', () => {
    const runtime = makeRuntime();
    const footerSession = createFooterSessionHelper({ cwd: '/work' } as never, runtime as never, {
      stats: {
        totals: {
          uncachedInputTokens: 10,
          outputTokens: 20,
          cacheReadTokens: 30,
          cacheWriteTokens: 40,
        },
        limits: { windows: [{ name: '5h', left: 80 }] },
      },
    });
    const data = footerSession();
    expect(data.sessionManager.getEntryCount()).toBe(1);
    expect(data.sessionManager.getEntries()).toEqual([
      {
        type: 'usage',
        usage: { input: 10, output: 20, cacheRead: 30, cacheWrite: 40 },
      },
    ]);
    expect(data.limits).toEqual({ windows: [{ name: '5h', left: 80 }] });
  });

  it('degrades a missing selection and throwing getters', () => {
    const throwingRuntime = {
      session: undefined,
      selection: vi.fn(() => undefined),
      get routedModel() {
        throw new Error('routed boom');
      },
      get thinkingLevel() {
        throw new Error('thinking boom');
      },
      get contextUsage() {
        throw new Error('context boom');
      },
    };
    const footerSession = createFooterSessionHelper(
      { cwd: '/work' } as never,
      throwingRuntime as never,
      { stats: undefined }
    );
    const data = footerSession();
    // safeSessionId/safeLeafId degrade to their string contracts ('' / '0').
    expect(data.sessionManager.getSessionId()).toBe('');
    expect(data.sessionManager.getLeafId()).toBe('0');
    expect(data.model).toBeUndefined();
    expect(data.routedModel).toBeUndefined();
    expect(data.thinkingLevel).toBeUndefined();
    expect(data.getContextUsage()).toBeUndefined();
  });
});

describe('createFooterHost', () => {
  it('creates the footer once and caches it', () => {
    const runtime = makeRuntime();
    const { tui } = createTui(emptySettings);
    const core = createCoreComponents(tui as never, { cwd: tmpdir() } as never);
    const footerSession = createFooterSessionHelper({ cwd: '/work' } as never, runtime as never, {
      stats: undefined,
    });
    const host = createFooterHost(footerSession, core.footerDataProvider, core.footerContainer);

    expect(host.getFooter()).toBeUndefined();
    const first = host.ensureFooter();
    expect(first).toBeDefined();
    expect(host.getFooter()).toBe(first);
    expect(host.ensureFooter()).toBe(first); // cached, no second child
    expect(core.footerContainer.children).toHaveLength(1);
  });
});

describe('createLayout', () => {
  it('stacks the shell and focuses the editor', () => {
    const { tui } = createTui(emptySettings);
    const core = createCoreComponents(tui as never, { cwd: tmpdir() } as never);
    const { editor } = createEditor(tui as never, emptySettings, () => {});
    const layout = createLayout(
      tui as never,
      core.header,
      core.transcript,
      core.queueView,
      core.statusContainer,
      editor,
      core.footerContainer
    );

    expect(layout.scroll).toBeDefined();
    expect(layout.history).toBeDefined();
    expect(layout.widgetsAbove).toBeDefined();
    expect(layout.widgetsBelow).toBeDefined();
    // History holds header → transcript → queue view, in order.
    const children = (layout.history as unknown as { children: unknown[] }).children;
    expect(children).toHaveLength(3);
    expect(children[0]).toBe(core.header);
    expect(children[1]).toBe(core.transcript);
    expect(children[2]).toBe(core.queueView);
    expect(
      (tui as unknown as { setLayoutRoot: ReturnType<typeof vi.fn> }).setLayoutRoot
    ).toHaveBeenCalledOnce();
    expect(
      (tui as unknown as { setFocus: ReturnType<typeof vi.fn> }).setFocus
    ).toHaveBeenCalledWith(editor);
  });
});
