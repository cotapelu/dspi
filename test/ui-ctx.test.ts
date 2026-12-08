import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { handleSubmit } from '../src/interactive-mode/ui-streaming.ts';

/**
 * Regression tests for the submit path after the ui.ts extraction.
 *
 * The extracted modules reach back into the orchestrator through `ctx`, and a
 * missing member there is a *runtime* TypeError that no type check catches
 * (ctx is `any`). These tests pin the contract handleSubmit relies on so a
 * future extraction cannot silently drop `ctx.handleSlashCommand` /
 * `ctx.executeTurn` again.
 */

/**
 * A recording ctx. Any method the extracted modules reach for resolves to a
 * spy, so a *missing* member shows up as an assertion failure ("executeTurn
 * not called") instead of an opaque TypeError deep inside the module.
 */
function mockCtx(overrides: Record<string, unknown> = {}) {
  const calls: string[] = [];
  const spy =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push(`${name}(${JSON.stringify(args)})`);
    };
  const base: any = new Proxy(
    {},
    {
      get(target, prop) {
        const p = String(prop);
        if (p in target) return (target as any)[p];
        return spy(p);
      },
      set(target, prop, value) {
        (target as any)[prop] = value;
        return true;
      },
    },
  );
  const ctx: any = Object.assign(base, {
    // state
    submittingQueued: false,
    closing: false,
    decision: undefined,
    busyDepth: 0,
    running: false,
    stopping: false,
    starting: false,
    startupFailed: false,
    checkingAuth: false,
    blockedPrompt: undefined,
    route: { provider: 'deepseek-official', model: 'deepseek-flash' },
    pendingFiles: [],
    lastAssistant: undefined,
    // runtime
    runtime: {
      session: { id: 'session-test' },
      selection: () => ({ provider: 'deepseek-official', model: 'deepseek-flash' }),
      credentialSource: async () => ({ kind: 'store', label: 'saved' }),
      run: async () => ({ finishReason: 'completed', finalResponse: 'ok', events: [] }),
      history: async () => [],
      stats: async () => ({ totals: undefined }),
    },
    // status surfaces the turn path drives
    statusContainer: {
      show: (...a: unknown[]) => calls.push(`statusContainer.show(${JSON.stringify(a)})`),
    },
    programStatus: {
      working: () => calls.push('programStatus.working'),
      idle: () => calls.push('programStatus.idle'),
      done: () => calls.push('programStatus.done'),
    },
    // tui surface
    tui: new Proxy({} as any, {
      get: (t, p) =>
        p in t
          ? (t as any)[p]
          : (...a: unknown[]) => calls.push(`tui.${String(p)}(${JSON.stringify(a)})`),
    }),
    // editor
    editor: {
      getText: () => '',
      setText: () => {},
      addToHistory: () => {},
      onSubmit: undefined,
    },
    // methods the submit path must call
    handleSlashCommand: async (text: string) => {
      calls.push(`handleSlashCommand:${text}`);
      return { handled: false, shouldReturn: false };
    },
    executeTurn: async (text: string) => {
      calls.push(`executeTurn:${text}`);
    },
    add: (...args: unknown[]) => calls.push(`add:${JSON.stringify(args)}`),
    update: () => calls.push('update'),
    announceCredentialSource: () => calls.push('announceCredentialSource'),
    runBusy: async (action: () => Promise<unknown>) => {
      calls.push('runBusy');
      await action();
    },
    openInitialSession: async () => calls.push('openInitialSession'),
    runAfterFirstPaint: async () => calls.push('runAfterFirstPaint'),
    ...overrides,
  });
  return { ctx, calls };
}

test('submit routes a slash command to the command module', async () => {
  const { ctx, calls } = mockCtx({
    handleSlashCommand: async (text: string) => {
      calls.push(`handleSlashCommand:${text}`);
      return { handled: true, shouldReturn: true };
    },
  });
  await handleSubmit(ctx, '/status');
  assert.deepEqual(calls, ['handleSlashCommand:/status']);
});

test('submit routes a plain prompt to the streaming turn', async () => {
  const { ctx, calls } = mockCtx();
  await handleSubmit(ctx, 'hello');
  // The turn is started by the module's own executeTurn, so the observable
  // facts are the credential probe, the user echo, and the working status.
  assert.ok(calls.includes('handleSlashCommand:hello'), 'command module not consulted');
  assert.ok(calls.includes('announceCredentialSource'), 'credential probe skipped');
  assert.ok(
    calls.some((c) => c === 'add:["You","hello"]'),
    'user echo missing',
  );
  assert.ok(
    calls.some((c) => c.startsWith('statusContainer.show')),
    `turn never entered the working state: ${calls.join(', ')}`,
  );
});

