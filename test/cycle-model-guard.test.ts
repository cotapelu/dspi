import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { cycleModel } from '../src/interactive-mode/ui-lifecycle.ts';

/**
 * Regression tests for the cycleModel guard. The function's doc says mid-turn
 * switches are refused (they race the live request), but the guard used to
 * test only `busy` — a streaming turn owns `running`, not the gate — so
 * Ctrl+P during a response switched the route anyway.
 */
function ctxFor(overrides: Record<string, unknown> = {}) {
  const rows: string[] = [];
  let switched = 0;
  const ctx: any = {
    busyDepth: 0,
    running: false,
    route: { provider: 'kilo', model: 'test-model' },
    add: (label: string, text: string) => rows.push(`${label}:${text}`),
    options: { dshHome: tmpdir() },
    runtime: {
      session: { id: 'session-test' },
      selection: () => ({ provider: 'kilo', model: 'test-model' }),
      authProviders: () => [{ value: 'kilo' }],
    },
    switchModel: async () => {
      switched += 1;
    },
    ...overrides,
  };
  return { ctx, rows, switched: () => switched };
}

test('cycleModel refuses while an operation holds the submit gate (busyDepth)', async () => {
  const { ctx, rows, switched } = ctxFor({ busyDepth: 1 });
  await cycleModel(ctx, 1);
  assert.equal(rows.length, 1);
  assert.match(rows[0], /^Model:Wait for the current operation/);
  assert.equal(switched(), 0);
});

test('cycleModel refuses MID-TURN: a streaming turn owns running, not the gate', async () => {
  // The regression: with the old gate-only guard this call fell through and
  // switched the provider while the response was still streaming.
  const { ctx, rows, switched } = ctxFor({ running: true });
  await cycleModel(ctx, 1);
  assert.equal(rows.length, 1, `guard did not fire, rows: ${rows.join(' | ')}`);
  assert.match(rows[0], /^Model:Wait for the current operation/);
  assert.equal(switched(), 0, 'the route was switched mid-turn');
});

test('cycleModel proceeds when idle and announces the new route', async () => {
  const { ctx, rows, switched } = ctxFor();
  await cycleModel(ctx, 1);
  assert.equal(switched(), 1, 'an idle cycle must switch the route');
  assert.match(rows[0], /^Model:kilo → kilo\//);
});
