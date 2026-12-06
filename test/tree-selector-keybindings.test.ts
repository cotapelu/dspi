import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { getKeybindings } from '@earendil-works/pi-tui';
import { TreeSelectorComponent } from '../src/interactive-mode/components/tree-selector.ts';
import { getAppKeybindings } from '../src/interactive-mode/keybindings.ts';

/**
 * Regression tests for the dead app.* keybindings. TreeSelector queried
 * app.tree.* actions through pi-tui's `getKeybindings()`, which only knows
 * TUI bindings — every app action there was a dead key. It now resolves
 * through `getAppKeybindings()`, the manager that carries app actions.
 */
const tree = [
  {
    entry: { id: 'evt-0', type: 'session_info' as const, name: 'root' },
    children: [
      {
        entry: {
          id: 'evt-1',
          type: 'message' as const,
          message: { role: 'user' as const, content: 'hello' },
        },
        children: [],
      },
    ],
  },
];

test('app.tree.* actions resolve only through the app keybindings manager', () => {
  // The dead-key mechanism: pi-tui's manager has no entry for the app action
  // at all, so its matches() can never fire — whatever the terminal sends.
  // That is the manager the tree selector used before the fix.
  assert.deepEqual(getKeybindings().getKeys('app.tree.foldOrUp'), []);
  const keys = getAppKeybindings().getKeys('app.tree.foldOrUp');
  assert.ok(keys.length > 0, 'app.tree.foldOrUp has no bound key');
});

/** CSI 1;5D — the xterm sequence ctrl+left produces on the wire. */
const CTRL_LEFT = '\x1b[1;5D';
/** CSI A — the plain up-arrow sequence (tui.select.up). */
const UP = '\x1b[A';

test('the fold key folds the selected subtree in the tree selector', () => {
  // Entries the default filter shows. The selector takes a FLAT list —
  // the hierarchy comes from `parentId`, exactly as ui-panels builds it (every
  // row carries `children: []`).
  const visibleTree = [
    {
      entry: {
        id: 'evt-0',
        type: 'message' as const,
        message: { role: 'user' as const, content: 'hello' },
      },
      children: [],
    },
    {
      entry: {
        id: 'evt-1',
        type: 'message' as const,
        message: { role: 'assistant' as const, content: [{ type: 'text', text: 'hi' }] },
        parentId: 'evt-0',
      },
      children: [],
    },
  ];
  const selector = new TreeSelectorComponent(visibleTree, null, 30, {
    onSelect: () => {},
    onCancel: () => {},
  });
  selector.focused = true;
  assert.equal(selector.getTreeList().filteredNodes.length, 2, 'root + child start visible');
  // The app.tree.foldOrUp binding is ctrl+left; with the dead manager this key
  // did nothing at all.
  assert.deepEqual(getAppKeybindings().getKeys('app.tree.foldOrUp'), ['ctrl+left', 'alt+left']);
  // Selection starts on the last visible row (the child); fold acts on the
  // current row, so walk up to the root first.
  selector.handleInput(UP);
  assert.equal(selector.getTreeList().selectedIndex, 0);
  selector.handleInput(CTRL_LEFT);
  // Folding the root hides its child.
  assert.equal(
    selector.getTreeList().filteredNodes.length,
    1,
    'the fold key did not fold the subtree',
  );
  assert.ok(selector.getTreeList().foldedNodes.has('evt-0'), 'root was not marked folded');
});
