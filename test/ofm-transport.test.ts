import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import {
  SNIFF_BYTES,
  foldToSse,
  friendlyMessage,
  sniffBody,
  transportCause,
} from '../src/runtime/custom-providers/ofm-provider/transport.ts';

/**
 * Behavior contracts for the transport shaping layer.
 *
 * `foldToSse` is the fix for a gateway that answers a *stream* request with a
 * whole Chat-Completion document — the SDK reads `choices[].delta` and drops
 * `choices[].message`, so the fold must carry role, content, reasoning,
 * tool_calls, the finish reason, and usage across as delta frames.
 * `friendlyMessage` and `transportCause` decide what a user reads when the
 * lane refuses. Written RED before the Q-1 extraction.
 */

test('sniffBody: the body shape by its first bytes', () => {
  assert.equal(sniffBody(''), 'empty');
  assert.equal(sniffBody('   '), 'empty');
  assert.equal(sniffBody('data: {"x":1}'), 'sse');
  assert.equal(sniffBody('event:message\nid:1'), 'sse');
  assert.equal(sniffBody('retry: 5000'), 'sse');
  assert.equal(sniffBody(':keepalive'), 'sse');
  assert.equal(sniffBody('{"choices":[]}'), 'json');
  assert.equal(sniffBody('[{"a":1}]'), 'json');
  assert.equal(sniffBody('<!doctype html>'), 'unknown');
  assert.equal(SNIFF_BYTES, 4096);
});

test('foldToSse: a whole document folds into delta frames', () => {
  const document = JSON.stringify({
    id: 'chatcmpl-1',
    usage: { total_tokens: 7 },
    choices: [
      {
        index: 0,
        finish_reason: 'stop',
        message: {
          role: 'assistant',
          content: 'hello',
          reasoning_content: 'thinking',
          tool_calls: [
            { id: 'call_1', type: 'function', function: { name: 'ls', arguments: '{"a":1}' } },
          ],
        },
      },
    ],
  });
  const sse = foldToSse(document);
  assert.ok(sse.includes('"delta":'), `no delta frame: ${sse}`);
  assert.ok(sse.includes('"role":"assistant"'), 'the first frame must carry the role');
  assert.ok(sse.includes('"content":"hello"'));
  assert.ok(sse.includes('"reasoning_content":"thinking"'));
  assert.ok(sse.includes('"name":"ls"'));
  assert.ok(sse.includes('"arguments":"{\\"a\\":1}"'), 'string arguments ride as-is');
  assert.ok(sse.includes('"finish_reason":"stop"'), 'the finish reason rides its own frame');
  assert.ok(sse.includes('"usage":{'), 'usage rides a trailing frame');
  assert.ok(sse.endsWith('data: [DONE]\n\n'), 'the stream is terminated');
  assert.equal(sse.split('\n\n').length - 1, 4, 'one delta, one finish, one usage, one DONE');
});

test('foldToSse: a non-JSON body degrades to a passthrough frame', () => {
  assert.equal(foldToSse('not json'), 'data: not json\n\ndata: [DONE]\n\n');
});

test('foldToSse: a non-object arguments field is stringified, never dropped', () => {
  const document = JSON.stringify({
    choices: [
      {
        index: 0,
        message: {
          role: 'assistant',
          tool_calls: [{ id: 'c', function: { name: 'f', arguments: { a: 1 } } }],
        },
      },
    ],
  });
  const sse = foldToSse(document);
  assert.ok(sse.includes('"arguments":"{\\"a\\":1}"'), `object arguments must be folded: ${sse}`);
});

test('foldToSse: an empty choice list still terminates the stream', () => {
  assert.equal(foldToSse('{"choices":[]}'), 'data: [DONE]\n\n');
});

test('friendlyMessage: the free-tier refusals get actionable words', () => {
  assert.match(friendlyMessage('FreeTierError: nope') ?? '', /fingerprint no longer matches/);
  assert.match(friendlyMessage('429 FreeUsageLimitError') ?? '', /free quota .* spent/);
  // The discriminator stays in the text on purpose: pi-ai reads it as
  // non-retryable, and a bare 429 would make quota walls retryable.
  assert.match(friendlyMessage('HTTP 429 rate limit') ?? '', /FreeUsageLimitError/);
  assert.match(friendlyMessage('ModelError: gone') ?? '', /no longer routes/);
  assert.match(friendlyMessage('<html><body>502</body></html>') ?? '', /HTML error page/);
  assert.equal(friendlyMessage('something nobody named'), null);
});

test('transportCause: the socket fact lives a cause link or two deep', () => {
  const error = {
    message: 'fetch failed',
    cause: { message: 'getaddrinfo ENOTFOUND opencode.ai' },
  };
  assert.equal(transportCause(error), ' — getaddrinfo ENOTFOUND opencode.ai');
  const chained = {
    message: 'fetch failed',
    cause: { code: 'ENOTFOUND', message: 'getaddrinfo ENOTFOUND example.com' },
  };
  assert.match(transportCause(chained) ?? '', /getaddrinfo ENOTFOUND/);
  assert.equal(transportCause(new Error('fetch failed')), '');
  assert.equal(transportCause('plain'), '');
});

test('transportCause: duplicates across links are appended once', () => {
  const error = {
    message: 'fetch failed',
    cause: {
      message: 'connect ECONNREFUSED 10.0.0.1:443',
      cause: { message: 'connect ECONNREFUSED 10.0.0.1:443' },
    },
  };
  const cause = transportCause(error);
  assert.equal(cause.split('ECONNREFUSED').length - 1, 1, 'the same fact twice');
  assert.ok(cause.includes('10.0.0.1:443'));
});
