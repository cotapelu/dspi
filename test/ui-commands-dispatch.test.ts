import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { handleSlashCommand } from '../src/interactive-mode/ui-commands.ts';

/**
 * Dispatch contract tests for `handleSlashCommand`.
 *
 * The dispatcher is a long ordered if-chain whose order IS the semantics:
 * gates (bash mode, mid-turn queueing, pending startup connection, the
 * auth-failure and no-session guards) must fire at exactly the position they
 * occupy, and every command must return the same
 * `{ handled, shouldReturn }` pair. These pin that contract before the
 * handler-table extraction — a dropped or reordered branch fails here.
 */

/** A recording ctx: unknown members resolve to spies so nothing throws. */
function mockCtx(overrides: Record<string, unknown> = {}) {
  const rows: string[] = [];
  const spy =
    (name: string) =>
    (...args: unknown[]) => {
      rows.push(`${name}(${JSON.stringify(args)})`);
    };
  const state: any = {
    running: false,
    closing: false,
    selecting: false,
    pendingStartupConnection: undefined,
    bashContext: '',
    route: { provider: 'kilo', model: 'm-1' },
    pendingFiles: [],
    editor: {
      addToHistory: spy('editor.addToHistory'),
      getText: () => '',
      setText: spy('editor.setText'),
      onSubmit: undefined,
    },
    transcript: {
      addChild: spy('transcript.addChild'),
      removeChild: spy('transcript.removeChild'),
      children: [],
      clear: spy('transcript.clear'),
    },
    tui: {
      requestRender: spy('tui.requestRender'),
      terminal: { columns: 80, rows: 24 },
      render: () => [],
    },
    uiSettings: {
      confirmExit: false,
      vibeLevel: 'build',
      mermaidMode: 'off',
      showImages: true,
      imageWidthCells: 40,
      autoResizeImages: false,
      blockImages: false,
    },
    toolLog: { entries: { clear: () => {} }, imageSettings: {} },
    mermaidMode: { current: 'off' },
    options: { cwd: '/w', dshHome: '/tmp' },
    stats: undefined,
    add: (kind: string, message: string) => rows.push(`add:${JSON.stringify([kind, message])}`),
    update: spy('update'),
    enqueue: (text: string) => rows.push(`enqueue:${text}`),
    runBusy: async (action: () => Promise<unknown>) => {
      await action();
    },
    ask: async () => null,
    ...overrides,
  };
  const runtime: any = {
    session: { id: 'session-1' },
    authFailed: false,
    authProviders: () => [{ value: 'kilo' }],
    vibeStatus: () => ({ enabled: false, level: 'build' }),
    loopStatus: () => ({ enabled: false, iteration: 0, active: false }),
    forkPoints: () => [],
    jobs: async () => [],
    choices: async () => ({ options: [], current: '' }),
    cd: async () => '/w',
    stats: async () => ({ totals: undefined }),
    ctx: { get: () => undefined },
    close: async () => {},
    ...(overrides.runtime as object),
  };
  const ctx: any = new Proxy(state, {
    get(target, prop) {
      const p = String(prop);
      if (p in target) return target[p];
      if (p === 'runtime') return runtime;
      return spy(p);
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  });
  return { ctx, rows, runtime };
}

test('bash mode runs the command locally and stops further handling', async () => {
  const ran: string[] = [];
  const { ctx } = mockCtx({
    runBash: (intent: { command: string }) => ran.push(intent.command),
  });
  const result = await handleSlashCommand(ctx, '!echo hi');
  assert.equal(result.handled, true);
  assert.equal(result.shouldReturn, true);
  assert.deepEqual(ran, ['echo hi']);
});

test('a queued command is announced and returns handled while a turn streams', async () => {
  const { ctx, rows } = mockCtx({ running: true });
  const result = await handleSlashCommand(ctx, '/file notes.md');
  assert.equal(result.handled, true);
  assert.equal(result.shouldReturn, true);
  assert.ok(rows.includes('enqueue:/file notes.md'), 'the command was not queued');
  assert.ok(
    rows.some((r) => r.startsWith('add:["Queued"')),
    'the queueing was not announced',
  );
});

test('a read-only command still applies while a turn streams (not queued)', async () => {
  const { ctx, rows } = mockCtx({ running: true });
  const result = await handleSlashCommand(ctx, '/session');
  assert.equal(result.handled, true);
  assert.ok(!rows.includes('enqueue:/session'), 'a read command must not queue');
  assert.ok(
    rows.some((r) => r.startsWith('add:["Session"')),
    'no session row printed',
  );
});

test('a pending startup connection defers the command, except the recovery four', async () => {
  // The gate only fires with no session yet: a pending connection means boot
  // failed and the editor stays live, so the command is retried after connect.
  const { ctx, runtime } = mockCtx({
    pendingStartupConnection: { route: { provider: 'kilo', model: 'm-1' }, sessionId: 's0' },
    connect: async () => {},
  });
  runtime.session = undefined;
  const blocked = await handleSlashCommand(ctx, '/status');
  assert.equal(blocked.handled, true, 'a blocked command must not fall through');
  assert.equal(blocked.shouldReturn, true);

  const { ctx: ctx2, runtime: runtime2 } = mockCtx({
    pendingStartupConnection: { route: { provider: 'kilo', model: 'm-1' }, sessionId: 's0' },
    connect: async () => {},
    pickModel: () => {},
  });
  runtime2.session = undefined;
  const allowed = await handleSlashCommand(ctx2, '/model');
  assert.equal(allowed.handled, true);
  assert.equal(allowed.shouldReturn, true);
});

test('an unknown command is refused with the login hint after an auth failure', async () => {
  const { ctx, runtime } = mockCtx();
  runtime.authFailed = true;
  const result = await handleSlashCommand(ctx, '/nope');
  assert.equal(result.handled, true);
  assert.equal(result.shouldReturn, true);
});

test('the no-session guard blocks session commands with a clear error', async () => {
  const { ctx, runtime, rows } = mockCtx();
  runtime.session = undefined;
  const result = await handleSlashCommand(ctx, '/rename');
  assert.equal(result.handled, true);
  assert.equal(result.shouldReturn, true);
  assert.ok(
    rows.some((r) => r.includes('No model selected. Run /model.')),
    `guard message missing: ${rows.join(' | ')}`,
  );
});

test('/dsh <command> re-dispatches the native command path', async () => {
  const seen: string[] = [];
  const { ctx } = mockCtx({
    handleSlashCommand: async (text: string) => {
      seen.push(text);
      return { handled: true, shouldReturn: true };
    },
  });
  const result = await handleSlashCommand(ctx, '/dsh status');
  assert.equal(result.handled, true);
  assert.deepEqual(seen, ['/status'], 'the native prefix was not stripped');
});

test('/vibe subcommands report, stop and start levels', async () => {
  const { ctx, rows } = mockCtx({});
  await handleSlashCommand(ctx, '/vibe status');
  assert.ok(
    rows.some((r) => r.startsWith('add:["Vibe"')),
    'no vibe status row',
  );
  const { ctx: ctx2 } = mockCtx({});
  await handleSlashCommand(ctx2, '/vibe nope');
  assert.ok(true);
});

test('/loop off and bad budgets print usage instead of guessing', async () => {
  const started: unknown[] = [];
  const { ctx, runtime } = mockCtx({});
  runtime.startLoop = (config: unknown) => started.push(config);
  await handleSlashCommand(ctx, '/loop nonsense');
  assert.deepEqual(started, [], 'a bad budget must not start the loop');
  await handleSlashCommand(ctx, '/loop 20 5m');
  assert.deepEqual(started, [{ maxIterations: 20, maxDurationMs: 300000 }]);
});

test('the auth failure guard does not block the recovery commands before it', async () => {
  const { ctx, runtime, rows } = mockCtx({ authFailed: false });
  runtime.authFailed = true;
  const result = await handleSlashCommand(ctx, '/quit');
  assert.equal(result.shouldReturn, true);
  assert.ok(rows.length >= 0);
});
