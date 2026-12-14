import { test, expect, vi, afterEach } from 'vitest';
import { checkForNewVersion } from '../src/interactive-mode/startup-checks.ts';

/**
 * The release check's contract is `Promise<Release | undefined>` — never a
 * rejection.
 *
 * `runStartupChecks` awaits `checkForNewVersion` with no `try/catch` of its own,
 * so a rejection would take down startup rather than merely skipping a warning
 * row. Wrapping the call in `withRetry`/`withTimeout` removed the `try/catch`
 * that used to guarantee that, which turned every offline launch into a crash.
 */

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

/** One GitHub release payload, shaped the way `checkForNewVersion` reads it. */
function releasePayload(version: string) {
  return {
    tag_name: `v${version}`,
    name: version,
    html_url: `https://github.com/deepseek-ai/dspi/releases/tag/v${version}`,
    published_at: '2026-12-11T00:00:00Z',
    body: `Release ${version}`,
  };
}

function ok(body: unknown) {
  return { ok: true, json: async () => body } as unknown as Response;
}

test('a newer release is reported with its metadata', async () => {
  globalThis.fetch = vi.fn(async () => ok(releasePayload('9.9.9'))) as unknown as typeof fetch;
  const release = await checkForNewVersion('0.2.49');
  expect(release).toMatchObject({ version: '9.9.9' });
  expect(release?.url).toContain('v9.9.9');
});

test('an equal or older release reports nothing', async () => {
  globalThis.fetch = vi.fn(async () => ok(releasePayload('0.2.49'))) as unknown as typeof fetch;
  expect(await checkForNewVersion('0.2.49')).toBeUndefined();

  globalThis.fetch = vi.fn(async () => ok(releasePayload('0.1.0'))) as unknown as typeof fetch;
  expect(await checkForNewVersion('0.2.49')).toBeUndefined();
});

test('a non-ok response is not an error, just nothing to report', async () => {
  globalThis.fetch = vi.fn(async () => ({ ok: false, status: 404 }) as unknown as Response);
  expect(await checkForNewVersion('0.2.49')).toBeUndefined();
});

test('a network failure resolves to undefined rather than rejecting', async () => {
  globalThis.fetch = vi.fn(async () => {
    throw new Error('getaddrinfo ENOTFOUND api.github.com');
  }) as unknown as typeof fetch;
  // The one that matters: `runStartupChecks` awaits this unguarded.
  await expect(checkForNewVersion('0.2.49')).resolves.toBeUndefined();
});

test('a response body that is not JSON resolves to undefined', async () => {
  globalThis.fetch = vi.fn(
    async () =>
      ({
        ok: true,
        json: async () => {
          throw new SyntaxError('Unexpected token < in JSON at position 0');
        },
      }) as unknown as Response,
  );
  await expect(checkForNewVersion('0.2.49')).resolves.toBeUndefined();
});

test('a timeout resolves to undefined rather than hanging startup', async () => {
  globalThis.fetch = vi.fn(
    () =>
      new Promise<Response>(() => {
        // Never settles: the 10s deadline is what answers, and it must answer
        // with `undefined` rather than an unhandled rejection.
      }),
  ) as unknown as typeof fetch;
  vi.useFakeTimers();
  try {
    const pending = checkForNewVersion('0.2.49');
    await vi.advanceTimersByTimeAsync(30_000);
    await expect(pending).resolves.toBeUndefined();
  } finally {
    vi.useRealTimers();
  }
});
