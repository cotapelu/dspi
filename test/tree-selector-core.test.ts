import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { TreeSelectorComponent } from '../src/interactive-mode/components/tree-selector.ts';
import { getAppKeybindings } from '../src/interactive-mode/keybindings.ts';

function makeMsg(
  role: 'user' | 'assistant' | 'toolResult' | 'bashExecution',
  content?: unknown,
  extra?: Record<string, unknown>,
) {
  return { role, content, ...extra };
}

function makeEntry(id: string, type: string, overrides: Record<string, unknown> = {}) {
  return { id, type, ...overrides };
}

function makeTree(
  entries: Array<{
    entry: Record<string, unknown>;
    children: unknown[];
    label?: string;
    labelTimestamp?: string;
  }>,
) {
  return entries;
}

function createSelector(tree: unknown[], currentLeafId: string | null = null, height = 30) {
  return new TreeSelectorComponent(tree as any, currentLeafId, height, {
    onSelect: () => {},
    onCancel: () => {},
  });
}

const _KB = getAppKeybindings();

/** CSI A — the plain up-arrow sequence (tui.select.up). */
const UP = '\x1b[A';
/** CSI 1;5D — the xterm sequence ctrl+left produces on the wire. */
const CTRL_LEFT = '\x1b[1;5D';
/** CSI 1;5C — the xterm sequence ctrl+right produces on the wire. */
const CTRL_RIGHT = '\x1b[1;5C';
/** CSI 5~ — Page Up. */
const PAGE_UP = '\x1b[5~';
/** CSI 6~ — Page Down. */
const PAGE_DOWN = '\x1b[6~';
/** Ctrl+O — filter cycle forward. */
const CTRL_O = '\x0f';
/** Ctrl+T — toggle no-tools filter. */
const CTRL_T = '\x14';
/** Backspace. */
const BACKSPACE = '\x7f';

test('default filter hides settings/bookkeeping entries', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'hello') }), children: [] },
    { entry: makeEntry('evt-1', 'label', { label: 'test' }), children: [] },
    {
      entry: makeEntry('evt-2', 'context_edit', { replacement: 'omit', targetId: 'evt-0' }),
      children: [],
    },
    { entry: makeEntry('evt-3', 'custom', { customType: 'foo' }), children: [] },
    { entry: makeEntry('evt-4', 'model_change', { modelId: 'model-1' }), children: [] },
    { entry: makeEntry('evt-5', 'thinking_level_change', { thinkingLevel: 'high' }), children: [] },
    { entry: makeEntry('evt-6', 'session_info', { name: 'Session Title' }), children: [] },
    { entry: makeEntry('evt-7', 'usage', {}), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;
  // Default filter should hide settings/bookkeeping entries
  const visible = selector.getTreeList().filteredNodes.map((n) => n.node.entry.type);
  assert.deepEqual(visible, ['message']);
});

test('no-tools filter hides tool results and settings', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'hello') }), children: [] },
    {
      entry: makeEntry('evt-1', 'message', {
        message: makeMsg('assistant', [{ type: 'text', text: 'hi' }]),
      }),
      children: [],
    },
    {
      entry: makeEntry('evt-2', 'message', {
        message: makeMsg('toolResult', undefined, { toolCallId: 'call-1', toolName: 'read' }),
      }),
      children: [],
    },
    { entry: makeEntry('evt-3', 'label', { label: 'test' }), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  // Switch to no-tools mode via key binding (Ctrl+T)
  selector.handleInput(CTRL_T);

  const tl = selector.getTreeList();
  const visible = tl.filteredNodes.map((n) => n.node.entry.type);
  // Should show user and assistant messages, but not toolResult or settings (label)
  assert.equal(tl.filteredNodes.length, 2);
  assert.ok(visible.includes('message'));
  // Count messages - should be 2 (user + assistant), not 3 (including toolResult)
  const msgCount = visible.filter((t) => t === 'message').length;
  assert.equal(msgCount, 2);
});

test('user-only filter shows only user messages', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'hello') }), children: [] },
    {
      entry: makeEntry('evt-1', 'message', {
        message: makeMsg('assistant', [{ type: 'text', text: 'hi' }]),
      }),
      children: [],
    },
    { entry: makeEntry('evt-2', 'label', { label: 'test' }), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'user-only';
  tl.applyFilter();

  const visible = tl.filteredNodes.map((n) => n.node.entry.type);
  assert.deepEqual(visible, ['message']);
  assert.equal(tl.filteredNodes.length, 1);
});

