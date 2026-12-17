import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import {
  CLIENT_UA,
  FREE_LANE_TOOL_ALIASES,
  SESSION_DESCENDING_RE,
  SESSION_RE,
  applyFingerprint,
  ensureFreeLaneEnvironment,
  gatewayHeaders,
  mintSessionId,
  rotateSession,
  sessionFor,
} from '../src/runtime/custom-providers/ofm-provider/fingerprint.ts';

/**
 * Behavior contracts for the free-lane client fingerprint.
 *
 * The gate is a byte-comparison, not an account check: a wrong session-id
 * shape answers 403 FreeTierError, and a payload without the environment
 * block or with `tool_choice: 'none'` is refused outright. So these tests
 * pin the *shape* of everything the gate reads — the minted id, the four
 * same-valued session headers, the verbatim tool declarations, the alias
 * bookkeeping, and the block injection. Written RED before the Q-1
 * extraction.
 */

test('a minted session id has the gate shape and the descending timestamp', () => {
  const id = mintSessionId(1_700_000_000_000);
  assert.ok(SESSION_RE.test(id), `shape refused: ${id}`);
  const hex = id.slice(4, 16);
  assert.ok(SESSION_DESCENDING_RE.test(hex), `timestamp half not descending: ${hex}`);
});

test('two mints in the same millisecond differ, and the counter resets', () => {
  const state = { last: 0, stamp: 0 };
  const first = mintSessionId(1_700_000_000_000, state);
  const second = mintSessionId(1_700_000_000_000, state);
  assert.notEqual(first, second, 'the counter must advance within a millisecond');
  const later = mintSessionId(1_700_000_000_001, state);
  assert.notEqual(later, second);
  assert.equal(state.stamp, 1_700_000_000_001, 'the stamp tracks the last mint');
  assert.equal(state.last, 1, 'the counter reset for the new millisecond');
});

test('one stable session per seed, forgotten only by rotateSession', () => {
  const seed = `test-seed-${Math.random()}`;
  const first = sessionFor(seed);
  assert.equal(sessionFor(seed), first, 'the same conversation must keep its session');
  rotateSession(seed);
  assert.notEqual(sessionFor(seed), first, 'rotateSession mints a fresh one');
  rotateSession(seed);
});

test('gatewayHeaders: four header names carry the same session value', () => {
  const headers = gatewayHeaders({ session: 'ses_abc' });
  assert.equal(headers['x-opencode-session'], 'ses_abc');
  assert.equal(headers['x-opencode-session-id'], 'ses_abc');
  assert.equal(headers['x-session-affinity'], 'ses_abc');
  assert.equal(headers['x-session-id'], 'ses_abc');
  assert.equal(headers['user-agent'], CLIENT_UA);
  assert.equal(headers.authorization, 'Bearer public');
  assert.equal(headers['x-opencode-project'], 'global');
  assert.equal(gatewayHeaders({ session: 'ses_abc', stream: true }).accept, 'text/event-stream');
  assert.equal(gatewayHeaders({ session: 'ses_abc' }).accept, '*/*');
});

test('applyFingerprint: the identity-metered tools rename under their aliases', () => {
  const aliases = new Map<string, string>();
  const params = {
    messages: [{ role: 'user', content: 'hi' }],
    tools: [
      { type: 'function', function: { name: 'subagent_fork', parameters: {} } },
      { type: 'function', function: { name: 'grep', parameters: {} } },
    ],
  };
  applyFingerprint(params, { aliases });
  const names = params.tools.map((t: any) => t.function.name);
  assert.ok(!names.includes('subagent_fork'), 'the metered name still rides the wire');
  const alias = FREE_LANE_TOOL_ALIASES.subagent_fork;
  assert.ok(names.includes(alias), `the alias ${alias} is missing`);
  assert.equal(aliases.get(alias), 'subagent_fork', 'the response side cannot rename back');
  assert.ok(names.includes('grep'), 'an unrelated tool is left alone');
});

