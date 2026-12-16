/**
 * mapWithConcurrency (src/runtime/runtime.ts) — the session-listing pool.
 *
 * FULL-ORDER §16 strict mode: every branch, every error path, boundary and
 * invalid inputs. The regression suite pins the happy path and one failure;
 * this file pins the rest, including the non-positive-limit clamp found on
 * 2026-12-15 (a zero limit used to spawn zero workers and return silently).
 */
import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';

const { mapWithConcurrency } = await import('../src/runtime/runtime.ts');

test('processes every item when items fit the limit', async () => {
  const seen: number[] = [];
  await mapWithConcurrency([1, 2, 3], 8, async (n) => {
    seen.push(n);
  });
  assert.deepEqual(seen, [1, 2, 3]);
});

test('bounds in-flight work to the limit', async () => {
  let inFlight = 0;
  let peak = 0;
  await mapWithConcurrency(
    Array.from({ length: 40 }, (_, i) => i),
    5,
    async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      inFlight -= 1;
    },
  );
  assert.ok(peak <= 5, `peak ${peak} exceeded limit 5`);
  assert.ok(peak > 1, `peak ${peak} never reached parallelism`);
});

test('a limit larger than the item set does not over-spawn', async () => {
  let calls = 0;
  await mapWithConcurrency([1, 2], 100, async () => {
    calls += 1;
  });
  assert.equal(calls, 2);
});

test('limit 0 still processes everything (clamped to 1)', async () => {
  const seen: number[] = [];
  await mapWithConcurrency([1, 2, 3, 4], 0, async (n) => {
    await new Promise((resolve) => setTimeout(resolve, 1));
    seen.push(n);
  });
  assert.deepEqual(seen, [1, 2, 3, 4]);
});

test('a negative limit clamps to 1 and keeps order', async () => {
  const seen: number[] = [];
  await mapWithConcurrency([3, 1, 2], -5, async (n) => {
    await new Promise((resolve) => setTimeout(resolve, 1));
    seen.push(n);
  });
  assert.deepEqual(seen, [3, 1, 2]);
});

test('empty items resolve without calling the task', async () => {
  let calls = 0;
  await mapWithConcurrency([], 4, async () => {
    calls += 1;
  });
  assert.equal(calls, 0);
});

test('a failing item is collected as AggregateError while the rest complete', async () => {
  const done: number[] = [];
  await assert.rejects(
    mapWithConcurrency([1, 2, 3, 4, 5], 3, async (n) => {
      if (n === 2 || n === 4) throw new Error(`boom ${n}`);
      done.push(n);
    }),
    (error: unknown) => {
      assert.ok(error instanceof AggregateError);
      assert.equal(error.errors.length, 2);
      assert.deepEqual(error.errors.map((e) => (e as Error).message).sort(), ['boom 2', 'boom 4']);
      assert.match(error.message, /2 of 5 items failed/);
      return true;
    },
  );
  assert.deepEqual(done, [1, 3, 5]);
});

test('every item failing reports every failure, not just the first', async () => {
  await assert.rejects(
    mapWithConcurrency([1, 2, 3], 2, async (n) => {
      throw new Error(`fail ${n}`);
    }),
    (error: unknown) => {
      assert.ok(error instanceof AggregateError);
      assert.equal(error.errors.length, 3);
      return true;
    },
  );
});

test('a non-Error throw (string) is still collected', async () => {
  await assert.rejects(
    mapWithConcurrency([1], 1, async () => {
      throw 'plain string failure';
    }),
    (error: unknown) => {
      assert.ok(error instanceof AggregateError);
      assert.deepEqual(error.errors, ['plain string failure']);
      return true;
    },
  );
});
