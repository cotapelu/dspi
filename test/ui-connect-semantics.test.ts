import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { connect, switchModel } from '../src/interactive-mode/ui-connect.ts';

/**
 * Regression tests for the session connection path.
 *
 * `connect` owns the failure semantics of the whole app: what happens when
 * `runtime.open` rejects decides whether the user sees the error, whether the
 * runtime is closed cleanly, and whether a startup auth failure defers the
 * retry. These pin those contracts before the Q-1 extraction, and after it.
 */

/** A ctx with exactly the members the connect path touches, all recording. */
function connectCtx(overrides: Record<string, unknown> = {}) {
  const rows: string[] = [];
  const runtimeOverrides = (overrides.runtime ?? {}) as Record<string, unknown>;
  const { runtime: _runtimeSlot, ...ctxOverrides } = overrides;
  const runtime = {
    session: { id: 'session-1' },
    open: async () => 'session-1',
    close: async () => rows.push('runtime.close'),
    authProviders: () => [{ value: 'kilo' }],
    commands: async () => [],
    cd: async () => '/cwd',
    history: async () => [],
    ...runtimeOverrides,
  };
  const ctx: any = {
    runtime,
    closing: false,
    busyDepth: 0,
    bashContext: '[! echo hi — exit 0]\nhi',
    pendingStartupConnection: undefined,
    route: { provider: 'kilo', model: 'm-1' },
    resume: undefined,
    resumeDirectory: undefined,
    initial: { resume: undefined },
    options: { cwd: '/old-cwd' },
    callbacks: {},
    transcript: { clear: () => rows.push('transcript.clear'), addChild: () => {} },
    toolLog: { entries: { clear: () => rows.push('toolLog.clear') } },
    clearQueue: () => rows.push('clearQueue'),
    persistSelection: async () => rows.push('persistSelection'),
    footerDataProvider: {
      setAvailableProviderCount: () => {},
      setCwd: () => {},
      setTodos: () => rows.push('setTodos'),
      setSubagents: () => rows.push('setSubagents'),
    },
    ensureFooter: () => ({
      setSession: () => {},
      invalidate: () => rows.push('footer.invalidate'),
    }),
    footerSession: () => ({}),
    setAutocomplete: () => rows.push('setAutocomplete'),
    refreshStats: async () => rows.push('refreshStats'),
    probeCredentialSource: () => rows.push('probeCredentialSource'),
    add: (...args: unknown[]) => rows.push(`add:${JSON.stringify(args)}`),
    update: () => rows.push('update'),
    ...ctxOverrides,
  };
  return { ctx, rows, runtime };
}

const route = { provider: 'kilo', model: 'm-1' };

test('a failed open closes the runtime and reports the error — not swallowed', async () => {
  const { ctx, rows } = connectCtx({
    runtime: {
      open: async () => {
        throw new Error('open refused');
      },
    },
  });
  await connect(ctx, route);
  assert.ok(rows.includes('runtime.close'), 'a failed open left the runtime open');
  assert.ok(
    rows.some((r) => r.startsWith('add:["Error","open refused')),
    `the error was not surfaced: ${rows.join(' | ')}`,
  );
  assert.equal(ctx.busyDepth, 0, 'the submit gate leaked on failure');
});

test('a startup auth failure defers the retry through pendingStartupConnection', async () => {
  const { ctx } = connectCtx({
    runtime: {
      open: async () => {
        throw Object.assign(new Error('no credential'), { code: 'MISSING_CREDENTIAL' });
      },
    },
  });
  await connect(ctx, route, { sessionId: 'session-old', startup: true });
  assert.deepEqual(ctx.pendingStartupConnection, { route, sessionId: 'session-old' });
});

test('a mid-session auth failure reports the login hint, not a deferred retry', async () => {
  const { ctx, rows } = connectCtx({
    runtime: {
      open: async () => {
        throw Object.assign(new Error('no api key'), { status: 401 });
      },
    },
  });
  await connect(ctx, route);
  assert.equal(ctx.pendingStartupConnection, undefined, 'a non-startup failure must not defer');
  assert.ok(
    rows.some((r) => r.includes('Run /login kilo, then resend.')),
    `the login hint is missing: ${rows.join(' | ')}`,
  );
});

test('a pending !cmd context belongs to the old session — connect clears it', async () => {
  const { ctx } = connectCtx();
  assert.notEqual(ctx.bashContext, '', 'precondition: a pending bash context exists');
  await connect(ctx, route);
  assert.equal(ctx.bashContext, '', 'the previous session bash block leaked into the new one');
});

test('switchModel to the SAME session takes the light path — transcript kept', async () => {
  const { ctx, rows } = connectCtx();
  await switchModel(ctx, { provider: 'openai-codex', model: 'm-2' });
  assert.ok(!rows.includes('transcript.clear'), 'the light path wiped the transcript');
  assert.deepEqual(ctx.route, { provider: 'openai-codex', model: 'm-2' });
});

test('switchModel to a DIFFERENT session falls back to the full connect', async () => {
  const { ctx, rows } = connectCtx();
  await switchModel(ctx, route, { sessionId: 'session-other' });
  assert.ok(rows.includes('transcript.clear'), 'the full connect path was not taken');
});