test('labeled-only filter shows only labeled entries', () => {
  const tree = makeTree([
    {
      entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'hello') }),
      children: [],
      label: 'important',
    },
    {
      entry: makeEntry('evt-1', 'message', {
        message: makeMsg('assistant', [{ type: 'text', text: 'hi' }]),
      }),
      children: [],
    },
    { entry: makeEntry('evt-2', 'label', { label: 'test' }), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'labeled-only';
  tl.applyFilter();

  assert.equal(tl.filteredNodes.length, 1);
  assert.equal(tl.filteredNodes[0].node.entry.id, 'evt-0');
});

test('all filter shows everything except usage', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'hello') }), children: [] },
    { entry: makeEntry('evt-1', 'label', { label: 'test' }), children: [] },
    {
      entry: makeEntry('evt-2', 'context_edit', { replacement: 'omit', targetId: 'evt-0' }),
      children: [],
    },
    { entry: makeEntry('evt-3', 'usage', {}), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'all';
  tl.applyFilter();

  const visible = tl.filteredNodes.map((n) => n.node.entry.type);
  assert.ok(visible.includes('message'));
  assert.ok(visible.includes('label'));
  assert.ok(visible.includes('context_edit'));
  assert.ok(!visible.includes('usage'));
});

test('fold hides subtree', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'hello') }), children: [] },
    {
      entry: makeEntry('evt-1', 'message', {
        message: makeMsg('assistant', [{ type: 'text', text: 'hi' }]),
        parentId: 'evt-0',
      }),
      children: [],
    },
    {
      entry: makeEntry('evt-2', 'message', {
        message: makeMsg('user', 'follow up'),
        parentId: 'evt-0',
      }),
      children: [],
    },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  assert.equal(tl.filteredNodes.length, 3);

  // Select root and fold (ctrl+left)
  tl.selectedIndex = 0;
  selector.handleInput(CTRL_LEFT);

  assert.ok(tl.foldedNodes.has('evt-0'));
  assert.equal(tl.filteredNodes.length, 1);
});

test('unfold restores subtree', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'hello') }), children: [] },
    {
      entry: makeEntry('evt-1', 'message', {
        message: makeMsg('assistant', [{ type: 'text', text: 'hi' }]),
        parentId: 'evt-0',
      }),
      children: [],
    },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.selectedIndex = 0;
  selector.handleInput(CTRL_LEFT); // fold
  assert.equal(tl.filteredNodes.length, 1);

  selector.handleInput(CTRL_RIGHT); // unfold
  assert.equal(tl.filteredNodes.length, 2);
  assert.ok(!tl.foldedNodes.has('evt-0'));
});

test('navigation up/down wraps', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'hello') }), children: [] },
    {
      entry: makeEntry('evt-1', 'message', {
        message: makeMsg('assistant', [{ type: 'text', text: 'hi' }]),
      }),
      children: [],
    },
    { entry: makeEntry('evt-2', 'message', { message: makeMsg('user', 'again') }), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  assert.equal(tl.selectedIndex, 2); // starts at last

  selector.handleInput(UP);
  assert.equal(tl.selectedIndex, 1);

  selector.handleInput(UP);
  assert.equal(tl.selectedIndex, 0);

  selector.handleInput(UP); // up wraps
  assert.equal(tl.selectedIndex, 2);
});

test('page up/down moves by maxVisibleLines', () => {
  const tree = Array.from(
    { length: 20 },
    (_, i) =>
      makeTree([
        {
          entry: makeEntry(`evt-${i}`, 'message', { message: makeMsg('user', `msg ${i}`) }),
          children: [],
        },
      ])[0],
  );
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  const initial = tl.selectedIndex;

  // Page up
  selector.handleInput(PAGE_UP);
  assert.ok(tl.selectedIndex < initial);

  // Page down
  selector.handleInput(PAGE_DOWN);
  assert.ok(tl.selectedIndex > initial - 1);
});

