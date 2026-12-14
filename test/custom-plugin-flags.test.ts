import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadCustomPlugins } from '../src/runtime/custom-deferred.ts';

/**
 * Regression tests for the opt-in flags a custom plugin entry may carry.
 *
 * `loadCustomPlugins` is the only door between `custom-plugins.json` and
 * `activateCustomPlugins`, and it is an explicit object literal: a field it
 * forgets to copy is silently dropped, because every field on
 * `CustomPluginEntry` is optional so TypeScript has nothing to complain about.
 * That is exactly how `hooks` was lost — the interface declared it,
 * `activateCustomPlugins` consumed it, `docs/HOOKS.md` documented it, and the
 * loader never put it on the entry, so `"hooks": true` did nothing at all.
 */

const tempDir = async (): Promise<string> => await mkdtemp(join(tmpdir(), 'dspi-plugin-flags-'));

/** Write one config file and read it back through the loader. */
async function load(entries: unknown[], dir: string) {
  const path = join(dir, 'custom-plugins.json');
  await writeFile(path, JSON.stringify(entries));
  return await loadCustomPlugins(path);
}

test('an entry with "hooks": true reaches the activator with that flag set', async () => {
  const dir = await tempDir();
  try {
    const plugins = await load(
      [
        {
          id: 'my-plugin',
          name: '@myorg/my-plugin',
          enabled: true,
          hooks: true,
        },
      ],
      dir,
    );
    // This is the value `activateCustomPlugins` tests before handing the hook
    // host over: if the loader drops it, the host is never passed and the
    // manifest the plugin declares is never wired.
    assert.equal(plugins[0]?.hooks, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('an entry with "ui": true reaches the activator with that flag set', async () => {
  const dir = await tempDir();
  try {
    const plugins = await load(
      [{ id: 'ui-plugin', name: '@myorg/ui-plugin', enabled: true, ui: true }],
      dir,
    );
    assert.equal(plugins[0]?.ui, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('an entry that opts into neither keeps both flags false, not undefined', async () => {
  const dir = await tempDir();
  try {
    const plugins = await load([{ id: 'plain', name: '@myorg/plain', enabled: true }], dir);
    assert.equal(plugins[0]?.hooks, false);
    assert.equal(plugins[0]?.ui, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('an entry with "hooks": "yes" is not an opt-in, only the boolean true is', async () => {
  const dir = await tempDir();
  try {
    const plugins = await load(
      [{ id: 'loose', name: '@myorg/loose', enabled: true, hooks: 'yes' }],
      dir,
    );
    // A string must not pass for consent to hand a plugin the whole extension
    // surface — the flag is normalized to a boolean at the boundary.
    assert.equal(plugins[0]?.hooks, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a disabled entry never reaches the activator, flags or not', async () => {
  const dir = await tempDir();
  try {
    const plugins = await load(
      [{ id: 'off', name: '@myorg/off', enabled: false, hooks: true, ui: true }],
      dir,
    );
    assert.deepEqual(plugins, []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the config and inject fields survive the loader unchanged', async () => {
  const dir = await tempDir();
  try {
    const plugins = await load(
      [
        {
          id: 'configured',
          name: '@myorg/configured',
          enabled: true,
          hooks: true,
          config: { intervalMs: 5_000 },
          inject: ['shell'],
        },
      ],
      dir,
    );
    assert.deepEqual(plugins[0]?.config, { intervalMs: 5_000 });
    assert.deepEqual(plugins[0]?.inject, ['shell']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
