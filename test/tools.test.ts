import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { visibleWidth } from '@earendil-works/pi-tui';
import { ToolLog, ToolRow } from '../src/interactive-mode/tools.ts';
import type { SessionEvent } from '@deepseek-ai/dsh-session';
import { eventText } from '../src/runtime/runtime.ts';

function emit(log: ToolLog, type: string, data: unknown, sessionId = 'root') {
  const output = eventText({
    method: 'session.event',
    params: { sessionId, event: { type, data } as SessionEvent },
  });
  assert.ok(output && output.kind !== 'assistant');
  return log.record(output);
}
const call = (id: string, path: string) => ({
  name: 'read',
  callId: id,
  arguments: JSON.stringify({ path }),
});
const result = (id: string, text: string, isError = false) => ({
  message: { toolCallId: id, isError, content: [{ type: 'text', text }] },
});

test('large read output updates one collapsed row without dumping arguments or contents', () => {
  const log = new ToolLog();
  const row = emit(log, 'tool/call', call('a', 'src/main.ts'));
  assert.ok(row instanceof ToolRow);
  assert.equal(String(row.summary), '· read src/main.ts');
  const contents = 'private file contents\n'.repeat(10000);
  assert.equal(emit(log, 'tool/result', result('a', contents)), undefined);
  // New format includes line range, total lines, size (no [FULL] flag, only [trunc] for truncated)
  assert.ok(String(row.summary).startsWith('✓ read src/main.ts:1-'));
  assert.ok(!String(row.summary).includes('[trunc]')); // full content, no trunc flag
  assert.ok(String(row.summary).includes('KB'));
  assert.ok(!row.summary.includes(contents));
  assert.equal(log.entries.size, 0);
  for (const width of [1, 20, 80]) {
    assert.equal(row.render(width).length, 1);
    assert.ok(visibleWidth(row.render(width)[0]) <= width);
  }
});

test('bash tool results append their captured output to the card', () => {
  const tui = { requestRender: () => {} } as any;
  const log = new ToolLog();
  const call = { name: 'bash', callId: 'b', arguments: JSON.stringify({ command: 'echo hello' }) };
  const output = eventText({
    method: 'session.event',
    params: { sessionId: 'root', event: { type: 'tool/call', data: call } as any },
  });
  assert.ok(output && output.kind !== 'assistant');
  const row = log.record(output, tui);
  assert.ok(row !== undefined, 'bash tool call creates a row');
  const bashCard = [...log.entries.values()].find((e) => e.isBash)?.row as any;
  assert.ok(bashCard, 'a bash tool call creates a BashExecutionComponent');
  const resultOutput = eventText({
    method: 'session.event',
    params: {
      sessionId: 'root',
      event: {
        type: 'tool/result',
        data: {
          message: {
            toolCallId: 'b',
            isError: false,
            content: [{ type: 'text', text: 'hello\n' }],
          },
          meta: { exitCode: 0 },
        },
      } as any,
    },
  });
  assert.ok(resultOutput && resultOutput.kind !== 'assistant');
  log.record(resultOutput, tui);
  assert.equal(bashCard.getOutput(), 'hello\n', 'output is appended to the card');
  assert.equal(bashCard.exitCode, 0, 'exit code comes from metadata');
});

test('interleaved root and child calls stay paired; empty success and errors are visible', () => {
  const log = new ToolLog();
  const root = emit(log, 'tool/call', call('a', 'root.txt'));
  const child = emit(log, 'tool/call', call('a', 'child.txt'), 'child');
  emit(log, 'tool/result', result('a', ''));
  emit(log, 'tool/result', result('a', 'permission denied\nlong details', true), 'child');
  assert.ok(root instanceof ToolRow);
  assert.ok(child instanceof ToolRow);
  // New format includes line range, size (no [FULL] flag, only [trunc] for truncated)
  assert.ok(String(root.summary).startsWith('✓ read root.txt:1-'));
  assert.ok(!String(root.summary).includes('[trunc]')); // full content, no trunc flag
  // Error format includes error code and truncated message
  assert.ok(String(child.summary).startsWith('✗ read child.txt'));
  assert.ok(
    String(child.summary).includes('[ENOENT]') || String(child.summary).includes('[ERROR]'),
  );
  assert.ok(String(child.summary).includes('permission denied'));
  assert.equal(log.entries.size, 0);
});

test('call-id lookup stays correct while a call is pending and forgets it once settled', () => {
  const log = new ToolLog();
  // The first entry filed for a callId wins, matching the old insertion-order scan.
  const root = emit(log, 'tool/call', call('same', 'root.txt'));
  const child = emit(log, 'tool/call', call('same', 'child.txt'), 'child');
  assert.equal(log.findAny('same'), root);
  assert.equal(log.find('same'), root);
  assert.equal(log.find('other'), undefined);
  // A probe before anything is filed answers instead of scanning.
  assert.equal(log.findAny('not-filed'), undefined);
  // Settling the first pair drops only its reverse-index row, not the other.
  emit(log, 'tool/result', result('same', ''));
  assert.equal(log.findAny('same'), child);
  emit(log, 'tool/result', result('same', 'permission denied', true), 'child');
  assert.equal(log.entries.size, 0);
  // Nothing pending: the index must not answer a stale callId.
  assert.equal(log.findAny('same'), undefined);
});

test('bash tool streaming routes through the same index', () => {
  const tui = { requestRender: () => {} } as any;
  const log = new ToolLog();
  const output = eventText({
    method: 'session.event',
    params: {
      sessionId: 'root',
      event: {
        type: 'tool/call',
        data: { name: 'bash', callId: 'b', arguments: '{"command":"echo hi"}' },
      } as any,
    },
  });
  assert.ok(output && output.kind !== 'assistant');
  log.record(output, tui);
  const before = [...log.entries.values()][0]!.row as any;
  log.updateBashOutput('b', 'chunk\n');
  assert.equal(before.getOutput(), 'chunk\n');
  // An unknown callId is a no-op, not a throw.
  assert.doesNotThrow(() => log.updateBashOutput('zzz', 'ignored\n'));
});
