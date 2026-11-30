import { getAppKeybindings } from "./keybindings.ts";
import { ctrlCAction } from "./interrupt.ts";

/**
 * Setup keybinding handler for the TUI.
 * Extracted from runUI() in ui.ts.
 */
export function setupKeybindings(ctx: any): void {
  const keybindings = getAppKeybindings();
  keybindings.startWatching();
  ctx.keybindings = keybindings;

  ctx.tui.addInputListener((data: string) => {
    const kb = ctx.keybindings;

    // While an overlay owns the screen its keys win over the app-level ones
    if (ctx.selecting) {
      const cancel = kb.matches(data, "app.clear");
      if (data === "\x1b" || cancel) {
        if (ctx.delegateToTopPanel("\x1b")) return { consume: true };
        ctx.dismissPanel(true);
        return { consume: true };
      }
      return undefined;
    }

    if (kb.matches(data, "app.model.select")) {
      void ctx.pickModel();
      return { consume: true };
    }
    if (kb.matches(data, "app.model.cycleForward")) {
      void ctx.cycleModel(1);
      return { consume: true };
    }
    if (kb.matches(data, "app.model.cycleBackward")) {
      void ctx.cycleModel(-1);
      return { consume: true };
    }
    if (kb.matches(data, "app.message.followUp")) {
      const text = ctx.editor.getText();
      if (text.trim()) ctx.enqueue(text);
      return { consume: true };
    }
    if (kb.matches(data, "app.message.dequeue")) {
      ctx.dequeueToEditor();
      return { consume: true };
    }
    if (kb.matches(data, "app.session.resume")) {
      const { openSessionPicker } = require("./ui-panels.ts");
      openSessionPicker(ctx);
      return { consume: true };
    }
    if (kb.matches(data, "app.session.new")) {
      void ctx.startNewConversation(false);
      return { consume: true };
    }
    if (kb.matches(data, "app.suspend")) {
      ctx.suspendToBackground();
      return { consume: true };
    }
    if (kb.matches(data, "app.session.deleteNoninvasive") && ctx.editor.getText().length === 0) {
      const { openSessionActionPicker } = require("./ui-panels.ts");
      openSessionActionPicker(ctx, "archive");
      return { consume: true };
    }
    if (kb.matches(data, "app.exit") && ctx.editor.getText().length === 0) {
      void ctx.requestExit();
      return { consume: true };
    }
    if (kb.matches(data, "app.clear")) {
      const action = ctrlCAction({
        draft: ctx.editor.getText().length > 0 || ctx.pendingFiles.length > 0,
        active: ctx.running || ctx.busy,
      });
      if (action === "clear") {
        ctx.editor.setText("");
        ctx.pendingFiles = [];
        ctx.update();
      } else if (action === "interrupt") ctx.cancelTurn();
      else void ctx.requestExit();
      return { consume: true };
    }
    if (ctx.selecting && data === "\x1b") {
      ctx.dismissPanel(true);
      return { consume: true };
    }
    if (kb.matches(data, "app.interrupt") && !ctx.selecting) {
      if (ctx.decision) ctx.decision(null);
      else if (ctx.busy || ctx.running) ctx.cancelTurn();
      return { consume: true };
    }
    if (kb.matches(data, "app.editor.external")) {
      void ctx.openExternalEditor();
      return { consume: true };
    }
    if (kb.matches(data, "app.message.copy")) {
      void ctx.copyLastMessage();
      return { consume: true };
    }
    if (kb.matches(data, "app.thinking.toggle")) {
      ctx.toggleThinkingBlockVisibility();
      return { consume: true };
    }
    if (kb.matches(data, "app.thinking.cycle")) {
      void ctx.cycleThinking();
      return { consume: true };
    }
    return undefined;
  });
}
