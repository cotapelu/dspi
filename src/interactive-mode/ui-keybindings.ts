import { getAppKeybindings } from './keybindings.ts';
import { ctrlCAction } from './interrupt.ts';
import { dequeueToEditor } from './ui-lifecycle.ts';
import { extensionWidgets } from './extensions.ts';
import { dispatchExtensionTerminalInput } from './extension-terminal-input.ts';
import { toggleLoopMode, toggleVibeMode } from './ui-panels.ts';
import type { UIContext } from './ui-types.ts';

/**
 * Setup keybinding handler for the TUI.
 * Extracted from runUI() in ui.ts.
 */
export function setupKeybindings(ctx: UIContext): void {
  const keybindings = getAppKeybindings();
  keybindings.startWatching();
  ctx.keybindings = keybindings;

  ctx.tui.addInputListener((data: string) => {
    const kb = ctx.keybindings;

    // Extension widgets get the first look at input while no overlay is open:
    // a widget that claims the key consumes it before the app-level bindings,
    // which lets extensions add shortcuts without touching the key table.
    // Raw terminal-input listeners registered through the extension UI
    // context (`onTerminalInput`) sit ahead of them: they are the extension
    // equivalent of the widget hook and must not swallow the editor's keys
    // once an overlay owns the screen.
    if (!ctx.selecting) {
      if (dispatchExtensionTerminalInput(data)) return { consume: true };
      if (extensionWidgets.dispatchShortcut(data)) return { consume: true };
    }

    // While an overlay owns the screen its keys win over the app-level ones
    if (ctx.selecting) {
      const cancel = kb.matches(data, 'app.clear');
      if (data === '\x1b' || cancel) {
        if (ctx.delegateToTopPanel('\x1b')) return { consume: true };
        ctx.dismissPanel(true);
        return { consume: true };
      }
      return undefined;
    }

    if (kb.matches(data, 'app.model.select')) {
      void ctx.pickModel();
      return { consume: true };
    }
    if (kb.matches(data, 'app.model.cycleForward')) {
      void ctx.cycleModel(1);
      return { consume: true };
    }
    if (kb.matches(data, 'app.model.cycleBackward')) {
      void ctx.cycleModel(-1);
      return { consume: true };
    }
    if (kb.matches(data, 'app.message.followUp')) {
      const text = ctx.editor.getText();
      if (text.trim()) ctx.enqueue(text);
      return { consume: true };
    }
    if (kb.matches(data, 'app.message.dequeue')) {
      ctx.dequeueToEditor();
      return { consume: true };
    }
    if (kb.matches(data, 'app.session.resume')) {
      ctx.openSessionPicker();
      return { consume: true };
    }
    if (kb.matches(data, 'app.session.new')) {
      void ctx.startNewConversation(false);
      return { consume: true };
    }
    if (kb.matches(data, 'app.suspend')) {
      ctx.suspendToBackground();
      return { consume: true };
    }
    if (kb.matches(data, 'app.session.deleteNoninvasive') && ctx.editor.getText().length === 0) {
      ctx.openSessionActionPicker('archive');
      return { consume: true };
    }
    if (kb.matches(data, 'app.exit') && ctx.editor.getText().length === 0) {
      void ctx.requestExit();
      return { consume: true };
    }
    if (kb.matches(data, 'app.clear')) {
      if (ctx.queue.length > 0) {
        // Restore all queued messages to the editor before exiting,
        // so nothing is lost when the user aborts with pending input.
        dequeueToEditor(ctx);
        return { consume: true };
      }
      const action = ctrlCAction({
        draft: ctx.editor.getText().length > 0 || ctx.pendingFiles.length > 0,
        active: ctx.running || ctx.busyDepth > 0,
      });
      if (action === 'clear') {
        ctx.editor.setText('');
        ctx.pendingFiles = [];
        ctx.update();
      } else if (action === 'interrupt') ctx.cancelTurn();
      else void ctx.requestExit();
      return { consume: true };
    }
    if (ctx.selecting && data === '\x1b') {
      ctx.dismissPanel(true);
      return { consume: true };
    }
    if (kb.matches(data, 'app.interrupt') && !ctx.selecting) {
      if (ctx.decision) {
        ctx.decision(null);
      } else if (ctx.queue.length > 0) {
        // Restore all queued messages to the editor before interrupting,
        // so nothing is lost when the user aborts mid-turn.
        dequeueToEditor(ctx);
      } else if (ctx.busyDepth > 0 || ctx.running) {
        ctx.cancelTurn();
      }
      return { consume: true };
    }
    if (kb.matches(data, 'app.editor.external')) {
      void ctx.openExternalEditor();
      return { consume: true };
    }
    if (kb.matches(data, 'app.message.copy')) {
      void ctx.copyWithSelection();
      return { consume: true };
    }
    if (kb.matches(data, 'app.thinking.toggle')) {
      void ctx.toggleThinkingBlockVisibility();
      return { consume: true };
    }
    if (kb.matches(data, 'app.loop.toggle')) {
      toggleLoopMode(ctx);
      return { consume: true };
    }
    if (kb.matches(data, 'app.vibe.toggle')) {
      toggleVibeMode(ctx);
      return { consume: true };
    }
    if (kb.matches(data, 'app.thinking.cycle')) {
      void ctx.cycleThinking();
      return { consume: true };
    }
    // The visual picker for reasoning effort (/effort panel).
    if (kb.matches(data, 'app.thinking.select')) {
      void ctx.openThinkingSelector();
      return { consume: true };
    }
    return undefined;
  });
}