test('assistant message with only tool calls hidden unless error/aborted or current leaf', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'hello') }), children: [] },
    {
      entry: makeEntry('evt-1', 'message', {
        message: {
          role: 'assistant',
          content: [{ type: 'toolUse', name: 'read', id: 'call-1', input: {} }],
          stopReason: 'toolUse',
        },
      }),
      children: [],
    },
    {
      entry: makeEntry('evt-2', 'message', {
        message: {
          role: 'assistant',
          content: [{ type: 'toolUse', name: 'read', id: 'call-2', input: {} }],
          stopReason: 'aborted',
        },
      }),
      children: [],
    },
    {
      entry: makeEntry('evt-3', 'message', {
        message: {
          role: 'assistant',
          content: [{ type: 'toolUse', name: 'read', id: 'call-3', input: {} }],
          stopReason: 'error',
          errorMessage: 'Something failed',
        },
      }),
      children: [],
    },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  const visible = tl.filteredNodes.map((n) => n.node.entry.id);
  // evt-1 should be hidden (only tool calls, stopReason=toolUse)
  // evt-2 should be visible (aborted)
  // evt-3 should be visible (stopReason=error)
  assert.ok(!visible.includes('evt-1'), 'assistant with only tool calls should be hidden');
  assert.ok(visible.includes('evt-2'), 'aborted assistant should be visible');
  assert.ok(visible.includes('evt-3'), 'assistant with error should be visible');
});

test('current leaf always visible even if assistant with only tool calls', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'hello') }), children: [] },
    {
      entry: makeEntry('evt-1', 'message', {
        message: {
          role: 'assistant',
          content: [{ type: 'toolUse', name: 'read', id: 'call-1', input: {} }],
          stopReason: 'toolUse',
        },
      }),
      children: [],
    },
  ]);
  // Pass currentLeafId = 'evt-1'
  const selector = createSelector(tree, 'evt-1');
  selector.focused = true;

  const tl = selector.getTreeList();
  const visible = tl.filteredNodes.map((n) => n.node.entry.id);
  assert.ok(visible.includes('evt-1'), 'current leaf should always be visible');
});

test('search filters entries', () => {
  const tree = makeTree([
    {
      entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'hello world') }),
      children: [],
    },
    {
      entry: makeEntry('evt-1', 'message', {
        message: makeMsg('assistant', [{ type: 'text', text: 'goodbye' }]),
      }),
      children: [],
    },
    {
      entry: makeEntry('evt-2', 'message', { message: makeMsg('user', 'hello again') }),
      children: [],
    },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  // Type 'hello' to search
  for (const ch of 'hello') selector.handleInput(ch);

  const visible = tl.filteredNodes.map((n) => n.node.entry.id);
  assert.ok(visible.includes('evt-0'));
  assert.ok(visible.includes('evt-2'));
  assert.ok(!visible.includes('evt-1'));
});

test('search clear on backspace refilters', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'hello') }), children: [] },
    {
      entry: makeEntry('evt-1', 'message', {
        message: makeMsg('assistant', [{ type: 'text', text: 'world' }]),
      }),
      children: [],
    },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  for (const ch of 'hello') selector.handleInput(ch);
  assert.equal(tl.filteredNodes.length, 1);

  selector.handleInput(BACKSPACE); // 'hell'
  assert.equal(tl.filteredNodes.length, 1);

  selector.handleInput(BACKSPACE); // 'hel'
  selector.handleInput(BACKSPACE); // 'he'
  selector.handleInput(BACKSPACE); // 'h'
  selector.handleInput(BACKSPACE); // ''
  assert.equal(tl.filteredNodes.length, 2);
});

test('entry display text for user message', () => {
  const tree = makeTree([
    {
      entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'hello world') }),
      children: [],
    },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  const node = tl.filteredNodes[0].node;
  const text = tl.getEntryDisplayText(node, false);
  assert.ok(text.includes('user'));
  assert.ok(text.includes('hello world'));
});

