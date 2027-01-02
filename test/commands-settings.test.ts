import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HANDLED } from '../src/interactive-mode/commands-core.ts';
import type { UIContext } from '../src/interactive-mode/ui-types.ts';
import type { UiSettings } from '../src/interactive-mode/settings-store.ts';

const hoisted = vi.hoisted(() => ({
  selectors: [] as {
    opts: {
      currentTheme: string;
      confirmExit: boolean;
      mermaidMode: string;
      onToggle(key: string, value: boolean): void;
      onSelect(key: string, value: string): void;
    };
    onActivate?: (key: string) => void;
    onCancel?: () => void;
  }[],
}));

vi.mock('../src/interactive-mode/settings-selector.ts', () => ({
  SettingsSelectorComponent: class {
    opts: (typeof hoisted.selectors)[number]['opts'];
    onActivate?: (key: string) => void;
    onCancel?: () => void;
    constructor(_tui: unknown, opts: (typeof hoisted.selectors)[number]['opts']) {
      this.opts = opts;
      hoisted.selectors.push(this);
    }
  },
}));

import { cmdPanelOpeners, cmdSettings } from '../src/interactive-mode/commands-settings.ts';

const tempDirs: string[] = [];
let previousXdg: string | undefined;

afterEach(async () => {
  if (previousXdg === undefined) delete process.env['XDG_CONFIG_HOME'];
  else process.env['XDG_CONFIG_HOME'] = previousXdg;
  previousXdg = undefined;
  for (const dir of tempDirs.splice(0)) await rm(dir, { recursive: true, force: true });
  vi.clearAllMocks();
});

async function useTempConfig(): Promise<string> {
  previousXdg = process.env['XDG_CONFIG_HOME'];
  const dir = await mkdtemp(join(tmpdir(), 'dspi-cmd-settings-'));
  tempDirs.push(dir);
  process.env['XDG_CONFIG_HOME'] = dir;
  return dir;
}

function makeFixture() {
  const uiSettings: UiSettings = {
    confirmExit: false,
    autoResizeImages: true,
    blockImages: false,
    mermaidMode: 'off',
    showImages: false,
    imageWidthCells: 40,
  } as UiSettings;
  const raw = {
    tui: {},
    uiSettings,
    mermaidMode: { current: 'off' },
    toolLog: { imageSettings: { autoResizeImages: true, blockImages: false, imageWidthCells: 40 } },
    add: vi.fn(),
    showPanel: vi.fn(),
    dismissPanel: vi.fn(),
    openThemePicker: vi.fn(),
    openSettingsSubmenu: vi.fn(),
    openShowImagesSelector: vi.fn(),
    openScopedModelsPicker: vi.fn(),
    openConfigSelector: vi.fn(),
    openTreeSelector: vi.fn(),
    openTodoPanel: vi.fn(),
    openSubagentPanel: vi.fn(),
    openTrustSelector: vi.fn(),
    openImportSession: vi.fn(),
  };
  return { ctx: raw as unknown as UIContext, raw };
}

