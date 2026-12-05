import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { formatAge } from '../src/interactive-mode/session-selector.ts';

test('formatAge reports each age in its own unit', () => {
  const now = Date.now();
  assert.equal(formatAge(now - 30_000), 'now');
  assert.equal(formatAge(now - 5 * 60_000), '5m');
  // 90 minutes is 1 hour — the old code divided minutes by 3,600,000 and
  // rendered every session older than an hour as "0h".
  assert.equal(formatAge(now - 90 * 60_000), '1h');
  assert.equal(formatAge(now - 23 * 3_600_000), '23h');
  assert.equal(formatAge(now - 25 * 3_600_000), '1d');
  assert.equal(formatAge(now - 10 * 86_400_000), '1w');
  // A future timestamp (clock skew between hosts) never renders negative.
  assert.equal(formatAge(now + 60_000), 'now');
});