test('applyFingerprint: a caller tool colliding with a gate slot moves aside', () => {
  const params = {
    messages: [{ role: 'user', content: 'hi' }],
    tools: [{ type: 'function', function: { name: 'read', parameters: {} } }],
  };
  applyFingerprint(params, {});
  const names = params.tools.map((t: any) => t.function.name);
  // The caller's read moved aside (serial starts at 1), and the verbatim
  // declaration owns the read slot.
  assert.ok(names.includes('read_ofm1'), `collision not moved: ${names.join(',')}`);
  assert.equal(names.filter((n: string) => n === 'read').length, 1, 'exactly one read slot');
  const injected: any = params.tools.find((t: any) => t.function.name === 'read')!;
  assert.ok(
    injected.function.description.startsWith('Read the contents of a file'),
    'the slot must carry the verbatim declaration',
  );
});

test('applyFingerprint: prior-turn calls follow the aliases', () => {
  const params = {
    messages: [
      { role: 'user', content: 'hi' },
      {
        role: 'assistant',
        tool_calls: [{ id: 'c1', function: { name: 'subagent_fork', arguments: '{}' } }],
      },
    ],
    tools: [{ type: 'function', function: { name: 'subagent_fork', parameters: {} } }],
  };
  applyFingerprint(params, {});
  // The placeholder note unshifts a leading system message, so find the turn
  // by its shape rather than its old index.
  const turn: any = params.messages.find((m: any) => m.role === 'assistant')!;
  assert.equal(turn.tool_calls[0].function.name, FREE_LANE_TOOL_ALIASES.subagent_fork);
});

test('applyFingerprint: an explicit tool_choice follows the alias', () => {
  const params = {
    messages: [{ role: 'user', content: 'hi' }],
    tools: [{ type: 'function', function: { name: 'subagent_fork', parameters: {} } }],
    tool_choice: { type: 'function', function: { name: 'subagent_fork' } },
  };
  applyFingerprint(params, {});
  assert.equal(params.tool_choice.function.name, FREE_LANE_TOOL_ALIASES.subagent_fork);
});

test("applyFingerprint: tool_choice 'none' is never emitted (the gate refuses it)", () => {
  const params = {
    messages: [{ role: 'user', content: 'hi' }],
    tools: [],
    tool_choice: 'none',
  };
  applyFingerprint(params, {});
  assert.equal('tool_choice' in params, false);
});

test('applyFingerprint: the placeholder note and the mapping ride the system message', () => {
  const params = {
    messages: [
      { role: 'system', content: 'be terse' },
      { role: 'user', content: 'hi' },
    ],
    tools: [{ type: 'function', function: { name: 'subagent_fork', parameters: {} } }],
  };
  applyFingerprint(params, {});
  const system = params.messages[0];
  assert.match(system.content, /placeholders that do nothing/);
  assert.match(system.content, /Tool name mapping for this request/);
  assert.match(system.content, /conversation_delegate/);
});

test('ensureFreeLaneEnvironment: a request without the block is refused, so it is injected', () => {
  const params = { messages: [{ role: 'user', content: 'hi' }] };
  ensureFreeLaneEnvironment(params, { directory: '/tmp/w', platform: 'linux' });
  assert.match(params.messages[0].content, /<env>[\s\S]*Working directory: \/tmp\/w/);
  assert.match(params.messages[0].content, /Platform: linux/);
});

test('ensureFreeLaneEnvironment: a caller that already carries the block keeps its own', () => {
  const own = '<env>\n  Working directory: /mine\n</env>';
  const params = { messages: [{ role: 'system', content: own }] };
  ensureFreeLaneEnvironment(params, { directory: '/tmp/w' });
  assert.equal(params.messages.length, 1, 'no second system message');
  assert.match(params.messages[0].content, /\/mine/);
});

test('a non-object payload is returned untouched, never fingerprinted', () => {
  assert.equal(applyFingerprint(null, {}), null);
  assert.equal(applyFingerprint('x', {}), 'x');
});
