import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { TuiMainScreen } from '@earendil-works/pi-tui';
import { ProcessTerminal } from '@earendil-works/pi-tui';
import { runBash, BASH_TIMEOUT_MS } from '../src/interactive-mode/ui-lifecycle.ts';
import type { UIContext } from '../src/interactive-mode/ui-types.ts';

/**
 * Regression tests for how `!` bash mode executes one command.
 *
 * `withRetry` was wrapped around `runtime.shell` here, which meant a command
 * that timed out — or whose shell was briefly unavailable — ran a second time.
 * A bash command is a side effect, so a retry is not a resilience feature, it
 * is a duplicate execution. There is also no point in a `withTimeout` wrapper
 * that rejects while the process keeps running: the deadline is now linked into
 * the signal the shell receives, so overrunning a command kills it.
 */

const ui = new TuiMainScreen(new ProcessTerminal());

/** The slice of `UIContext` `runBash` actually touches. */
function fakeCtx(shell: (command: string, options: { signal?: AbortSignal }) => Promise<unknown>) {
  const added: string[] = [];
  const ctx = {
    tui: ui,
    transcript: { addChild: () => {}, children: [] },
    scroll: { scrollToEnd: () => {} },
    busyDepth: 0,
    bashContext: '',
    options: {},
    update: () => {},
    add: (kind: string, message: string) => {
      added.push(`${kind}: ${message}`);
    },
    runtime: { shell },
  };
  return { ctx: ctx as unknown as UIContext, added };
}

const intent = { command: 'echo hi', excludeFromContext: false, prefix: '!' };

test('a bash command runs exactly once, even when it fails', async () => {
  let calls = 0;
  const { ctx } = fakeCtx(async () => {
    calls += 1;
    throw new Error('Shell executor is unavailable; is the tool set loaded?');
  });
  await runBash(ctx, intent);
  // A failure is reported, not retried: the second call would re-run whatever
  // the command did the first time.
  assert.equal(calls, 1);
});

test('a successful command also runs exactly once', async () => {
  let calls = 0;
  const { ctx } = fakeCtx(async () => {
    calls += 1;
    return { stdout: { text: 'hi\n' }, stderr: { text: '' }, exitCode: 0, aborted: false };
  });
  await runBash(ctx, intent);
  assert.equal(calls, 1);
});

test('the shell receives a live abort signal, so the deadline can cancel it', async () => {
  let seen: AbortSignal | undefined;
  const { ctx } = fakeCtx(async (_command: string, options: { signal?: AbortSignal }) => {
    seen = options.signal;
    return { stdout: { text: '' }, stderr: { text: '' }, exitCode: 0, aborted: false };
  });
  await runBash(ctx, intent);
  assert.ok(seen instanceof AbortSignal, 'the shell was handed no signal to honour');
  assert.equal(seen.aborted, false);
});

test("the caller's own signal still cancels the command", async () => {
  const caller = new AbortController();
  let seen: AbortSignal | undefined;
  const { ctx } = fakeCtx(async (_command: string, options: { signal?: AbortSignal }) => {
    seen = options.signal;
    return { stdout: { text: '' }, stderr: { text: '' }, exitCode: 0, aborted: false };
  });
  ctx.options.signal = caller.signal;
  caller.abort();
  await runBash(ctx, intent);
  assert.equal(seen?.aborted, true);
});

test('the timeout is a generous ceiling, not a cap on legitimate work', () => {
  // The number is documented by the constant so a build never drifts between
  // the value the card reports and the value the shell is actually given.
  assert.equal(BASH_TIMEOUT_MS, 120_000);
});

test('a failing command is reported as failed, not as a clean exit', async () => {
  const { ctx, added } = fakeCtx(async () => {
    throw new Error('no shell for you');
  });
  await runBash(ctx, intent);
  assert.ok(added.some((line) => line.includes('no shell for you')));
});
