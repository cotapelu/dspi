/**
 * toolEventFromSessionEvent — the fold that turns DSH's two tool events per
 * call (`tool/call` and `tool/result`) into the UI's single start/update/end
 * descriptor. Written BEFORE the extraction (TDD, FULL-ORDER §16): the folder
 * is a near-pure mapping, so it is pinned here with synthetic events and no
 * DSH boot.
 */
import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';

const { toolEventFromSessionEvent } = await import('../src/runtime/runtime.ts');

/** A minimal synthetic session event in the shape the fold reads. */
function toolEvent(kind: 'call' | 'result', data: Record<string, unknown>) {
  return { type: `tool/${kind}`, seq: 1, data } as never;
}

/** The folded params, narrowed for assertions. */
function paramsOf(folded: { params: unknown }): Record<string, unknown> {
  return folded.params as Record<string, unknown>;
}

test('a first tool/call folds to tool_execution_start with parsed arguments', () => {
  const folded = toolEventFromSessionEvent(
    toolEvent('call', {
      callId: 7,
      name: 'bash',
      arguments: '{"command":"ls"}',
    }),
    { isFirstCall: true },
  );
  assert.ok(folded);
  assert.equal(folded.method, 'tool_execution_start');
  assert.deepEqual(paramsOf(folded), {
    toolName: 'bash',
    toolCallId: '7',
    args: { command: 'ls' },
  });
});

test('a repeated tool/call folds to tool_execution_update with partial args', () => {
  const folded = toolEventFromSessionEvent(
    toolEvent('call', { callId: 7, name: 'bash', arguments: '{"command":"ls -la"}' }),
    { isFirstCall: false },
  );
  assert.ok(folded);
  assert.equal(folded.method, 'tool_execution_update');
  assert.deepEqual(folded.params, {
    toolCallId: '7',
    partialResult: { args: { command: 'ls -la' } },
  });
});

test('malformed tool arguments fold to empty args instead of throwing', () => {
  const folded = toolEventFromSessionEvent(
    toolEvent('call', { callId: 7, name: 'bash', arguments: '{"command":' }),
    { isFirstCall: true },
  );
  assert.ok(folded);
  assert.equal(folded.method, 'tool_execution_start');
  assert.deepEqual(paramsOf(folded), { toolName: 'bash', toolCallId: '7', args: {} });
});

test('a non-string tool/call argument payload folds to empty args', () => {
  const folded = toolEventFromSessionEvent(
    toolEvent('call', { callId: 7, name: 'bash', arguments: 42 }),
    { isFirstCall: true },
  );
  assert.deepEqual(paramsOf(folded!).args, {});
});

test('tool/result folds to tool_execution_end with content and error state', () => {
  const folded = toolEventFromSessionEvent(
    toolEvent('result', {
      message: { toolCallId: '7', content: 'ok output', isError: false },
    }),
    {},
  );
  assert.ok(folded);
  assert.equal(folded.method, 'tool_execution_end');
  assert.deepEqual(paramsOf(folded), {
    toolCallId: '7',
    result: { content: 'ok output', isError: false },
    isError: false,
  });
});

test('an error tool/result reports isError on both the result and the envelope', () => {
  const folded = toolEventFromSessionEvent(
    toolEvent('result', {
      message: { toolCallId: '9', content: 'boom', isError: true },
      meta: { presenter: 'bash' },
    }),
    {},
  );
  assert.ok(folded);
  assert.equal(folded.method, 'tool_execution_end');
  assert.deepEqual(paramsOf(folded), {
    toolCallId: '9',
    result: { content: 'boom', isError: true, meta: { presenter: 'bash' } },
    isError: true,
  });
});

test('tool/result without meta omits the meta key entirely', () => {
  const folded = toolEventFromSessionEvent(
    toolEvent('result', { message: { toolCallId: '9', content: 'x', isError: false } }),
    {},
  );
  assert.ok(folded);
  assert.equal('meta' in (paramsOf(folded).result as Record<string, unknown>), false);
});

test('events that are not tool events fold to nothing', () => {
  assert.equal(
    toolEventFromSessionEvent({ type: 'user/message', seq: 2, data: {} } as never, {}),
    undefined,
  );
  assert.equal(
    toolEventFromSessionEvent({ type: 'assistant/message', seq: 3, data: {} } as never, {}),
    undefined,
  );
});
