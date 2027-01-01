import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setupKeybindings } from '../src/interactive-mode/ui-keybindings.ts';
import {
  addExtensionTerminalInputListener,
  clearExtensionTerminalInputListeners,
} from '../src/interactive-mode/extension-terminal-input.ts';
import { extensionWidgets } from '../src/interactive-mode/extensions.ts';
import type { UIContext } from '../src/interactive-mode/ui-types.ts';

/**
 * Unit tests for the TUI input dispatcher (`ui-keybindings.ts`).
 *
 * The dispatcher is pure routing over `UIContext`, so the harness is a mocked
 * context plus a stubbed keybinding manager: `matches` is driven by an
 * action→data map, which makes every branch reachable with deterministic
 * raw key strings instead of guessing terminal escape sequences.
 */

type Listener = (data: string) => { consume: true } | undefined;

interface Harness {
  ctx: UIContext;
  raw: Record<string, unknown>;
  press: (data: string) => { consume: true } | undefined;
  /** Replace the keybinding matcher: action name → raw data that matches it. */
  stubKeys: (map: Record<string, string>) => void;
}

function makeHarness(): Harness {
  const raw: Record<string, unknown> = {
    selecting: false,
    keybindings: undefined,
    tui: { addInputListener: vi.fn() },
    delegateToTopPanel: vi.fn(() => false),
    dismissPanel: vi.fn(),
    pickModel: vi.fn(),
    cycleModel: vi.fn(),
    dequeueToEditor: vi.fn(),
    openSessionPicker: vi.fn(),
    startNewConversation: vi.fn(),
    suspendToBackground: vi.fn(),
    openExternalEditor: vi.fn(),
    copyWithSelection: vi.fn(),
    toggleThinkingBlockVisibility: vi.fn(),
    cycleThinking: vi.fn(),
    openThinkingSelector: vi.fn(),
    enqueue: vi.fn(),
    openSessionActionPicker: vi.fn(),
    requestExit: vi.fn(),
    cancelTurn: vi.fn(),
    stop: vi.fn(() => Promise.resolve()),
    add: vi.fn(),
    update: vi.fn(),
    editor: { getText: vi.fn(() => ''), setText: vi.fn() },
    queue: [] as { text: string; view: unknown }[],
    queueView: { removeChild: vi.fn() },
    pendingFiles: [] as string[],
    running: false,
    busyDepth: 0,
    ctrlCPending: false,
    decision: undefined as ((value: null) => void) | undefined,
    runtime: {
      loopStatus: vi.fn(() => ({
        enabled: false,
        iteration: 0,
        maxIterations: undefined,
        elapsedMs: undefined,
        active: false,
      })),
      stopLoop: vi.fn(),
      startLoop: vi.fn(),
      vibeStatus: vi.fn(() => ({ enabled: false, level: 'build' as const })),
      stopVibe: vi.fn(),
      startVibe: vi.fn(),
    },
    uiSettings: {} as Record<string, unknown>,
  };
  const ctx = raw as unknown as UIContext;
  setupKeybindings(ctx);
  const addInputListener = raw.tui as { addInputListener: (fn: Listener) => void };
  const registered = vi.mocked(addInputListener.addInputListener).mock.calls.at(-1)?.[0];
  if (registered === undefined) throw new Error('input listener was not registered');
  // The real keybinding manager starts a persistent fs.watch; tests replace it
  // with a stub (stubKeys) or assert on it directly, so release the watcher.
  ctx.keybindings?.dispose();
  return {
    ctx,
    raw,
    press: (data) => registered(data),
    stubKeys: (map) => {
      raw.keybindings = {
        matches: (data: string, action: string) => map[action] === data,
        dispose: vi.fn(),
      };
    },
  };
}

let xdgHome: string;
let priorXdg: string | undefined;

beforeEach(() => {
  // `writeUiSettings` (loop/vibe toggles) resolves its path from
  // XDG_CONFIG_HOME at call time — point it at a temp dir so the test never
  // touches the real user config.
  priorXdg = process.env.XDG_CONFIG_HOME;
  xdgHome = mkdtempSync(join(tmpdir(), 'dspi-kb-'));
  process.env.XDG_CONFIG_HOME = xdgHome;
});

