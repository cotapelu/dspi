/**
 * Bash mode (`!cmd` / `!!cmd`) — the local shell run, its deadline fuse,
 * card completion, and context folding, split out of ./ui-lifecycle.ts.
 */

import { bashContextBlock, type BashIntent } from './bash-mode.ts';
import type { UIContext } from './ui-types.ts';
import { BashExecutionComponent } from './bash-execution.ts';
import type { ShellRunResult } from '@deepseek-ai/dsh-shell';
import { withTimeout } from '../utils/resilience.js';

/**
 * How long a `!` bash command may run before the shell is killed and the card
 * is reported as failed. A generous ceiling: the point is to stop a runaway
 * command from holding the submit gate forever, not to cap legitimate work.
 */
export const BASH_TIMEOUT_MS = 120_000;

/**
 * Fuse the caller's signal with the bash deadline: an overrun is killed by the
 * deadline, a cancelled turn by the caller's signal, and a plain run keeps its
 * bounded lifetime only.
 */
function bashDeadlineSignal(ctx: UIContext): AbortSignal {
  // One execution, but a bounded one. The deadline is linked into the signal
  // the shell receives, so a command that overruns is killed rather than left
  // running beside the timeout the TUI reports. It is not retried: a bash
  // command is a side effect, and running `!rm -rf build` a second time
  // because the first attempt was slow is worse than reporting the timeout.
  const deadline = AbortSignal.timeout(BASH_TIMEOUT_MS);
  return ctx.options.signal === undefined
    ? deadline
    : AbortSignal.any([ctx.options.signal, deadline]);
}

/** The captured text of both streams, joined when either produced output. */
function bashOutputText(result: ShellRunResult): string {
  const stdout = result.stdout?.text ?? '';
  const stderr = result.stderr?.text ?? '';
  return [stdout, stderr].filter((part) => part !== '').join('\n');
}

/** The truncation fact for the card, with the spill path when there is one. */
function bashTruncation(result: ShellRunResult): { truncated: boolean; path?: string } | undefined {
  const truncated = result.stdout?.truncated === true || result.stderr?.truncated === true;
  if (!truncated) return undefined;
  const spillPath = result.stdout?.spillPath ?? result.stderr?.spillPath;
  return spillPath === undefined ? { truncated: true } : { truncated: true, path: spillPath };
}

/** Fill the card with one captured result: output, exit code, truncation facts. */
function completeBashCard(card: BashExecutionComponent, result: ShellRunResult): void {
  const combined = bashOutputText(result);
  if (combined !== '') card.appendOutput(combined);
  card.setComplete(
    result.exitCode ?? undefined,
    result.aborted,
    bashTruncation(result),
    result.stdout?.spillPath ?? result.stderr?.spillPath
  );
}

/** Fold a finished run into the conversation prefix, unless it was excluded. */
function appendBashContext(ctx: UIContext, intent: BashIntent, result: ShellRunResult): void {
  const block = bashContextBlock(intent, {
    exitCode: result.exitCode,
    stdout: result.stdout?.text ?? '',
    stderr: result.stderr?.text ?? '',
  });
  if (block !== '')
    ctx.bashContext = ctx.bashContext === '' ? block : `${ctx.bashContext}\n\n${block}`;
  if (intent.excludeFromContext) ctx.add('Bash', 'Output excluded from context.');
}

/**
 * Bash mode: `!cmd` runs locally through DSH's shell (the profile's sandbox
 * policy applies) and its output joins the next prompt; `!!cmd` runs without
 * touching the conversation.
 *
 * The card streams nothing until completion — the shell executor returns the
 * captured result in one shot. It takes one unit of the submit gate for its
 * duration, like `runBusy`.
 */
export async function runBash(ctx: UIContext, intent: BashIntent): Promise<void> {
  const card = new BashExecutionComponent(intent.command, ctx.tui, intent.excludeFromContext);
  ctx.transcript.addChild(card);
  ctx.scroll.scrollToEnd();
  ctx.busyDepth += 1;
  ctx.update();
  try {
    // The shell's own deadline kills an overrunning command; the timeout
    // wrapper below is the backstop for an executor that neither settles nor
    // honours the signal. A bash command is a side effect, so there is no
    // retry: a second attempt would duplicate it.
    const result = await withTimeout(
      ctx.runtime.shell(intent.command, { signal: bashDeadlineSignal(ctx) }),
      { timeoutMs: BASH_TIMEOUT_MS }
    );
    completeBashCard(card, result);
    appendBashContext(ctx, intent, result);
  } catch (error) {
    // Report the run as failed rather than as a clean exit: a rejected
    // execution (no shell executor, aborted start) must not look completed.
    card.setComplete(1, false, undefined, undefined);
    ctx.add('Bash', error instanceof Error ? error.message : String(error));
  } finally {
    ctx.busyDepth = Math.max(0, ctx.busyDepth - 1);
    ctx.scroll.scrollToEnd();
    ctx.update();
  }
}