test('submit ignores input while closing', async () => {
  const { ctx, calls } = mockCtx({ closing: true });
  await handleSubmit(ctx, 'hello');
  assert.deepEqual(calls, []);
});

test('submit hands the text to an open question', async () => {
  const { ctx, calls } = mockCtx({
    decision: (value: string) => calls.push(`decision:${value}`),
  });
  await handleSubmit(ctx, 'my answer');
  assert.deepEqual(calls, ['decision:my answer']);
});

test('submit ignores empty input', async () => {
  const { ctx, calls } = mockCtx();
  await handleSubmit(ctx, '   ');
  assert.deepEqual(calls, []);
});

test('submit blocks a prompt when the provider has no credentials', async () => {
  const { ctx, calls } = mockCtx({
    runtime: {
      session: { id: 'session-test' },
      selection: () => ({ provider: 'ofm-kilo', model: 'kilo-auto/free' }),
      credentialSource: async () => ({ kind: 'none', label: 'Not logged in' }),
    },
  });
  await handleSubmit(ctx, 'hello');
  assert.ok(!calls.includes('executeTurn:hello'), 'turn started without credentials');
  assert.ok(
    calls.some((c) => c.includes('Not logged in to ofm-kilo')),
    `missing login notice: ${calls.join(', ')}`,
  );
});

test('submit defers a plain prompt typed during a run to the queue', async () => {
  // Regression: a plain prompt used to start a second `runtime.run` while the
  // owner streamed — its listener stole the owner's deltas into a second
  // assistant bubble and replaced the running request's abort controller.
  const { ctx, calls } = mockCtx({ running: true });
  await handleSubmit(ctx, 'keep going');
  assert.ok(
    calls.some((c) => c === 'enqueue(["keep going"])'),
    `not queued: ${calls.join(', ')}`,
  );
  assert.ok(!calls.includes('executeTurn:keep going'), 'a second turn started mid-stream');
});

test('submit applies a read-only command during a run immediately', async () => {
  const { ctx, calls } = mockCtx({
    running: true,
    handleSlashCommand: async (text: string) => {
      calls.push(`handleSlashCommand:${text}`);
      return { handled: true, shouldReturn: true };
    },
  });
  await handleSubmit(ctx, '/status');
  assert.deepEqual(
    calls.filter((c) => c.startsWith('handleSlashCommand')),
    ['handleSlashCommand:/status'],
  );
  assert.ok(!calls.some((c) => c.startsWith('enqueue')), 'read-only command was needlessly queued');
});

test('submit queues a mutating slash command during a run', async () => {
  // /cd, /file, /plan and friends change the live agent; they land on
  // an idle agent at a clean turn boundary instead.
  // /model and /effort are now allowlisted (they open an overlay and the
  // switch applies at the next LLM request via the light-path switchModel).
  const { ctx, calls } = mockCtx({ running: true });
  await handleSubmit(ctx, '/cd');
  assert.ok(
    calls.some((c) => c === 'enqueue(["/cd"])'),
    `not queued: ${calls.join(', ')}`,
  );
  assert.ok(
    !calls.some((c) => c.startsWith('handleSlashCommand')),
    'the command was applied mid-turn',
  );
});

test('a failed boot retries on the next prompt', async () => {
  const { ctx, calls } = mockCtx({
    startupFailed: true,
    runtime: { session: undefined, selection: () => undefined },
    // A successful retry clears the failure, exactly like the real hook.
    runAfterFirstPaint: async () => {
      calls.push('runAfterFirstPaint');
      ctx.startupFailed = false;
    },
  });
  await handleSubmit(ctx, '/fork');
  assert.ok(calls.includes('runAfterFirstPaint'), 'boot retry not attempted');
  assert.ok(calls.includes('openInitialSession'), 'initial session not reopened');
  // The allowlisted commands bypass the retry entirely.
  const bypass = mockCtx({
    startupFailed: true,
    runtime: { session: undefined, selection: () => undefined },
  });
  await handleSubmit(bypass.ctx, '/model');
  assert.ok(
    !bypass.calls.includes('runAfterFirstPaint'),
    'allowlisted command should bypass the retry',
  );
});