afterEach(() => {
  clearExtensionTerminalInputListeners();
  if (priorXdg === undefined) delete process.env.XDG_CONFIG_HOME;
  else process.env.XDG_CONFIG_HOME = priorXdg;
  rmSync(xdgHome, { recursive: true, force: true });
});

describe('setupKeybindings', () => {
  it('registers an input listener and attaches the app keybinding manager', () => {
    const raw: Record<string, unknown> = {
      tui: { addInputListener: vi.fn() },
    };
    const ctx = raw as unknown as UIContext;
    setupKeybindings(ctx);
    const tui = raw.tui as { addInputListener: ReturnType<typeof vi.fn> };
    expect(tui.addInputListener).toHaveBeenCalledOnce();
    expect(ctx.keybindings).toBeDefined();
    ctx.keybindings?.dispose();
  });
});

describe('dispatchInput — overlay mode', () => {
  it('delegates Esc to the top panel when the panel consumes it', () => {
    const h = makeHarness();
    h.raw.selecting = true;
    h.raw.delegateToTopPanel = vi.fn(() => true);
    // Re-register is not possible; delegateToTopPanel is read per dispatch.
    const result = h.press('\x1b');
    expect(result).toEqual({ consume: true });
    expect(h.raw.delegateToTopPanel).toHaveBeenCalledWith('\x1b');
    expect(h.raw.dismissPanel).not.toHaveBeenCalled();
  });

  it('dismisses the panel when no panel consumes Esc', () => {
    const h = makeHarness();
    h.raw.selecting = true;
    const result = h.press('\x1b');
    expect(result).toEqual({ consume: true });
    expect(h.raw.dismissPanel).toHaveBeenCalledWith(true);
  });

  it('treats the app.clear binding as cancel while an overlay is open', () => {
    const h = makeHarness();
    h.raw.selecting = true;
    h.stubKeys({ 'app.clear': '\x01' });
    const result = h.press('\x01');
    expect(result).toEqual({ consume: true });
    expect(h.raw.dismissPanel).toHaveBeenCalledWith(true);
  });

  it('does not consume other keys while an overlay is open', () => {
    const h = makeHarness();
    h.raw.selecting = true;
    h.stubKeys({ 'app.model.select': '\x0c' });
    const result = h.press('\x0c');
    expect(result).toBeUndefined();
    expect(h.raw.pickModel).not.toHaveBeenCalled();
    expect(h.raw.dismissPanel).not.toHaveBeenCalled();
  });
});

describe('dispatchInput — extension pre-checks', () => {
  it('lets an extension terminal-input listener claim the key first', () => {
    const h = makeHarness();
    h.stubKeys({ 'app.model.select': '\x0c' });
    const unsubscribe = addExtensionTerminalInputListener((data) => data === '\x0c');
    const result = h.press('\x0c');
    expect(result).toEqual({ consume: true });
    expect(h.raw.pickModel).not.toHaveBeenCalled();
    unsubscribe();
  });

  it('lets an extension widget shortcut claim the key first', () => {
    const h = makeHarness();
    h.stubKeys({ 'app.model.select': '\x0c' });
    extensionWidgets.register({
      id: 'kb-test-widget',
      name: 'KB Test',
      component: {} as never,
      position: 'above',
      handleShortcut: (data) => data === '\x0c',
    });
    try {
      const result = h.press('\x0c');
      expect(result).toEqual({ consume: true });
      expect(h.raw.pickModel).not.toHaveBeenCalled();
    } finally {
      extensionWidgets.unregister('kb-test-widget');
    }
  });

  it('does not consult extensions while an overlay is open', () => {
    const h = makeHarness();
    h.raw.selecting = true;
    let consulted = false;
    const unsubscribe = addExtensionTerminalInputListener((data) => {
      consulted = true;
      return data === '\x1b';
    });
    const result = h.press('\x1b');
    expect(result).toEqual({ consume: true });
    expect(consulted).toBe(false);
    expect(h.raw.dismissPanel).toHaveBeenCalledWith(true);
    unsubscribe();
  });

  it('falls through to app bindings when no extension claims the key', () => {
    const h = makeHarness();
    h.stubKeys({ 'app.model.select': '\x0c' });
    addExtensionTerminalInputListener(() => false);
    const result = h.press('\x0c');
    expect(result).toEqual({ consume: true });
    expect(h.raw.pickModel).toHaveBeenCalledOnce();
  });
});

