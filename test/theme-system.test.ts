import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TUI } from '@earendil-works/pi-tui';
import {
  ThemeController,
  initTheme,
  readThemeSetting,
  resolveTerminalScheme,
  theme,
  writeThemeSetting,
} from '../src/interactive-mode/theme/theme.ts';

/** A TUI stand-in that answers the color query with `colors` (or rejects). */
function fakeTui(colors: unknown): TUI {
  return {
    queryTerminalColors: async () => {
      if (colors instanceof Error) throw colors;
      return colors;
    },
  } as unknown as TUI;
}

function withTempConfig(fn: () => Promise<void> | void): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'dspi-theme-system-'));
  const originalEnv = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = dir;
  return Promise.resolve(fn()).finally(() => {
    process.env.XDG_CONFIG_HOME = originalEnv;
  });
}

function controllerFor(colors: unknown): ThemeController {
  return new ThemeController(fakeTui(colors), {
    getSettingsManager: () => ({ getThemeSetting: () => 'system' }),
    showError: () => {},
    onChanged: () => {},
    initialThemeSetting: 'system',
  });
}

// ── the pure rule ────────────────────────────────────────────────────────

test('a bright terminal background resolves to the light palette', () => {
  assert.equal(resolveTerminalScheme({ background: { r: 255, g: 255, b: 255 } }), 'light');
  assert.equal(resolveTerminalScheme({ background: { r: 220, g: 210, b: 200 } }), 'light');
});

test('a dark or mid background keeps the dark default palette', () => {
  assert.equal(resolveTerminalScheme({ background: { r: 0, g: 0, b: 0 } }), 'default');
  // The boundary is luminance 0.5 — channel 127.5 — so 127 is still "dark"
  // and 128 already counts as bright. Only one side needs to be pinned.
  assert.equal(resolveTerminalScheme({ background: { r: 127, g: 127, b: 127 } }), 'default');
});

test('a terminal that reports no background keeps the dark default', () => {
  assert.equal(resolveTerminalScheme(undefined), 'default');
  assert.equal(resolveTerminalScheme({}), 'default');
  assert.equal(resolveTerminalScheme({ foreground: { r: 255, g: 255, b: 255 } }), 'default');
});

// ── the controller ───────────────────────────────────────────────────────

test('applying a terminal scheme switches the palette and keeps the setting', async () => {
  await withTempConfig(async () => {
    writeThemeSetting('system');
    initTheme('default');
    // toolOutput differs per palette (#c8c8c8 dark vs #333333 light) — the
    // accent token is deliberately the same in both, so it proves nothing.
    const darkOutput = theme.fg('toolOutput', 'x');

    const controller = controllerFor({ background: { r: 255, g: 255, b: 255 } });
    assert.equal(await controller.applyTerminalScheme(), 'light');

    // The rendered token must actually be the light palette's.
    assert.notEqual(theme.fg('toolOutput', 'x'), darkOutput);
    // 'system' is an instruction, not a palette: applying must not freeze it.
    assert.equal(readThemeSetting(), 'system');
  });
});

test('applying a dark terminal keeps the dark palette', async () => {
  await withTempConfig(async () => {
    writeThemeSetting('system');
    initTheme('light');
    const lightOutput = theme.fg('toolOutput', 'x');

    const controller = controllerFor({ background: { r: 12, g: 12, b: 12 } });
    assert.equal(await controller.applyTerminalScheme(), 'default');
    assert.notEqual(theme.fg('toolOutput', 'x'), lightOutput);
    assert.equal(readThemeSetting(), 'system');
  });
});

test('a terminal that cannot answer resolves to the dark default, never rejects', async () => {
  await withTempConfig(async () => {
    writeThemeSetting('system');
    const controller = controllerFor(new Error('OSC 11 timed out'));
    assert.equal(await controller.applyTerminalScheme(), 'default');
    assert.equal(await controller.waitForTerminalColors(), undefined);
  });
});
