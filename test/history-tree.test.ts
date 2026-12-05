import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { treeEntries } from '../src/interactive-mode/history.ts';
import type { SessionEvent } from '@deepseek-ai/dsh-session';

/** Build one session event with the (untyped) payload shape the adapter reads. */
function event(type: string, data: unknown): SessionEvent {
  return { type, time: 1000, data } as unknown as SessionEvent;
}

test('user prompts, assistant answers and tool rows map onto tree entries in log order', () => {
  const rows = treeEntries([
    event('turn/start', {}),
    event('user/message', {
      source: { kind: 'user' },
      content: [{ type: 'text', text: 'read the file' }],
    }),
    event('tool/call', { callId: 'call-1', name: 'read', arguments: '{"path":"a.ts"}' }),
    event('tool/result', { message: { toolCallId: 'call-1', isError: false } }),
    event('assistant/message', {
      message: { content: [{ type: 'text', text: 'done' }] },
      usage: {},
      stream: [],
    }),
  ]);
  assert.deepEqual(
    rows.map((row) => row.type),
    ['session_info', 'message', 'message', 'message', 'message'],
  );
  assert.equal(rows[0]?.name, 'turn/start');
  assert.equal(rows[1]?.message?.role, 'user');
  assert.equal(rows[2]?.message?.role, 'toolResult');
  assert.equal(rows[2]?.message?.toolName, 'read');
  assert.equal(rows[3]?.message?.toolCallId, 'call-1');
  assert.equal(rows[4]?.message?.role, 'assistant');
  // Ids stay positional so a selection maps back to the event it came from.
  assert.equal(rows[1]?.id, 'evt-1');
});

test('internal user-role messages are skipped and compaction/title become rows', () => {
  const rows = treeEntries([
    event('user/message', {
      source: { kind: 'agent-instructions' },
      content: [{ type: 'text', text: 'internal' }],
    }),
    event('user/message', { source: { kind: 'user' }, content: [{ type: 'text', text: 'hi' }] }),
    event('compaction/summary', { summary: 'context folded' }),
    event('session/title', { title: 'My session' }),
    event('model/selection', { modelId: 'deepseek-flash' }),
    event('todo/write', {}),
  ]);
  assert.deepEqual(
    rows.map((row) => [row.type, row.name ?? row.summary ?? row.message?.role]),
    [
      ['message', 'user'],
      ['compaction', 'context folded'],
      ['session_info', 'title: My session'],
      ['model_change', undefined],
      ['session_info', 'todos updated'],
    ],
  );
  assert.equal(rows[3]?.modelId, 'deepseek-flash');
});

test('compaction rows carry the shadowed token count for the tree display', () => {
  const rows = treeEntries([
    event('compaction/summary', { summary: 'context folded', shadowedTokenCount: 12_345 }),
  ]);
  // The tree renders `[compaction: Nk tokens]` from this field; without it
  // every compaction row showed 0k (or NaN) tokens.
  assert.equal(rows[0]?.tokensBefore, 12_345);
  const missing = treeEntries([event('compaction/summary', { summary: 'x' })]);
  assert.equal(missing[0]?.tokensBefore, 0);
});

test('object-valued fields fall back to JSON instead of [object Object]', () => {
  const rows = treeEntries([event('tool/call', { callId: { nested: 1 }, name: ['read'] })]);
  assert.equal(rows[0]?.message?.toolCallId, '{"nested":1}');
  assert.equal(rows[0]?.message?.toolName, '["read"]');
  // Malformed summaries degrade to empty text rather than throwing.
  const bad = treeEntries([event('compaction/summary', { summary: undefined })]);
  assert.equal(bad[0]?.summary, '');
});