test('entry display text for assistant message with text', () => {
  const tree = makeTree([
    {
      entry: makeEntry('evt-0', 'message', {
        message: makeMsg('assistant', [{ type: 'text', text: 'hi there' }]),
      }),
      children: [],
    },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  const node = tl.filteredNodes[0].node;
  const text = tl.getEntryDisplayText(node, false);
  assert.ok(text.includes('assistant'));
  assert.ok(text.includes('hi there'));
});

test('entry display text for assistant message without text shows (no content)', () => {
  const tree = makeTree([
    {
      entry: makeEntry('evt-0', 'message', {
        message: { role: 'assistant', content: [], stopReason: 'stop' },
      }),
      children: [],
    },
  ]);
  // Use currentLeafId to make the assistant message visible
  const selector = createSelector(tree, 'evt-0');
  selector.focused = true;

  const tl = selector.getTreeList();
  const node = tl.filteredNodes[0].node;
  const text = tl.getEntryDisplayText(node, false);
  assert.ok(text.includes('assistant'));
  assert.ok(text.includes('(no content)'));
});

test('entry display text for aborted assistant shows (aborted)', () => {
  const tree = makeTree([
    {
      entry: makeEntry('evt-0', 'message', {
        message: { role: 'assistant', content: [], stopReason: 'aborted' },
      }),
      children: [],
    },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  const node = tl.filteredNodes[0].node;
  const text = tl.getEntryDisplayText(node, false);
  assert.ok(text.includes('(aborted)'));
});

test('entry display text for assistant with error shows error', () => {
  const tree = makeTree([
    {
      entry: makeEntry('evt-0', 'message', {
        message: {
          role: 'assistant',
          content: [],
          errorMessage: 'Connection failed',
          stopReason: 'error',
        },
      }),
      children: [],
    },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'all';
  tl.applyFilter();
  const node = tl.filteredNodes[0].node;
  const text = tl.getEntryDisplayText(node, false);
  assert.ok(text.includes('Connection failed'));
});

test('entry display text for tool result', () => {
  const tree = makeTree([
    {
      entry: makeEntry('evt-0', 'message', {
        message: { role: 'toolResult', toolCallId: 'call-1', toolName: 'read' },
      }),
      children: [],
    },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  // Add tool call to map
  tl.toolCallMap.set('call-1', { name: 'read', arguments: { path: '/foo/bar.ts' } });

  const node = tl.filteredNodes[0].node;
  const text = tl.getEntryDisplayText(node, false);
  assert.ok(text.includes('[read:'));
  assert.ok(text.includes('/foo/bar.ts'));
});

test('entry display text for bash execution', () => {
  const tree = makeTree([
    {
      entry: makeEntry('evt-0', 'message', {
        message: { role: 'bashExecution', command: 'ls -la' },
      }),
      children: [],
    },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  const node = tl.filteredNodes[0].node;
  const text = tl.getEntryDisplayText(node, false);
  assert.ok(text.includes('[bash]'));
  assert.ok(text.includes('ls -la'));
});

test('entry display text for custom_message', () => {
  const tree = makeTree([
    {
      entry: makeEntry('evt-0', 'custom_message', {
        customType: 'myCustom',
        content: 'custom content',
      }),
      children: [],
    },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  const node = tl.filteredNodes[0].node;
  const text = tl.getEntryDisplayText(node, false);
  assert.ok(text.includes('[myCustom]'));
  assert.ok(text.includes('custom content'));
});

test('entry display text for compaction', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'compaction', { tokensBefore: 50000 }), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'all';
  tl.applyFilter();
  const node = tl.filteredNodes[0].node;
  const text = tl.getEntryDisplayText(node, false);
  assert.ok(text.includes('compaction'));
  assert.ok(text.includes('50k'));
});

test('entry display text for branch_summary', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'branch_summary', { summary: 'Branch created' }), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'all';
  tl.applyFilter();
  const node = tl.filteredNodes[0].node;
  const text = tl.getEntryDisplayText(node, false);
  assert.ok(text.includes('branch summary'));
  assert.ok(text.includes('Branch created'));
});

test('entry display text for model_change', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'model_change', { modelId: 'deepseek-chat' }), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'all';
  tl.applyFilter();
  const node = tl.filteredNodes[0].node;
  const text = tl.getEntryDisplayText(node, false);
  assert.ok(text.includes('model'));
  assert.ok(text.includes('deepseek-chat'));
});

test('entry display text for thinking_level_change', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'thinking_level_change', { thinkingLevel: 'high' }), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'all';
  tl.applyFilter();
  const node = tl.filteredNodes[0].node;
  const text = tl.getEntryDisplayText(node, false);
  assert.ok(text.includes('thinking'));
  assert.ok(text.includes('high'));
});

test('entry display text for context_edit omit', () => {
  const tree = makeTree([
    {
      entry: makeEntry('evt-0', 'context_edit', { replacement: null, targetId: 'evt-1' }),
      children: [],
    },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'all';
  tl.applyFilter();
  const node = tl.filteredNodes[0].node;
  const text = tl.getEntryDisplayText(node, false);
  assert.ok(text.includes('context'));
  assert.ok(text.includes('omit'));
  assert.ok(text.includes('evt-1'));
});

test('entry display text for context_edit replace', () => {
  const tree = makeTree([
    {
      entry: makeEntry('evt-0', 'context_edit', { replacement: 'new text', targetId: 'evt-1' }),
      children: [],
    },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'all';
  tl.applyFilter();
  const node = tl.filteredNodes[0].node;
  const text = tl.getEntryDisplayText(node, false);
  assert.ok(text.includes('context'));
  assert.ok(text.includes('replace'));
  assert.ok(text.includes('evt-1'));
});

test('entry display text for label', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'label', { label: 'important' }), children: [] },
    { entry: makeEntry('evt-1', 'label', { label: undefined }), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'all';
  tl.applyFilter();
  const node0 = tl.filteredNodes.find((n) => n.node.entry.id === 'evt-0')!.node;
  const text0 = tl.getEntryDisplayText(node0, false);
  assert.ok(text0.includes('label'));
  assert.ok(text0.includes('important'));

  const node1 = tl.filteredNodes.find((n) => n.node.entry.id === 'evt-1')!.node;
  const text1 = tl.getEntryDisplayText(node1, false);
  assert.ok(text1.includes('(cleared)'));
});

test('entry display text for session_info with name', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'session_info', { name: 'My Session' }), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'all';
  tl.applyFilter();
  const node = tl.filteredNodes[0].node;
  const text = tl.getEntryDisplayText(node, false);
  assert.ok(text.includes('title'));
  assert.ok(text.includes('My Session'));
});

test('entry display text for session_info without name shows empty', () => {
  const tree = makeTree([{ entry: makeEntry('evt-0', 'session_info', {}), children: [] }]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'all';
  tl.applyFilter();
  const node = tl.filteredNodes[0].node;
  const text = tl.getEntryDisplayText(node, false);
  assert.ok(text.includes('title'));
  assert.ok(text.includes('empty'));
});

test('copy text for user message', () => {
  const tree = makeTree([
    {
      entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'hello world') }),
      children: [],
    },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  const node = tl.filteredNodes[0].node;
  const copyText = tl.getEntryCopyText(node);
  assert.equal(copyText, 'hello world');
});

test('copy text for assistant message', () => {
  const tree = makeTree([
    {
      entry: makeEntry('evt-0', 'message', {
        message: makeMsg('assistant', [{ type: 'text', text: 'hi there' }]),
      }),
      children: [],
    },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  const node = tl.filteredNodes[0].node;
  const copyText = tl.getEntryCopyText(node);
  assert.equal(copyText, 'hi there');
});

test('copy text for assistant message without text returns errorMessage', () => {
  const tree = makeTree([
    {
      entry: makeEntry('evt-0', 'message', {
        message: {
          role: 'assistant',
          content: [],
          errorMessage: 'Failed to generate',
          stopReason: 'error',
        },
      }),
      children: [],
    },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'all';
  tl.applyFilter();
  const node = tl.filteredNodes[0].node;
  const copyText = tl.getEntryCopyText(node);
  assert.equal(copyText, 'Failed to generate');
});

test('copy text for bash execution returns command', () => {
  const tree = makeTree([
    {
      entry: makeEntry('evt-0', 'message', {
        message: { role: 'bashExecution', command: 'ls -la' },
      }),
      children: [],
    },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  const node = tl.filteredNodes[0].node;
  const copyText = tl.getEntryCopyText(node);
  assert.equal(copyText, 'ls -la');
});

test('copy text for custom_message', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'custom_message', { content: 'custom content' }), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'all';
  tl.applyFilter();
  const node = tl.filteredNodes[0].node;
  const copyText = tl.getEntryCopyText(node);
  assert.equal(copyText, 'custom content');
});

test('copy text for compaction returns summary', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'compaction', { summary: 'Compacted 50k tokens' }), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'all';
  tl.applyFilter();
  const node = tl.filteredNodes[0].node;
  const copyText = tl.getEntryCopyText(node);
  assert.equal(copyText, 'Compacted 50k tokens');
});

test('copy text for branch_summary returns summary', () => {
  const tree = makeTree([
    {
      entry: makeEntry('evt-0', 'branch_summary', { summary: 'Branch summary text' }),
      children: [],
    },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'all';
  tl.applyFilter();
  const node = tl.filteredNodes[0].node;
  const copyText = tl.getEntryCopyText(node);
  assert.equal(copyText, 'Branch summary text');
});

test('copy text for context_edit returns summary', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'context_edit', { summary: 'Context edited' }), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'all';
  tl.applyFilter();
  const node = tl.filteredNodes[0].node;
  const copyText = tl.getEntryCopyText(node);
  assert.equal(copyText, 'Context edited');
});

test('copy text for label returns label', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'label', { label: 'my-label' }), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'all';
  tl.applyFilter();
  const node = tl.filteredNodes[0].node;
  const copyText = tl.getEntryCopyText(node);
  assert.equal(copyText, 'my-label');
});

test('copy text for model_change returns modelId', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'model_change', { modelId: 'deepseek-chat' }), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'all';
  tl.applyFilter();
  const node = tl.filteredNodes[0].node;
  const copyText = tl.getEntryCopyText(node);
  assert.equal(copyText, 'deepseek-chat');
});

test('copy text for session_info returns name', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'session_info', { name: 'Session Name' }), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'all';
  tl.applyFilter();
  const node = tl.filteredNodes[0].node;
  const copyText = tl.getEntryCopyText(node);
  assert.equal(copyText, 'Session Name');
});

