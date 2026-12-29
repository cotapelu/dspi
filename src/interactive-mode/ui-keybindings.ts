import type { Keybinding } from '@earendil-works/pi-tui';
import { getAppKeybindings } from './keybindings.ts';
import { ctrlCAction } from './interrupt.ts';
import { dequeueToEditor, forceExit } from './ui-lifecycle.ts';
import { extensionWidgets } from './extensions.ts';
import { dispatchExtensionTerminalInput } from './extension-terminal-input.ts';
import { toggleLoopMode, toggleVibeMode } from './ui-panels.ts';
import type { UIContext } from './ui-types.ts';

/**
 * Setup keybinding handler for the TUI.
 * Extracted from runUI() in ui.ts. The big input listener is split into
 * `dispatchIdleKey` (the plain binding table) plus the overlay/extension
 * pre-checks, so each function stays within the size limits.
 */
export function setupKeybindings(ctx: UIContext): void {
  const keybindings = getAppKeybindings();
  keybindings.startWatching();
  ctx.keybindings = keybindings;

  ctx.tui.addInputListener((data: string) => dispatchInput(ctx, data));
}

type Consume = { consume: true } | undefined;

/**
 * Extension widgets get the first look at input while no overlay is open:
 * a widget that claims the key consumes it before the app-level bindings,
 * which lets extensions add shortcuts without touching the key table.
 * Raw terminal-input listeners registered through the extension UI
 * context (`onTerminalInput`) sit ahead of them: they are the extension
 * equivalent of the widget hook and must not swallow the editor's keys
 * once an overlay owns the screen.
 */
function dispatchInput(ctx: UIContext, data: string): Consume {
  if (!ctx.selecting) {
    if (dispatchExtensionTerminalInput(data)) return { consume: true };
    if (extensionWidgets.dispatchShortcut(data)) return { consume: true };
  }

  // While an overlay owns the screen its keys win over the app-level ones
  if (ctx.selecting) {
    const cancel = ctx.keybindings.matches(data, 'app.clear');
    if (data === '\x1b' || cancel) {
      if (ctx.delegateToTopPanel('\x1b')) return { consume: true };
      ctx.dismissPanel(true);
      return { consume: true };
    }
    return undefined;
  }

  return dispatchIdleKey(ctx, data);
}

function dispatchIdleKey(ctx: UIContext, data: string): Consume {
  const kb = ctx.keybindings;
  const binding: [Keybinding, () => void][] = [
    ['app.model.select', () => void ctx.pickModel()],
    ['app.model.cycleForward', () => void ctx.cycleModel(1)],
    ['app.model.cycleBackward', () => void ctx.cycleModel(-1)],
    ['app.message.dequeue', () => ctx.dequeueToEditor()],
    ['app.session.resume', () => ctx.openSessionPicker()],
    ['app.session.new', () => void ctx.startNewConversation(false)],
    ['app.suspend', () => ctx.suspendToBackground()],
    ['app.editor.external', () => void ctx.openExternalEditor()],
    ['app.message.copy', () => void ctx.copyWithSelection()],
    ['app.thinking.toggle', () => void ctx.toggleThinkingBlockVisibility()],
    ['app.loop.toggle', () => toggleLoopMode(ctx)],
    ['app.vibe.toggle', () => toggleVibeMode(ctx)],
    ['app.thinking.cycle', () => void ctx.cycleThinking()],
    // The visual picker for reasoning effort (/effort panel).
    ['app.thinking.select', () => void ctx.openThinkingSelector()],
  ];
  for (const [action, run] of binding) {
    if (kb.matches(data, action)) {
      run();
      return { consume: true };
    }
  }
  return dispatchGuardedKey(ctx, data);
}

/** Bindings that only fire while the editor draft is empty. */
function dispatchGuardedKey(ctx: UIContext, data: string): Consume {
  const kb = ctx.keybindings;
  const emptyEditor = ctx.editor.getText().length === 0;
  if (kb.matches(data, 'app.message.followUp')) {
    const text = ctx.editor.getText();
    if (text.trim()) ctx.enqueue(text);
    return { consume: true };
  }
  if (kb.matches(data, 'app.session.deleteNoninvasive') && emptyEditor) {
    ctx.openSessionActionPicker('archive');
    return { consume: true };
  }
  if (kb.matches(data, 'app.exit') && emptyEditor) {
    void ctx.requestExit();
    return { consume: true };
  }
  if (kb.matches(data, 'app.clear')) {
    handleClearKey(ctx);
    return { consume: true };
  }
  if (ctx.selecting && data === '\x1b') {
    ctx.dismissPanel(true);
    return { consume: true };
  }
  if (kb.matches(data, 'app.interrupt') && !ctx.selecting) {
    handleInterruptKey(ctx);
    return { consume: true };
  }
  return undefined;
}

/** Ctrl+C: restore the queue first, else clear/interrupt/exit per the draft state. */
function handleClearKey(ctx: UIContext): void {
  if (ctx.queue.length > 0) {
    // Restore all queued messages to the editor before exiting,
    // so nothing is lost when the user aborts with pending input.
    dequeueToEditor(ctx);
    return;
  }
  // A second Ctrl+C while a turn is stopping: force-exit the app.
  if (ctx.ctrlCPending) {
    void forceExit(ctx);
    return;
  }
  const action = ctrlCAction({
    draft: ctx.editor.getText().length > 0 || ctx.pendingFiles.length > 0,
    active: ctx.running || ctx.busyDepth > 0,
  });
  if (action === 'clear') {
    ctx.editor.setText('');
    ctx.pendingFiles = [];
    ctx.update();
  } else if (action === 'interrupt') {
    ctx.ctrlCPending = true;
    ctx.cancelTurn();
  } else void ctx.requestExit();
}

function handleInterruptKey(ctx: UIContext): void {
  if (ctx.decision) {
    ctx.decision(null);
  } else if (ctx.queue.length > 0) {
    // Restore all queued messages to the editor before interrupting,
    // so nothing is lost when the user aborts mid-turn.
    dequeueToEditor(ctx);
  } else if (ctx.busyDepth > 0 || ctx.running) {
    ctx.cancelTurn();
  }
}
