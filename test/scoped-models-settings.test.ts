import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  readUiSettings,
  patchUiSettings,
  uiSettingsPath,
  writeUiSettings,
} from '../src/interactive-mode/settings-store.ts';
import { getAppKeybindings } from '../src/interactive-mode/keybindings.ts';
import { ScopedModelsSelectorComponent } from '../src/interactive-mode/components/scoped-models-selector.ts';

/**
 * Regression tests for the scoped-model selection round-trip.
 *
 * Two bugs shipped here in sequence: the save key was bound to ctrl+enter,
 * which most terminals never deliver (only a bare Enter arrives), so a
 * selection could never be persisted; and `readUiSettings` kept a field
 * whitelist that did not know about `scopedModelIds`, so even a file that held
 * the array returned undefined and every restart came back as "all enabled".
 */

const tempDir = async (): Promise<string> => await mkdtemp(join(tmpdir(), 'dspi-scoped-'));

test('the save key is reachable on a terminal that only reports plain keys', () => {
  const kb = getAppKeybindings();
  // ctrl+enter is unreachable on most terminals; ctrl+s matches app.thinking.save.
  assert.deepEqual(kb.getKeys('app.models.save'), ['ctrl+s']);
  // The component's own dispatch must recognise it.
  const component = new ScopedModelsSelectorComponent(
    { allModels: [], enabledModelIds: null },
    { onChange: () => {}, onPersist: () => {}, onCancel: () => {} },
  );
  const seen: unknown[] = [];
  (component as unknown as { callbacks: { onPersist: (v: unknown) => void } }).callbacks.onPersist =
    (value) => seen.push(value);
  component.handleInput('\x13'); // ctrl+s
  assert.ok(seen.length > 0, 'ctrl+s did not reach onPersist');
});

test('a saved scoped selection survives a read-back', async () => {
  const dir = await tempDir();
  try {
    const ids = ['deepseek-official/deepseek-chat', 'deepseek-official/deepseek-coder'];
    await patchUiSettings({ scopedModelIds: ids }, dir);
    assert.deepEqual(readUiSettings(dir).scopedModelIds, ids);
    // null (all enabled) round-trips too — it is a real value, not an absence.
    await patchUiSettings({ scopedModelIds: null }, dir);
    assert.equal(readUiSettings(dir).scopedModelIds, null);
    // An explicit array narrows the cycle again.
    await patchUiSettings({ scopedModelIds: ['only/one'] }, dir);
    assert.deepEqual(readUiSettings(dir).scopedModelIds, ['only/one']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('patching keeps fields the whitelist does not know about', async () => {
  const dir = await tempDir();
  try {
    await writeFile(
      uiSettingsPath(dir),
      JSON.stringify({ confirmExit: true, someFutureSetting: { keep: true } }),
    );
    await patchUiSettings({ scopedModelIds: ['a/b'] }, dir);
    const back = JSON.parse(await readFile(uiSettingsPath(dir), 'utf8'));
    assert.deepEqual(back.scopedModelIds, ['a/b']);
    assert.equal(back.someFutureSetting.keep, true, 'an unknown field was clobbered');
    assert.equal(back.confirmExit, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a malformed or absent settings file still yields the all-enabled default', async () => {
  const dir = await tempDir();
  try {
    assert.deepEqual(readUiSettings(dir), { confirmExit: false, mermaidMode: 'streaming' });
    await writeFile(uiSettingsPath(dir), 'not json');
    assert.equal(readUiSettings(dir).scopedModelIds, undefined);
    await writeFile(uiSettingsPath(dir), JSON.stringify({ scopedModelIds: [1, 2] }));
    assert.equal(readUiSettings(dir).scopedModelIds, undefined, 'non-string ids must be ignored');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a full write through the typed settings still persists the selection', async () => {
  const dir = await tempDir();
  try {
    await writeUiSettings(
      { confirmExit: false, mermaidMode: 'final', scopedModelIds: ['x/y'] } as never,
      dir,
    );
    assert.deepEqual(readUiSettings(dir).scopedModelIds, ['x/y']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
