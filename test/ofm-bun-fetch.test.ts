import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { shouldTunnel } from '../src/runtime/custom-providers/ofm-provider/bun-fetch.ts';

/**
 * Which URLs ride the Bun TLS tunnel.
 *
 * Only the free-lane inference paths do. The same host's account and usage
 * endpoints must pass through untouched — tunneling those breaks the
 * per-provider limit reads (and the account endpoints are the ones a spoofed
 * TLS fingerprint would poison). Written RED before the Q-1 extraction.
 */

const HOST = 'opencode.ai';

test('inference paths ride the tunnel', () => {
  assert.equal(shouldTunnel(`https://${HOST}/inference/openai/v1/chat/completions`), true);
});

test('the account endpoints on the same host do not', () => {
  assert.equal(shouldTunnel(`https://${HOST}/zen/go/usage`), false);
  assert.equal(shouldTunnel(`https://${HOST}/inference/go/status`), false);
});

test('another host never rides the tunnel, even on /inference/', () => {
  assert.equal(shouldTunnel('https://api.kilo.ai/api/gateway/inference/v1/models'), false);
});

test('an unparseable url is not a tunnel candidate', () => {
  assert.equal(shouldTunnel('not a url'), false);
  assert.equal(shouldTunnel(''), false);
});
