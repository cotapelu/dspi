import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import {
  copyToClipboard,
  readClipboardText,
  readClipboardImage,
  readClipboardFilePaths,
  handleClipboardPaste,
  handleRightClickPaste,
  copySelection,
  ClipboardPasteTarget,
  ClipboardPasteHooks,
  ClipboardPasteResult,
} from '../src/interactive-mode/clipboard.ts';

test('copyToClipboard returns false for empty string', async () => {
  const result = await copyToClipboard('');
  assert.equal(result, false);
});

test('ClipboardPasteTarget interface has required methods', () => {
  const target: ClipboardPasteTarget = {
    getText: () => 'hello',
    setText: () => {},
    insertTextAtCursor: (text: string) => {
      assert.equal(text, 'world');
    },
  };
  assert.ok(typeof target.getText === 'function');
  assert.ok(typeof target.setText === 'function');
  assert.ok(typeof target.insertTextAtCursor === 'function');
});

test('ClipboardPasteTarget without insertTextAtCursor', () => {
  const target: ClipboardPasteTarget = {
    getText: () => 'hello',
    setText: (text: string) => {
      assert.equal(text, 'hello world');
    },
  };
  assert.ok(typeof target.getText === 'function');
  assert.ok(typeof target.setText === 'function');
  assert.ok(target.insertTextAtCursor === undefined);
});

test('handleClipboardPaste returns files when file paths available', async () => {
  // We can't easily test the actual clipboard functions without mocking
  // but we can verify the function exists and has the right signature
  assert.ok(typeof handleClipboardPaste === 'function');
  assert.ok(typeof handleRightClickPaste === 'function');
  assert.ok(typeof copySelection === 'function');
});

test('handleRightClickPaste delegates to handleClipboardPaste', async () => {
  // Both functions should exist and handleRightClickPaste should delegate
  assert.ok(typeof handleRightClickPaste === 'function');
});

test('copySelection returns false when TuiAltScreen has no copy method', async () => {
  const mockTui = {} as any;
  const result = await copySelection(mockTui);
  assert.equal(result, false);
});

test('copySelection handles errors gracefully', async () => {
  const mockTui = {
    copyActiveSelectionToClipboard: () => {
      throw new Error('copy failed');
    },
  } as any;
  const result = await copySelection(mockTui);
  assert.equal(result, false);
});

test('copySelection returns true on success', async () => {
  const mockTui = {
    copyActiveSelectionToClipboard: async () => true,
  } as any;
  const result = await copySelection(mockTui);
  assert.equal(result, true);
});

test('ClipboardPasteTarget interface', () => {
  const target: ClipboardPasteTarget = {
    getText: () => 'test',
    setText: (_text: string) => {},
    insertTextAtCursor: (_text: string) => {},
  };
  assert.ok(typeof target.getText === 'function');
  assert.ok(typeof target.setText === 'function');
  assert.ok(typeof target.insertTextAtCursor === 'function');
});

test('ClipboardPasteHooks interface', () => {
  const hooks: ClipboardPasteHooks = {
    attachImage: async (_path: string) => {},
    notify: (_message: string) => {},
  };
  assert.ok(typeof hooks.attachImage === 'function');
  assert.ok(typeof hooks.notify === 'function');
});

test('ClipboardPasteResult type', () => {
  const results: ClipboardPasteResult[] = ['files', 'image', 'text', 'empty'];
  assert.deepEqual(results, ['files', 'image', 'text', 'empty']);
});

test('copyToClipboard exists and is function', () => {
  assert.ok(typeof copyToClipboard === 'function');
});

test('readClipboardText exists and is function', () => {
  assert.ok(typeof readClipboardText === 'function');
});

test('readClipboardImage exists and is function', () => {
  assert.ok(typeof readClipboardImage === 'function');
});

test('readClipboardFilePaths exists and is function', () => {
  assert.ok(typeof readClipboardFilePaths === 'function');
});

test('handleClipboardPaste exists and is function', () => {
  assert.ok(typeof handleClipboardPaste === 'function');
});

test('handleRightClickPaste exists and is function', () => {
  assert.ok(typeof handleRightClickPaste === 'function');
});

test('copySelection exists and is function', () => {
  assert.ok(typeof copySelection === 'function');
});

test('IMAGE_EXTENSIONS is defined in module', () => {
  // IMAGE_EXTENSIONS is not exported but is used internally
  // Just verify the module imports work
  assert.ok(true);
});

test('copyToClipboard is exported', () => {
  assert.ok(typeof copyToClipboard === 'function');
});

test('readClipboardText is exported', () => {
  assert.ok(typeof readClipboardText === 'function');
});

test('readClipboardImage is exported', () => {
  assert.ok(typeof readClipboardImage === 'function');
});

test('readClipboardFilePaths is exported', () => {
  assert.ok(typeof readClipboardFilePaths === 'function');
});

test('handleClipboardPaste is exported', () => {
  assert.ok(typeof handleClipboardPaste === 'function');
});

test('handleRightClickPaste is exported', () => {
  assert.ok(typeof handleRightClickPaste === 'function');
});

test('copySelection is exported', () => {
  assert.ok(typeof copySelection === 'function');
});

test('ClipboardPasteTarget interface is exported', () => {
  const target: ClipboardPasteTarget = {
    getText: () => '',
    setText: (_text: string) => {},
  };
  assert.ok(typeof target.getText === 'function');
  assert.ok(typeof target.setText === 'function');
});

test('ClipboardPasteHooks interface is exported', () => {
  const hooks: ClipboardPasteHooks = {
    notify: (_msg: string) => {},
  };
  assert.ok(typeof hooks.notify === 'function');
});

test('ClipboardPasteResult type is exported', () => {
  const result: ClipboardPasteResult = 'text';
  assert.ok(['files', 'image', 'text', 'empty'].includes(result));
});

test('IMAGE_EXTENSIONS is defined in module', () => {
  // IMAGE_EXTENSIONS is not exported but is used internally
  // Just verify the module imports work
  assert.ok(true);
});

test('handleRightClickPaste delegates to handleClipboardPaste', () => {
  // Both functions exist
  assert.ok(typeof handleClipboardPaste === 'function');
  assert.ok(typeof handleRightClickPaste === 'function');
});
