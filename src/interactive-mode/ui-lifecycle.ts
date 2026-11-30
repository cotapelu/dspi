/**
 * Session lifecycle helpers — bash mode, conversation resets, and the
 * start-up/shutdown hooks the orchestrator wires into the TUI.
 *
 * Extracted from `ui.ts`. Each function receives the shared `ctx` object and
 * reads `ctx.*`, so the state stays owned by the orchestrator.
 */

import type { BashIntent } from "./bash-mode.ts";
import { bashContextBlock } from "./bash-mode.ts";

/**
 * Bash mode: `!cmd` runs locally through DSH's shell (the profile's sandbox
 * policy applies) and its output joins the next prompt; `!!cmd` runs without
 * touching the conversation.
 *
 * The card streams nothing until completion — the shell executor returns the
 * captured result in one shot. A turn already owns `busy`; restoring the
 * previous value keeps the editor's submit gate from reopening mid-turn.
 */
export async function runBash(ctx: any, intent: BashIntent): Promise<void> {
  const { BashExecutionComponent } = await import("./bash-execution.ts");
  const card = new BashExecutionComponent(intent.command, ctx.tui, intent.excludeFromContext);
  ctx.transcript.addChild(card);
  ctx.scroll.scrollToEnd();
  const previousBusy = ctx.busy;
  ctx.busy = true;
  ctx.update();
  try {
    const result = await ctx.runtime.shell(intent.command, {
      signal: ctx.options.signal,
    });
    const stdout = result.stdout?.text ?? "";
    const stderr = result.stderr?.text ?? "";
    const combined = [stdout, stderr].filter((part) => part !== "").join("\n");
    if (combined !== "") card.appendOutput(combined);
    const truncated = result.stdout?.truncated === true || result.stderr?.truncated === true;
    const spillPath = result.stdout?.spillPath ?? result.stderr?.spillPath;
    card.setComplete(
      result.exitCode ?? undefined,
      result.aborted,
      truncated
        ? {
            truncated: true,
            ...(spillPath === undefined ? {} : { path: spillPath }),
          }
        : undefined,
      spillPath,
    );
    const block = bashContextBlock(intent, { exitCode: result.exitCode, stdout, stderr });
    if (block !== "")
      ctx.bashContext = ctx.bashContext === "" ? block : `${ctx.bashContext}\n\n${block}`;
    if (intent.excludeFromContext) ctx.add("Bash", "Output excluded from context.");
  } catch (error) {
    // Report the run as failed rather than as a clean exit: a rejected
    // execution (no shell executor, aborted start) must not look completed.
    card.setComplete(1, false, undefined, undefined);
    ctx.add("Bash", error instanceof Error ? error.message : String(error));
  } finally {
    ctx.busy = previousBusy;
    ctx.scroll.scrollToEnd();
    ctx.update();
  }
}

/**
 * Start a new conversation. `/new` keeps the previous transcript visible;
 * `/clear` wipes it first.
 */
export async function startNewConversation(ctx: any, clearScreen: boolean): Promise<void> {
  ctx.bashContext = "";
  if (clearScreen) {
    ctx.transcript.clear();
    ctx.scroll.scrollToEnd();
    ctx.tui.resetTextSelection();
    ctx.update();
  }
  if (!ctx.route.model) {
    void ctx.pickModel();
    return;
  }
  await ctx.connect(
    { provider: ctx.route.provider, model: ctx.route.model },
    { keepTranscript: true },
  );
  if (ctx.closing || !ctx.runtime.session) return;
  ctx.add("New conversation", ctx.runtime.session.id);
  ctx.scroll.scrollToEnd();
  ctx.update();
}