describe('dispatchIdleKey — binding table', () => {
  it('routes model actions', () => {
    const h = makeHarness();
    h.stubKeys({
      'app.model.select': 'K1',
      'app.model.cycleForward': 'K2',
      'app.model.cycleBackward': 'K3',
    });
    expect(h.press('K1')).toEqual({ consume: true });
    expect(h.raw.pickModel).toHaveBeenCalledOnce();
    expect(h.press('K2')).toEqual({ consume: true });
    expect(h.raw.cycleModel).toHaveBeenCalledWith(1);
    expect(h.press('K3')).toEqual({ consume: true });
    expect(h.raw.cycleModel).toHaveBeenCalledWith(-1);
  });

  it('routes session and editor actions', () => {
    const h = makeHarness();
    h.stubKeys({
      'app.message.dequeue': 'K1',
      'app.session.resume': 'K2',
      'app.session.new': 'K3',
      'app.suspend': 'K4',
      'app.editor.external': 'K5',
      'app.message.copy': 'K6',
    });
    expect(h.press('K1')).toEqual({ consume: true });
    expect(h.raw.dequeueToEditor).toHaveBeenCalledOnce();
    expect(h.press('K2')).toEqual({ consume: true });
    expect(h.raw.openSessionPicker).toHaveBeenCalledOnce();
    expect(h.press('K3')).toEqual({ consume: true });
    expect(h.raw.startNewConversation).toHaveBeenCalledWith(false);
    expect(h.press('K4')).toEqual({ consume: true });
    expect(h.raw.suspendToBackground).toHaveBeenCalledOnce();
    expect(h.press('K5')).toEqual({ consume: true });
    expect(h.raw.openExternalEditor).toHaveBeenCalledOnce();
    expect(h.press('K6')).toEqual({ consume: true });
    expect(h.raw.copyWithSelection).toHaveBeenCalledOnce();
  });

  it('routes thinking actions', () => {
    const h = makeHarness();
    h.stubKeys({
      'app.thinking.toggle': 'K1',
      'app.thinking.cycle': 'K2',
      'app.thinking.select': 'K3',
    });
    expect(h.press('K1')).toEqual({ consume: true });
    expect(h.raw.toggleThinkingBlockVisibility).toHaveBeenCalledOnce();
    expect(h.press('K2')).toEqual({ consume: true });
    expect(h.raw.cycleThinking).toHaveBeenCalledOnce();
    expect(h.press('K3')).toEqual({ consume: true });
    expect(h.raw.openThinkingSelector).toHaveBeenCalledOnce();
  });

  it('stops an enabled loop and reports it', () => {
    const h = makeHarness();
    h.stubKeys({ 'app.loop.toggle': 'K1' });
    vi.mocked(h.ctx.runtime.loopStatus).mockReturnValue({
      enabled: true,
      iteration: 1,
      maxIterations: undefined,
      elapsedMs: undefined,
      active: true,
    });
    expect(h.press('K1')).toEqual({ consume: true });
    expect(h.ctx.runtime.stopLoop).toHaveBeenCalledOnce();
    expect(h.ctx.add).toHaveBeenCalledWith('Loop', 'Off.');
  });

  it('arms a disabled loop with the stored config', () => {
    const h = makeHarness();
    h.stubKeys({ 'app.loop.toggle': 'K1' });
    h.ctx.uiSettings.loopConfig = {};
    expect(h.press('K1')).toEqual({ consume: true });
    expect(h.ctx.runtime.startLoop).toHaveBeenCalledWith({});
    expect(h.ctx.add).toHaveBeenCalledWith('Loop', 'On — unbounded. Press Ctrl+Y again to stop.');
  });

  it('stops an enabled vibe mode and reports it', () => {
    const h = makeHarness();
    h.stubKeys({ 'app.vibe.toggle': 'K1' });
    vi.mocked(h.ctx.runtime.vibeStatus).mockReturnValue({ enabled: true, level: 'build' });
    expect(h.press('K1')).toEqual({ consume: true });
    expect(h.ctx.runtime.stopVibe).toHaveBeenCalledOnce();
    expect(h.ctx.add).toHaveBeenCalledWith('Vibe', 'Off.');
  });

  it('arms a disabled vibe mode at the stored level', () => {
    const h = makeHarness();
    h.stubKeys({ 'app.vibe.toggle': 'K1' });
    h.ctx.uiSettings.vibeLevel = 'explore';
    expect(h.press('K1')).toEqual({ consume: true });
    expect(h.ctx.runtime.startVibe).toHaveBeenCalledWith('explore');
    expect(h.ctx.add).toHaveBeenCalledWith(
      'Vibe',
      'On — level explore. Press Ctrl+Shift+Y again to stop.'
    );
  });

  it('returns undefined for unbound keys', () => {
    const h = makeHarness();
    h.stubKeys({});
    expect(h.press('q')).toBeUndefined();
  });
});

