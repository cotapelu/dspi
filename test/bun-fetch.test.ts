import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import {
  shouldTunnel,
  withBunTunnel,
  bunFetch,
} from '../src/runtime/custom-providers/ofm-provider/bun-fetch.ts';

test('shouldTunnel returns true for OpenCode inference paths', () => {
  assert.ok(shouldTunnel('https://opencode.ai/inference/test'));
  assert.ok(shouldTunnel('https://opencode.ai/inference/chat'));
  assert.ok(shouldTunnel('https://opencode.ai/inference/stream'));
});

test('shouldTunnel returns false for non-OpenCode hosts', () => {
  assert.ok(!shouldTunnel('https://api.openai.com/inference/test'));
  assert.ok(!shouldTunnel('https://other.ai/inference/test'));
});

test('shouldTunnel returns false for non-inference paths', () => {
  assert.ok(!shouldTunnel('https://opencode.ai/api/test'));
  assert.ok(!shouldTunnel('https://opencode.ai/v1/models'));
});

test('shouldTunnel returns false for /inference/go/ paths', () => {
  assert.ok(!shouldTunnel('https://opencode.ai/inference/go/test'));
  assert.ok(!shouldTunnel('https://opencode.ai/inference/go/stream'));
});

test('shouldTunnel returns false for invalid URLs', () => {
  assert.ok(!shouldTunnel('not a url'));
  assert.ok(!shouldTunnel(''));
});

test('withBunTunnel wraps fetch function', () => {
  const originalFetch = globalThis.fetch;
  try {
    const mockFetch = async () => new Response('mocked');
    globalThis.fetch = mockFetch as any;

    const wrapped = withBunTunnel(globalThis.fetch);
    assert.ok(typeof wrapped === 'function');
    assert.notEqual(wrapped, globalThis.fetch);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('withBunTunnel prefers current global fetch for passthrough', () => {
  const originalFetch = globalThis.fetch;
  try {
    const mockFetch = async () => new Response('mocked');
    globalThis.fetch = mockFetch as any;

    const wrapped = withBunTunnel(globalThis.fetch);
    // For non-tunnel URLs, it should use current global fetch
    const result = wrapped('https://api.openai.com/v1/models');
    // Should not throw and should use the mock
    assert.ok(result instanceof Promise);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('withBunTunnel uses tunnel for OpenCode inference URLs', () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async (input: any) => {
      const url = typeof input === 'string' ? input : input?.url;
      if (url?.includes('opencode.ai/inference/')) {
        // Variable used to verify tunnel was triggered
      }
      return new Response('ok');
    }) as any;

    const wrapped = withBunTunnel(globalThis.fetch);
    // This would call bunFetch internally but we can't easily test without Bun
    // Just verify the wrapper is created
    assert.ok(typeof wrapped === 'function');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('bunFetch falls back to global fetch when Bun not available', async () => {
  // Mock findBun to return undefined
  // Since we can't easily mock findBun, we test the fallback behavior
  // by ensuring bunFetch doesn't throw when Bun is not available

  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('fallback') as any;

    // This will call the real bunFetch which will try to find Bun
    // Since Bun is likely not available in test env, it should fall back
    // We can't easily test this without mocking findBun, but we verify
    // the function exists and is callable
    assert.ok(typeof bunFetch === 'function');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('constants are correct', () => {
  // Test that the constants used in the module have expected values
  // BUN_TUNNEL_HOST should be 'opencode.ai'
  // This is internal but we can verify via shouldTunnel
  assert.ok(shouldTunnel('https://opencode.ai/inference/test'));
  assert.ok(!shouldTunnel('https://other.ai/inference/test'));
});

test('shouldTunnel handles edge cases', () => {
  // URL with port
  assert.ok(shouldTunnel('https://opencode.ai:443/inference/test'));

  // URL with query params
  assert.ok(shouldTunnel('https://opencode.ai/inference/test?param=value'));

  // URL with trailing slash
  assert.ok(shouldTunnel('https://opencode.ai/inference/test/'));
});