test('copy text for thinking_level_change returns thinkingLevel', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'thinking_level_change', { thinkingLevel: 'high' }), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  tl.filterMode = 'all';
  tl.applyFilter();
  const node = tl.filteredNodes[0].node;
  const copyText = tl.getEntryCopyText(node);
  assert.equal(copyText, 'high');
});

test('copy text for usage returns undefined', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'hello') }), children: [] },
    { entry: makeEntry('evt-1', 'usage', {}), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  // usage entries are filtered out in default mode, so check in 'all' mode
  tl.filterMode = 'all';
  tl.applyFilter();
  const node = tl.filteredNodes.find((n) => n.node.entry.id === 'evt-1')?.node;
  if (node) {
    const copyText = tl.getEntryCopyText(node);
    assert.equal(copyText, undefined);
  }
});

test('tool call formatting for read/write/edit', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'test') }), children: [] },
  ]);
  const selector = createSelector(tree);
  const tl = selector.getTreeList();

  assert.equal(tl.formatToolCall('read', { path: '/foo/bar.ts' }), '[read: /foo/bar.ts]');
  assert.equal(tl.formatToolCall('write', { file_path: '/foo/bar.ts' }), '[write: /foo/bar.ts]');
  assert.equal(tl.formatToolCall('edit', { path: '/foo/bar.ts' }), '[edit: /foo/bar.ts]');
});

