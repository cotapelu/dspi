import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DEFAULT_UI_SETTINGS,
  readUiSettings,
  uiSettingsPath,
  writeUiSettings,
} from '../src/interactive-mode/settings-store.ts';

test('preferences round-trip through a fresh read', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dspi-ui-settings-'));
  try {
    await writeUiSettings({ confirmExit: true, mermaidMode: 'streaming' }, dir);
    assert.deepEqual(readUiSettings(dir), { confirmExit: true, mermaidMode: 'streaming' });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('missing or malformed files fall back to the defaults', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dspi-ui-settings-'));
  try {
    assert.deepEqual(readUiSettings(dir), DEFAULT_UI_SETTINGS);
    await writeFile(uiSettingsPath(dir), '{ broken');
    assert.deepEqual(readUiSettings(dir), DEFAULT_UI_SETTINGS);
    await writeFile(uiSettingsPath(dir), JSON.stringify({ confirmExit: 'yes' }));
    assert.deepEqual(readUiSettings(dir), DEFAULT_UI_SETTINGS);
    await writeFile(uiSettingsPath(dir), JSON.stringify({ mermaidMode: 'loud' }));
    assert.deepEqual(readUiSettings(dir), DEFAULT_UI_SETTINGS);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a failed write stays silent and keeps the settings unchanged', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dspi-ui-settings-'));
  try {
    const blocker = join(dir, 'file');
    await writeFile(blocker, '');
    assert.doesNotThrow(() =>
      writeUiSettings({ confirmExit: true, mermaidMode: 'off' }, join(blocker, 'nested')),
    );
    assert.deepEqual(readUiSettings(dir), DEFAULT_UI_SETTINGS);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the loop budget round-trips through a fresh read', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dspi-ui-settings-'));
  try {
    await writeUiSettings(
      {
        confirmExit: true,
        mermaidMode: 'final',
        loopConfig: { maxIterations: 20, maxDurationMs: 300_000, stopOnError: true },
      } as never,
      dir,
    );
    assert.deepEqual(readUiSettings(dir).loopConfig, {
      maxIterations: 20,
      maxDurationMs: 300_000,
      stopOnError: true,
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a loop budget with no limits is not persisted as an empty object', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dspi-ui-settings-'));
  try {
    await writeUiSettings(
      { confirmExit: true, mermaidMode: 'final', loopConfig: {} } as never,
      dir,
    );
    assert.equal(readUiSettings(dir).loopConfig, undefined);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a malformed loop budget keeps only the fields this build understands', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dspi-ui-settings-'));
  try {
    await writeFile(
      uiSettingsPath(dir),
      JSON.stringify({
        confirmExit: true,
        mermaidMode: 'final',
        loopConfig: {
          maxIterations: 'lots',
          maxDurationMs: 60_000,
          stopOnError: 'yes',
          unknown: 1,
        },
      }),
    );
    assert.deepEqual(readUiSettings(dir).loopConfig, { maxDurationMs: 60_000 });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