describe('dispatchGuardedKey', () => {
  it('queues a non-empty follow-up draft and consumes the key', () => {
    const h = makeHarness();
    h.stubKeys({ 'app.message.followUp': 'K1' });
    vi.mocked(h.ctx.editor.getText).mockReturnValue('next step');
    const result = h.press('K1');
    expect(result).toEqual({ consume: true });
    expect(h.ctx.enqueue).toHaveBeenCalledWith('next step');
  });

  it('consumes follow-up on an empty draft without queueing', () => {
    const h = makeHarness();
    h.stubKeys({ 'app.message.followUp': 'K1' });
    const result = h.press('K1');
    expect(result).toEqual({ consume: true });
    expect(h.ctx.enqueue).not.toHaveBeenCalled();
  });

  it('opens the archive picker for deleteNoninvasive only on an empty draft', () => {
    const h = makeHarness();
    h.stubKeys({ 'app.session.deleteNoninvasive': 'K1' });
    expect(h.press('K1')).toEqual({ consume: true });
    expect(h.raw.openSessionActionPicker).toHaveBeenCalledWith('archive');

    const h2 = makeHarness();
    h2.stubKeys({ 'app.session.deleteNoninvasive': 'K1' });
    vi.mocked(h2.ctx.editor.getText).mockReturnValue('draft');
    expect(h2.press('K1')).toBeUndefined();
    expect(h2.raw.openSessionActionPicker).not.toHaveBeenCalled();
  });

  it('exits on app.exit only when the draft is empty', () => {
    const h = makeHarness();
    h.stubKeys({ 'app.exit': 'K1' });
    expect(h.press('K1')).toEqual({ consume: true });
    expect(h.ctx.requestExit).toHaveBeenCalledOnce();

    const h2 = makeHarness();
    h2.stubKeys({ 'app.exit': 'K1' });
    vi.mocked(h2.ctx.editor.getText).mockReturnValue('draft');
    expect(h2.press('K1')).toBeUndefined();
    expect(h2.ctx.requestExit).not.toHaveBeenCalled();
  });
});