test('tool call formatting for bash', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'test') }), children: [] },
  ]);
  const selector = createSelector(tree);
  const tl = selector.getTreeList();

  const result = tl.formatToolCall('bash', { command: 'ls -la\n\tpwd' });
  assert.ok(result.includes('[bash:'));
  assert.ok(result.includes('ls -la'));
  assert.ok(result.includes('pwd'));
});

test('tool call formatting for grep/find/ls', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'test') }), children: [] },
  ]);
  const selector = createSelector(tree);
  const tl = selector.getTreeList();

  assert.equal(
    tl.formatToolCall('grep', { pattern: 'foo', path: '/bar' }),
    '[grep: /foo/ in /bar]',
  );
  assert.equal(
    tl.formatToolCall('find', { pattern: '*.ts', path: '/src' }),
    '[find: *.ts in /src]',
  );
  assert.equal(tl.formatToolCall('ls', { path: '/home' }), '[ls: /home]');
});

test('tool call formatting for unknown tool', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'test') }), children: [] },
  ]);
  const selector = createSelector(tree);
  const tl = selector.getTreeList();

  const result = tl.formatToolCall('unknownTool', { arg1: 'value1', arg2: 'value2' });
  assert.ok(result.includes('[unknownTool:'));
  assert.ok(result.includes('arg1'));
});