describe('cmdSettings', () => {
  it('ignores other commands', async () => {
    const { ctx, raw } = makeFixture();
    expect(await cmdSettings(ctx, '/set')).toBeUndefined();
    expect(raw.showPanel).not.toHaveBeenCalled();
  });

  it('opens the settings selector wired to the current state', async () => {
    const { ctx, raw } = makeFixture();
    const result = await cmdSettings(ctx, '/settings');
    expect(result).toBe(HANDLED);
    const selector = hoisted.selectors.at(-1);
    expect(selector).toBeDefined();
    expect(selector?.opts.confirmExit).toBe(false);
    expect(selector?.opts.mermaidMode).toBe('off');
    expect(typeof selector?.opts.currentTheme).toBe('string');
    expect(raw.showPanel).toHaveBeenCalled();
    selector?.onCancel?.();
    expect(raw.dismissPanel).toHaveBeenCalled();
  });

  it('persists and announces a confirmExit toggle', async () => {
    const xdg = await useTempConfig();
    const { ctx, raw } = makeFixture();
    await cmdSettings(ctx, '/settings');
    hoisted.selectors.at(-1)?.opts.onToggle('confirmExit', true);
    expect(raw.uiSettings.confirmExit).toBe(true);
    expect(raw.add).toHaveBeenCalledWith('Settings', 'Confirm on exit: on');
    await new Promise((resolve) => setTimeout(resolve, 0));
    const saved = JSON.parse(await readFile(join(xdg, 'dspi', 'settings.json'), 'utf8')) as {
      confirmExit?: boolean;
    };
    expect(saved.confirmExit).toBe(true);
  });

  it('mirrors image toggles into the tool log and announces them', async () => {
    const { ctx, raw } = makeFixture();
    await cmdSettings(ctx, '/settings');
    const opts = hoisted.selectors.at(-1)!.opts;
    opts.onToggle('autoResizeImages', false);
    expect(raw.uiSettings.autoResizeImages).toBe(false);
    expect(raw.toolLog.imageSettings.autoResizeImages).toBe(false);
    expect(raw.add).toHaveBeenCalledWith('Settings', 'Auto-resize images: off');
    opts.onToggle('blockImages', true);
    expect(raw.uiSettings.blockImages).toBe(true);
    expect(raw.toolLog.imageSettings.blockImages).toBe(true);
    expect(raw.add).toHaveBeenCalledWith('Settings', 'Block images: on');
  });

  it('ignores an unknown toggle key', async () => {
    const { ctx, raw } = makeFixture();
    await cmdSettings(ctx, '/settings');
    hoisted.selectors.at(-1)?.opts.onToggle('missing', true);
    expect(raw.add).not.toHaveBeenCalled();
  });

  it('applies the mermaid and showImages selects', async () => {
    const { ctx, raw } = makeFixture();
    await cmdSettings(ctx, '/settings');
    const opts = hoisted.selectors.at(-1)!.opts;
    opts.onSelect('mermaidMode', 'ascii');
    expect(raw.uiSettings.mermaidMode).toBe('ascii');
    expect(raw.mermaidMode.current).toBe('ascii');
    expect(raw.add).toHaveBeenCalledWith('Settings', 'Mermaid diagrams: ascii');
    opts.onSelect('showImages', 'true');
    expect(raw.uiSettings.showImages).toBe(true);
    expect(raw.add).toHaveBeenCalledWith('Settings', 'Show images: true');
  });

  it('parses the image width and falls back to 40 for a bad answer', async () => {
    const { ctx, raw } = makeFixture();
    await cmdSettings(ctx, '/settings');
    const opts = hoisted.selectors.at(-1)!.opts;
    opts.onSelect('imageWidthCells', '80');
    expect(raw.uiSettings.imageWidthCells).toBe(80);
    expect(raw.toolLog.imageSettings.imageWidthCells).toBe(80);
    expect(raw.add).toHaveBeenCalledWith('Settings', 'Image width: 80 cells');
    opts.onSelect('imageWidthCells', 'nonsense');
    expect(raw.uiSettings.imageWidthCells).toBe(40);
    expect(raw.add).toHaveBeenLastCalledWith('Settings', 'Image width: 40 cells');
  });

  it('ignores an unknown select key', async () => {
    const { ctx, raw } = makeFixture();
    await cmdSettings(ctx, '/settings');
    hoisted.selectors.at(-1)?.opts.onSelect('missing', 'x');
    expect(raw.add).not.toHaveBeenCalled();
  });

  it('routes activation keys to their pickers', async () => {
    const { ctx, raw } = makeFixture();
    await cmdSettings(ctx, '/settings');
    const selector = hoisted.selectors.at(-1)!;
    selector.onActivate?.('theme');
    selector.onActivate?.('submenu');
    selector.onActivate?.('showImages');
    selector.onActivate?.('unknown');
    expect(raw.openThemePicker).toHaveBeenCalledTimes(1);
    expect(raw.openSettingsSubmenu).toHaveBeenCalledTimes(1);
    expect(raw.openShowImagesSelector).toHaveBeenCalledTimes(1);
  });
});

describe('cmdPanelOpeners', () => {
  it('ignores unknown commands', async () => {
    const { ctx, raw } = makeFixture();
    expect(await cmdPanelOpeners(ctx, '/nope')).toBeUndefined();
    expect(raw.openTreeSelector).not.toHaveBeenCalled();
  });

  it.each([
    ['/scoped-models', 'openScopedModelsPicker'],
    ['/config', 'openConfigSelector'],
    ['/tree', 'openTreeSelector'],
    ['/todo', 'openTodoPanel'],
    ['/agents', 'openSubagentPanel'],
    ['/trust', 'openTrustSelector'],
    ['/import', 'openImportSession'],
  ] as const)('%s opens its panel', async (command, opener) => {
    const { ctx, raw } = makeFixture();
    expect(await cmdPanelOpeners(ctx, command)).toBe(HANDLED);
    expect(raw[opener]).toHaveBeenCalledTimes(1);
  });
});