describe('handleClearKey (Ctrl+C)', () => {
  it('restores queued messages to the editor before anything else', () => {
    const h = makeHarness();
    h.stubKeys({ 'app.clear': '\x03' });
    const view = { tag: 'view-1' };
    h.raw.queue = [
      { text: 'first', view },
      { text: 'second', view },
    ];
    const result = h.press('\x03');
    expect(result).toEqual({ consume: true });
    expect(
      (h.raw.queueView as { removeChild: ReturnType<typeof vi.fn> }).removeChild
    ).toHaveBeenCalledWith(view);
    expect(h.raw.queue).toHaveLength(0);
    expect(h.ctx.editor.setText).toHaveBeenCalledWith('first\n\nsecond');
    expect(h.ctx.requestExit).not.toHaveBeenCalled();
  });

  it('force-exits on a second Ctrl+C while a stop is pending', async () => {
    const h = makeHarness();
    h.stubKeys({ 'app.clear': '\x03' });
    h.raw.ctrlCPending = true;
    h.press('\x03');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(h.ctx.stop).toHaveBeenCalledOnce();
  });

  it('clears the draft and attachments when input is pending', () => {
    const h = makeHarness();
    h.stubKeys({ 'app.clear': '\x03' });
    vi.mocked(h.ctx.editor.getText).mockReturnValue('draft');
    h.raw.pendingFiles = ['a.txt'];
    h.press('\x03');
    expect(h.ctx.editor.setText).toHaveBeenCalledWith('');
    expect(h.raw.pendingFiles).toEqual([]);
    expect(h.ctx.update).toHaveBeenCalled();
    expect(h.ctx.requestExit).not.toHaveBeenCalled();
  });

  it('interrupts a live turn', () => {
    const h = makeHarness();
    h.stubKeys({ 'app.clear': '\x03' });
    h.raw.running = true;
    h.press('\x03');
    expect(h.raw.ctrlCPending).toBe(true);
    expect(h.ctx.cancelTurn).toHaveBeenCalledOnce();
  });

  it('interrupts via busyDepth even when not running', () => {
    const h = makeHarness();
    h.stubKeys({ 'app.clear': '\x03' });
    h.raw.busyDepth = 1;
    h.press('\x03');
    expect(h.ctx.cancelTurn).toHaveBeenCalledOnce();
  });

  it('requests exit when idle with an empty draft', () => {
    const h = makeHarness();
    h.stubKeys({ 'app.clear': '\x03' });
    h.press('\x03');
    expect(h.ctx.requestExit).toHaveBeenCalledOnce();
  });

  it('clears attachments as a draft signal', () => {
    const h = makeHarness();
    h.stubKeys({ 'app.clear': '\x03' });
    h.raw.pendingFiles = ['a.txt'];
    h.press('\x03');
    expect(h.ctx.editor.setText).toHaveBeenCalledWith('');
    expect(h.raw.pendingFiles).toEqual([]);
  });
});

describe('handleInterruptKey (Esc)', () => {
  it('resolves a pending decision with null', () => {
    const h = makeHarness();
    h.stubKeys({ 'app.interrupt': '\x1b' });
    const decision = vi.fn();
    h.raw.decision = decision;
    const result = h.press('\x1b');
    expect(result).toEqual({ consume: true });
    expect(decision).toHaveBeenCalledWith(null);
  });

  it('restores the queue when interrupting mid-turn', () => {
    const h = makeHarness();
    h.stubKeys({ 'app.interrupt': '\x1b' });
    h.raw.queue = [{ text: 'queued', view: {} }];
    h.raw.running = true;
    h.press('\x1b');
    expect(h.raw.queue).toHaveLength(0);
    expect(h.ctx.editor.setText).toHaveBeenCalledWith('queued');
    expect(h.ctx.cancelTurn).not.toHaveBeenCalled();
  });

  it('cancels the turn when busy with an empty queue', () => {
    const h = makeHarness();
    h.stubKeys({ 'app.interrupt': '\x1b' });
    h.raw.running = true;
    h.press('\x1b');
    expect(h.ctx.cancelTurn).toHaveBeenCalledOnce();
  });

  it('does nothing when idle with nothing pending', () => {
    const h = makeHarness();
    h.stubKeys({ 'app.interrupt': '\x1b' });
    const result = h.press('\x1b');
    expect(result).toEqual({ consume: true });
    expect(h.ctx.cancelTurn).not.toHaveBeenCalled();
    expect(h.ctx.editor.setText).not.toHaveBeenCalled();
  });
});