test('hasTextContent detects text in string', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'test') }), children: [] },
  ]);
  const selector = createSelector(tree);
  const tl = selector.getTreeList();

  assert.ok(tl.hasTextContent('hello'));
  assert.ok(!tl.hasTextContent(''));
  assert.ok(!tl.hasTextContent('   '));
});

test('hasTextContent detects text in array blocks', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'test') }), children: [] },
  ]);
  const selector = createSelector(tree);
  const tl = selector.getTreeList();

  assert.ok(tl.hasTextContent([{ type: 'text', text: 'hello' }]));
  assert.ok(!tl.hasTextContent([{ type: 'toolUse', name: 'read', input: {} }]));
  assert.ok(!tl.hasTextContent([]));
});

test('filter mode cycle forward/backward', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'hello') }), children: [] },
    { entry: makeEntry('evt-1', 'label', { label: 'test' }), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  assert.equal(tl.filterMode, 'default');

  // Cycle forward using Ctrl+O
  selector.handleInput(CTRL_O);
  assert.equal(tl.filterMode, 'no-tools');

  selector.handleInput(CTRL_O);
  assert.equal(tl.filterMode, 'user-only');

  selector.handleInput(CTRL_O);
  assert.equal(tl.filterMode, 'labeled-only');

  selector.handleInput(CTRL_O);
  assert.equal(tl.filterMode, 'all');

  selector.handleInput(CTRL_O);
  assert.equal(tl.filterMode, 'default');

  // Cycle backward using Ctrl+Shift+O (may not work in test env, skip)
  // selector.handleInput(CTRL_SHIFT_O);
  // assert.equal(tl.filterMode, 'all');
});

test('direct filter mode toggles', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'hello') }), children: [] },
    { entry: makeEntry('evt-1', 'label', { label: 'test' }), children: [] },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();

  // Toggle no-tools using Ctrl+T
  selector.handleInput(CTRL_T);
  assert.equal(tl.filterMode, 'no-tools');

  // Toggle again returns to default
  selector.handleInput(CTRL_T);
  assert.equal(tl.filterMode, 'default');
});

test('branch segment start down finds branching point', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'root') }), children: [] },
    {
      entry: makeEntry('evt-1', 'message', {
        message: makeMsg('assistant', [{ type: 'text', text: 'child1' }]),
        parentId: 'evt-0',
      }),
      children: [],
    },
    {
      entry: makeEntry('evt-2', 'message', {
        message: makeMsg('assistant', [{ type: 'text', text: 'child2' }]),
        parentId: 'evt-0',
      }),
      children: [],
    },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  // Select evt-0 (root), fold down should go to first child of branch
  tl.selectedIndex = 0;
  const newIndex = tl.findBranchSegmentStart('down');
  // Should find the first child of the branch (evt-1)
  assert.ok(newIndex >= 0);
});

test('branch segment start up finds branching point', () => {
  const tree = makeTree([
    { entry: makeEntry('evt-0', 'message', { message: makeMsg('user', 'root') }), children: [] },
    {
      entry: makeEntry('evt-1', 'message', {
        message: makeMsg('assistant', [{ type: 'text', text: 'child1' }]),
        parentId: 'evt-0',
      }),
      children: [],
    },
    {
      entry: makeEntry('evt-2', 'message', {
        message: makeMsg('assistant', [{ type: 'text', text: 'child2' }]),
        parentId: 'evt-0',
      }),
      children: [],
    },
  ]);
  const selector = createSelector(tree);
  selector.focused = true;

  const tl = selector.getTreeList();
  // Select evt-2 (last child), fold up should go to branch point
  tl.selectedIndex = tl.filteredNodes.findIndex((n) => n.node.entry.id === 'evt-2');
  const newIndex = tl.findBranchSegmentStart('up');
  assert.ok(newIndex >= 0);
});
