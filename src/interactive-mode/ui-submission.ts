/**
 * The submit gate — startup-failure retry, busy guard, mid-turn queue,
 * credential check, and editor echo — split out of ./ui-streaming.ts.
 */

import type { UIContext } from './ui-types.ts';
import { isSlashCommand, shouldQueueDuringTurn } from './ui-helpers.ts';

export function submitGateBlocks(ctx: UIContext, text: string, fromQueue: boolean): boolean {
  if (
    ctx.startupFailed &&
    !/^\/(?:quit|model|login|logout|settings|status|session|bug)$/.test(text.trim())
  ) {
    // A failed boot keeps the editor live so the user can retry: the deferred
    // plugin activation is re-run and, once it succeeds, the prompt is sent.
    retryFailedBoot(ctx, text);
    return true;
  }
  // A transient operation holds the submit gate — a queued command is
  // applying, or the boot is still starting. The editor no longer locks
  // itself on this (that made Enter silently dead mid-stream), so report why
  // nothing was sent instead of dropping the submit without a trace.
  if (!fromQueue && (ctx.busyDepth > 0 || ctx.starting)) {
    ctx.add(
      'Busy',
      'Another operation is still applying — nothing was sent. Try again in a moment.'
    );
    return true;
  }
  // Mid-turn, the running turn owns the session, the agent, the route, the
  // working directory and the staged attachments. Everything submitted now —
  // plain prompt, bash mode, slash command, native dsh command — is deferred
  // to the queue so it lands on an idle agent at a clean turn boundary. Only
  // the read-only/overlay group of `shouldQueueDuringTurn`'s counterpart
  // (`canRunDuringTurn`) applies immediately.
  //
  // This replaces the old paths that let a plain prompt start a second,
  // event-stealing `runtime.run` and let mutating commands (`/cd`, `/file`,
  // `/model`, `/plan`, …) change the live agent underneath the stream.
  if (!fromQueue && ctx.running && shouldQueueDuringTurn(text)) {
    ctx.enqueue(text);
    if (isSlashCommand(text)) ctx.add('Queued', `${text.trim()} — will run after this response`);
    return true;
  }
  return false;
}

/** A failed boot: retry the deferred plugins, then resubmit or report. */
function retryFailedBoot(ctx: UIContext, text: string): void {
  // Retry the deferred plugin boot, then settle the prompt. The resubmit
  // used to run synchronously after `void runBusy(...)`: `busy` was already
  // true and `startupFailed` had not been re-evaluated yet, so the prompt
  // was dropped on EVERY failed boot — including the first retry. Wait for
  // the retry to settle instead: on success resubmit the draft, on a second
  // failure say so and leave the draft in the editor rather than eat it.
  void ctx
    .runBusy(async () => {
      await ctx.runAfterFirstPaint();
      if (!ctx.startupFailed && ctx.runtime.session === undefined) await ctx.openInitialSession();
    })
    .then(() => {
      if (ctx.closing) return;
      if (ctx.startupFailed) {
        ctx.add(
          'Error',
          'Startup is still failing — your prompt was not sent. Press Enter to retry, or /quit to exit.'
        );
        ctx.update();
        return;
      }
      ctx.editor.onSubmit?.(text);
    });
}

/** The credential gate for a plain prompt: false means the turn cannot start. */
export async function credentialGate(
  ctx: UIContext,
  text: string,
  fromQueue: boolean,
  draft: string | undefined
): Promise<boolean> {
  if (ctx.checkingAuth) return false;
  const provider = ctx.runtime.selection()?.provider ?? ctx.route.provider;
  ctx.checkingAuth = true;
  let source: import('../runtime/contract.ts').CredentialSource = {
    kind: 'unknown',
    label: 'Provider-managed credentials',
  };
  try {
    source = await ctx.runtime.credentialSource(provider);
  } catch (error) {
    if (!ctx.closing) ctx.add('Error', error instanceof Error ? error.message : String(error));
  } finally {
    ctx.checkingAuth = false;
  }
  if (ctx.closing) return false;
  if (source.kind === 'none') {
    if (!fromQueue && ctx.editor.getText() === draft) {
      ctx.editor.addToHistory(text);
      ctx.editor.setText('');
      ctx.blockedPrompt = text;
    } else if (!fromQueue) ctx.blockedPrompt = undefined;
    ctx.add('Error', `Not logged in to ${provider}. Run /login ${provider}.`);
    ctx.update();
    return false;
  }
  ctx.announceCredentialSource(provider, source);
  ctx.blockedPrompt = undefined;
  return true;
}

/** Echo the prompt and consume the editor, unless the submit is silent. */
export function recordSubmission(
  ctx: UIContext,
  text: string,
  options: { silent?: boolean },
  fromQueue: boolean,
  draft: string | undefined
): void {
  if (!fromQueue) {
    ctx.editor.addToHistory(text);
    if (ctx.editor.getText() === draft) ctx.editor.setText('');
  }
  if (!options.silent) ctx.add('You', text);
}
