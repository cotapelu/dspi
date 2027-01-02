import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { wrapFetchForLanes, CUSTOM_AUTH_PROVIDERS } from '../src/runtime/runtime-fetch-lanes.ts';

const originalFetch = globalThis.fetch;

function restoreFetch(): void {
  globalThis.fetch = originalFetch;
}

/** Read the effective authorization header from a fetch init, whether it is a plain object or a Headers instance. */
function authOf(init: Parameters<typeof fetch>[1] | undefined): string | null {
  const headers = init?.headers;
  if (!headers) return null;
  if (typeof headers.get === 'function') return headers.get('authorization') ?? null;
  return (headers as { authorization?: string }).authorization ?? null;
}

test('CUSTOM_AUTH_PROVIDERS exposes the two hand-declared lanes', () => {
  assert.strictEqual(CUSTOM_AUTH_PROVIDERS.length, 2);
  const kilo = CUSTOM_AUTH_PROVIDERS[0]!;
  const ofmKilo = CUSTOM_AUTH_PROVIDERS[1]!;
  assert.strictEqual(kilo.value, 'kilo');
  assert.strictEqual(kilo.label, 'Kilo Gateway');
  assert.strictEqual(kilo.description, 'kilo · API key');
  assert.strictEqual(ofmKilo.value, 'ofm-kilo');
  assert.strictEqual(ofmKilo.label, 'OFM Kilo Free');
  assert.strictEqual(ofmKilo.description, 'ofm-kilo · No credentials required');
});

test('wrapFetchForLanes replaces globalThis.fetch once, is idempotent, and strips placeholder bearer auth', async () => {
  const calls: Array<[Parameters<typeof fetch>[0], Parameters<typeof fetch>[1] | undefined]> = [];
  const recordingFetch: typeof fetch = async (input, init) => {
    calls.push([input, init]);
    return new Response();
  };

  try {
    globalThis.fetch = recordingFetch;

    // First call wraps globalThis.fetch.
    wrapFetchForLanes();
    assert.notStrictEqual(globalThis.fetch, originalFetch);
    assert.strictEqual(typeof globalThis.fetch, 'function');

    // Idempotent: a second call keeps the same wrapper.
    const firstWrapper = globalThis.fetch;
    wrapFetchForLanes();
    assert.strictEqual(globalThis.fetch, firstWrapper);

    const wrapper = globalThis.fetch as typeof fetch;

    // Placeholder 'bearer public' is stripped before reaching the underlying fetch.
    await wrapper('https://api.kilo.ai/api/gateway', {
      headers: { authorization: 'bearer public' },
    });
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(authOf(calls[0]![1]), null);

    // Placeholder 'bearer unused' with different casing is also stripped.
    await wrapper('https://api.kilo.ai/api/gateway', {
      headers: { authorization: 'Bearer Unused' },
    });
    assert.strictEqual(calls.length, 2);
    assert.strictEqual(authOf(calls[1]![1]), null);

    // Non-placeholder authorization is preserved verbatim.
    await wrapper('https://api.kilo.ai/api/gateway', {
      headers: { authorization: 'Bearer real-secret-token' },
    });
    assert.strictEqual(calls.length, 3);
    assert.strictEqual(authOf(calls[2]![1]), 'Bearer real-secret-token');

    // No authorization header is left untouched.
    await wrapper('https://api.kilo.ai/api/gateway');
    assert.strictEqual(calls.length, 4);
    assert.strictEqual(authOf(calls[3]![1]), null);

    // A Request input whose only header is a placeholder is stripped too.
    await wrapper(
      new Request('https://api.kilo.ai/api/gateway', {
        headers: { authorization: 'bearer public' },
      })
    );
    assert.strictEqual(calls.length, 5);
    assert.strictEqual(authOf(calls[4]![1]), null);
  } finally {
    restoreFetch();
  }
});
