import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  KeybindingsManager,
  getAppKeybindings,
  keybindingsConfigPath,
  migrateKeybindingsConfig,
} from '../src/interactive-mode/keybindings.ts';

let tempHome: string | undefined;
let previousXdg: string | undefined;

afterEach(async () => {
  if (tempHome !== undefined) {
    await rm(tempHome, { recursive: true, force: true });
    tempHome = undefined;
  }
  if (previousXdg === undefined) delete process.env.XDG_CONFIG_HOME;
  else process.env.XDG_CONFIG_HOME = previousXdg;
  previousXdg = undefined;
  vi.restoreAllMocks();
});

async function useTempConfigDir(): Promise<string> {
  tempHome = await mkdtemp(join(tmpdir(), 'dspi-keybindings-'));
  previousXdg = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = tempHome;
  return tempHome;
}

describe('migrateKeybindingsConfig', () => {
  it('renames legacy binding names', () => {
    const result = migrateKeybindingsConfig({ interrupt: 'escape', clear: 'ctrl+c' });
    expect(result.config).toEqual({ 'app.interrupt': 'escape', 'app.clear': 'ctrl+c' });
    expect(result.migrated).toBe(true);
  });

  it('passes modern names through unchanged', () => {
    const result = migrateKeybindingsConfig({ 'app.interrupt': 'escape' });
    expect(result.config).toEqual({ 'app.interrupt': 'escape' });
    expect(result.migrated).toBe(false);
  });

  it('drops the legacy name when both old and new exist, keeping the new value', () => {
    const result = migrateKeybindingsConfig({
      interrupt: 'escape',
      'app.interrupt': 'ctrl+q',
    });
    expect(result.config).toEqual({ 'app.interrupt': 'ctrl+q' });
    expect(result.migrated).toBe(true);
  });

  it('keeps unknown keys as-is', () => {
    const result = migrateKeybindingsConfig({ 'custom.action': 'ctrl+j' });
    expect(result.config).toEqual({ 'custom.action': 'ctrl+j' });
    expect(result.migrated).toBe(false);
  });
});

describe('keybindingsConfigPath', () => {
  it('joins an explicit config dir', () => {
    expect(keybindingsConfigPath('/some/dir')).toBe(join('/some/dir', 'keybindings.json'));
  });

  it('falls back to XDG_CONFIG_HOME/dspi', async () => {
    const dir = await useTempConfigDir();
    expect(keybindingsConfigPath()).toBe(join(dir, 'dspi', 'keybindings.json'));
  });
});

describe('KeybindingsManager.loadFromFile', () => {
  it('returns empty bindings when the file is missing', async () => {
    const dir = await useTempConfigDir();
    expect(KeybindingsManager.loadFromFile(join(dir, 'absent.json'))).toEqual({});
  });

  it('returns empty bindings for malformed JSON', async () => {
    const dir = await useTempConfigDir();
    const path = join(dir, 'bad.json');
    await writeFile(path, '{not json');
    expect(KeybindingsManager.loadFromFile(path)).toEqual({});
  });

  it('returns empty bindings for non-object documents', async () => {
    const dir = await useTempConfigDir();
    for (const body of ['null', '42', '"str"', '[]']) {
      const path = join(dir, `doc-${body.length}.json`);
      await writeFile(path, body);
      expect(KeybindingsManager.loadFromFile(path)).toEqual({});
    }
  });

  it('migrates legacy names and filters invalid entries', async () => {
    const dir = await useTempConfigDir();
    const path = join(dir, 'config.json');
    await writeFile(
      path,
      JSON.stringify({
        $schema: 'https://example.com/schema',
        interrupt: 'escape',
        'app.tools.expand': ['ctrl+o', 'ctrl+p'],
        'app.model.select': { not: 'a key' },
      })
    );
    expect(KeybindingsManager.loadFromFile(path)).toEqual({
      'app.interrupt': 'escape',
      'app.tools.expand': ['ctrl+o', 'ctrl+p'],
    });
  });
});

describe('KeybindingsManager instance behavior', () => {
  it('create reads the config file from the given dir', async () => {
    const dir = await useTempConfigDir();
    await writeFile(join(dir, 'keybindings.json'), JSON.stringify({ interrupt: 'ctrl+q' }));
    const manager = KeybindingsManager.create(dir);
    expect(manager.getEffectiveConfig()['app.interrupt']).toBe('ctrl+q');
  });

  it('reload picks up a rewritten config file', async () => {
    const dir = await useTempConfigDir();
    const path = join(dir, 'keybindings.json');
    await writeFile(path, JSON.stringify({ interrupt: 'ctrl+q' }));
    const manager = KeybindingsManager.create(dir);
    expect(manager.getEffectiveConfig()['app.interrupt']).toBe('ctrl+q');

    await writeFile(path, JSON.stringify({ interrupt: 'ctrl+w' }));
    manager.reload();
    expect(manager.getEffectiveConfig()['app.interrupt']).toBe('ctrl+w');
  });

  it('getAppKeybindings is a process-wide singleton', () => {
    expect(getAppKeybindings()).toBe(getAppKeybindings());
    expect(getAppKeybindings()).toBeInstanceOf(KeybindingsManager);
  });

  // [NOT TESTABLE HERE: startWatching()/dispose() rely on fs.watchFile polling
  // (multi-second interval) — a deterministic test needs injected polling or
  // fake fs timers, which the module does not expose. The watch path is
  // exercised implicitly by the TUI session in manual runs.]
});
