import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  chooseResumeDirectory,
  openScopedModelsPicker,
  openShowImagesSelector,
  openThinkingSelector,
  openThemePicker,
  openTrustSelector,
  persistThemeSetting,
} from '../src/interactive-mode/pref-panels.ts';
import type { UIContext } from '../src/interactive-mode/ui-types.ts';

// The theme picker is loaded through a dynamic import inside openThemePicker;
// mock the component so the test can drive its callbacks directly instead of
// emulating terminal keys against the real selector UI.
const hoisted = vi.hoisted(() => ({
  themePickerArgs: [] as unknown[][],
}));
vi.mock('../src/interactive-mode/components/theme-selector.ts', () => ({
  ThemeSelectorComponent: class {
    constructor(...args: unknown[]) {
      hoisted.themePickerArgs.push(args);
    }
  },
}));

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
});

async function useTempConfigDir(): Promise<string> {
  tempHome = await mkdtemp(join(tmpdir(), 'dspi-pref-panels-'));
  previousXdg = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = tempHome;
  return tempHome;
}

function makeCtx(
  overrides: {
    efforts?: () => Promise<unknown>;
    authProviders?: { value: string }[];
    workspaceRegistry?: unknown;
    sessionDirectory?: string | undefined;
    showImages?: boolean;
    cwd?: string;
  } = {}
) {
  const raw = {
    runtime: {
      efforts: vi.fn(overrides.efforts ?? (async () => ({ current: 'default', options: [] }))),
      authProviders: vi.fn().mockReturnValue(overrides.authProviders ?? []),
      sessionDirectory: vi.fn().mockResolvedValue(overrides.sessionDirectory),
      run: vi.fn().mockResolvedValue(undefined),
      ctx: {
        get: vi.fn((name: string) =>
          name === 'workspaceRegistry' ? overrides.workspaceRegistry : undefined
        ),
      },
    },
    tui: { terminal: { rows: 30, columns: 80 } },
    persistThemeSetting: vi.fn(),
    options: { cwd: overrides.cwd ?? '/workspace/app' },
    uiSettings: { showImages: overrides.showImages },
    toolLog: { imageSettings: { showImages: true } },
    add: vi.fn(),
    showPanel: vi.fn(),
    dismissPanel: vi.fn(),
    enqueue: vi.fn(),
    runBusy: vi.fn().mockImplementation(async (fn: () => Promise<void>) => {
      await fn();
    }),
    refreshStats: vi.fn().mockResolvedValue(undefined),
    run: vi.fn().mockResolvedValue(undefined),
    themeController: {
      setThemeSetting: vi.fn().mockReturnValue({ success: true }),
      getThemeSetting: vi.fn().mockReturnValue(undefined),
      preview: vi.fn(),
      applyFromSettings: vi.fn(),
    },
    themeSetting: undefined as string | undefined,
  };
  return { ctx: raw as unknown as UIContext, raw };
}

describe('persistThemeSetting', () => {
  it('applies the setting and writes it to the config dir', async () => {
    const dir = await useTempConfigDir();
    const { ctx, raw } = makeCtx();
    persistThemeSetting(ctx, 'light');
    expect(ctx.themeSetting).toBe('light');
    expect(raw.themeController.setThemeSetting).toHaveBeenCalledWith('light');
    const written = await readFile(join(dir, 'dspi', 'theme.json'), 'utf8');
    expect(written).toContain('light');
  });
});

describe('chooseResumeDirectory', () => {
  it('returns undefined when the session has no directory', async () => {
    const { ctx, raw } = makeCtx({ sessionDirectory: undefined });
    const result = await chooseResumeDirectory(ctx, 'sess-1');
    expect(result).toBeUndefined();
    expect(raw.showPanel).not.toHaveBeenCalled();
  });

  it('returns undefined when the session directory equals the cwd', async () => {
    const { ctx, raw } = makeCtx({ sessionDirectory: '/workspace/app', cwd: '/workspace/app' });
    const result = await chooseResumeDirectory(ctx, 'sess-1');
    expect(result).toBeUndefined();
    expect(raw.showPanel).not.toHaveBeenCalled();
  });

  it('resolves the session directory choice without an override', async () => {
    const { ctx, raw } = makeCtx({ sessionDirectory: '/other/dir' });
    const pending = chooseResumeDirectory(ctx, 'sess-1');
    await vi.waitFor(() => expect(raw.showPanel).toHaveBeenCalledTimes(1));
    const picker = raw.showPanel.mock.calls[0]?.[0] as { onSelect(value: string): void };
    picker.onSelect('session');
    await expect(pending).resolves.toBeUndefined();
  });

  it('resolves the current-directory choice with the cwd override', async () => {
    const { ctx, raw } = makeCtx({ sessionDirectory: '/other/dir' });
    const pending = chooseResumeDirectory(ctx, 'sess-1');
    await vi.waitFor(() => expect(raw.showPanel).toHaveBeenCalledTimes(1));
    const picker = raw.showPanel.mock.calls[0]?.[0] as { onSelect(value: string): void };
    picker.onSelect('current');
    await expect(pending).resolves.toBe('/workspace/app');
  });

  it('resolves null when the directory picker is cancelled', async () => {
    const { ctx, raw } = makeCtx({ sessionDirectory: '/other/dir' });
    const pending = chooseResumeDirectory(ctx, 'sess-1');
    await vi.waitFor(() => expect(raw.showPanel).toHaveBeenCalledTimes(1));
    const picker = raw.showPanel.mock.calls[0]?.[0] as { onCancel(): void };
    picker.onCancel();
    await expect(pending).resolves.toBeNull();
    expect(raw.dismissPanel).toHaveBeenCalled();
  });
});

describe('openThinkingSelector', () => {
  it('reports an efforts() failure without opening a panel', async () => {
    const { ctx, raw } = makeCtx({
      efforts: async () => {
        throw new Error('efforts boom');
      },
    });
    await openThinkingSelector(ctx);
    expect(raw.add).toHaveBeenCalledWith('Error', 'efforts boom');
    expect(raw.showPanel).not.toHaveBeenCalled();
  });

  it('opens the thinking picker with the available levels', async () => {
    const { ctx, raw } = makeCtx({
      efforts: async () => ({
        current: 'medium',
        defaultEffort: 'medium',
        options: ['low', 'medium', 'high'],
      }),
    });
    await openThinkingSelector(ctx);
    expect(raw.showPanel).toHaveBeenCalledTimes(1);
    expect(raw.showPanel.mock.calls[0]?.[0]).toBeTruthy();
  });
});

describe('openScopedModelsPicker', () => {
  it('refuses when no provider is authenticated', async () => {
    const { ctx, raw } = makeCtx({ authProviders: [] });
    await openScopedModelsPicker(ctx);
    expect(raw.add).toHaveBeenCalledWith(
      'Scoped Models',
      'No authenticated providers available. Run /login first.'
    );
    expect(raw.showPanel).not.toHaveBeenCalled();
  });

  it('opens the scoped-models picker for authenticated providers', async () => {
    const dir = await useTempConfigDir();
    const { ctx, raw } = makeCtx({ authProviders: [{ value: 'kilo' }] });
    await openScopedModelsPicker(ctx);
    expect(raw.showPanel).toHaveBeenCalledTimes(1);
    expect(raw.showPanel.mock.calls[0]?.[0]).toBeTruthy();
    // readUiSettingsAsync fell back to defaults in the empty temp config dir.
    expect(raw.add).not.toHaveBeenCalled();
  });
});

describe('openTrustSelector', () => {
  it('opens with a saved decision when the registry knows the cwd', async () => {
    const get = vi.fn().mockReturnValue({ trusted: true });
    const { ctx, raw } = makeCtx({ workspaceRegistry: { get } });
    await openTrustSelector(ctx);
    expect(get).toHaveBeenCalledWith('/workspace/app');
    expect(raw.showPanel).toHaveBeenCalledTimes(1);
  });

  it('opens without a saved decision when the registry is absent', async () => {
    const { ctx, raw } = makeCtx({ workspaceRegistry: undefined });
    await openTrustSelector(ctx);
    expect(raw.showPanel).toHaveBeenCalledTimes(1);
  });

  it('survives a throwing workspace registry', async () => {
    const { ctx, raw } = makeCtx({
      workspaceRegistry: {
        get: () => {
          throw new Error('registry boom');
        },
      },
    });
    await openTrustSelector(ctx);
    expect(raw.showPanel).toHaveBeenCalledTimes(1);
  });
});

describe('openShowImagesSelector', () => {
  it('opens the images picker with the current setting', async () => {
    const { ctx, raw } = makeCtx({ showImages: false });
    await openShowImagesSelector(ctx);
    expect(raw.showPanel).toHaveBeenCalledTimes(1);
    expect(raw.showPanel.mock.calls[0]?.[0]).toBeTruthy();
  });

  it('defaults to shown when the setting is unset', async () => {
    const { ctx, raw } = makeCtx({ showImages: undefined });
    await openShowImagesSelector(ctx);
    expect(raw.showPanel).toHaveBeenCalledTimes(1);
  });
});

// Raw key sequences verified against the live keybinding manager (Cycle 22).
const CONFIRM = '\r';
const CANCEL = '\x1b';
const CTRL_S = '\x13'; // app.thinking.save / app.models.save
const CTRL_X = '\x18'; // app.models.clearAll
const DOWN = '\x1b[B';
const CTRL_C = '\x03'; // app.interrupt

describe('openThinkingSelector callbacks', () => {
  it('applies the selected effort on confirm', async () => {
    const { ctx, raw } = makeCtx({
      efforts: async () => ({ current: 'default', defaultEffort: undefined, options: ['low'] }),
    });
    await openThinkingSelector(ctx);
    const panel = raw.showPanel.mock.calls[0]?.[0] as { handleInput(data: string): void };
    panel.handleInput(CONFIRM);
    expect(raw.dismissPanel).toHaveBeenCalled();
    await vi.waitFor(() => expect(raw.runtime.run).toHaveBeenCalledWith('/effort default'));
    expect(raw.add).toHaveBeenCalledWith('Reasoning', 'Reasoning effort: default');
    expect(raw.refreshStats).toHaveBeenCalled();
  });

  it('sets the selected effort as default on ctrl+s', async () => {
    const { ctx, raw } = makeCtx({
      efforts: async () => ({ current: 'low', defaultEffort: undefined, options: ['low', 'high'] }),
    });
    await openThinkingSelector(ctx);
    const panel = raw.showPanel.mock.calls[0]?.[0] as { handleInput(data: string): void };
    panel.handleInput(CTRL_S);
    await vi.waitFor(() => expect(raw.runtime.run).toHaveBeenCalledWith('/effort low'));
    expect(raw.add).toHaveBeenCalledWith('Reasoning', 'Reasoning effort set as default: low');
  });

  it('dismisses on cancel', async () => {
    const { ctx, raw } = makeCtx();
    await openThinkingSelector(ctx);
    const panel = raw.showPanel.mock.calls[0]?.[0] as { handleInput(data: string): void };
    panel.handleInput(CANCEL);
    expect(raw.dismissPanel).toHaveBeenCalled();
    expect(raw.runtime.run).not.toHaveBeenCalled();
  });
});

describe('openTrustSelector callbacks', () => {
  it('enqueues the trust mutation for the confirmed option', async () => {
    const { ctx, raw } = makeCtx();
    await openTrustSelector(ctx);
    const panel = raw.showPanel.mock.calls[0]?.[0] as { handleInput(data: string): void };
    panel.handleInput(CONFIRM);
    expect(raw.dismissPanel).toHaveBeenCalled();
    expect(raw.enqueue).toHaveBeenCalledWith('/trust-apply trust /workspace/app');
    expect(raw.add).toHaveBeenCalledWith('Trust', 'Project will be trusted after this response');
  });

  it('enqueues distrust after moving to the second option', async () => {
    const { ctx, raw } = makeCtx();
    await openTrustSelector(ctx);
    const panel = raw.showPanel.mock.calls[0]?.[0] as { handleInput(data: string): void };
    panel.handleInput(DOWN);
    panel.handleInput(CONFIRM);
    expect(raw.enqueue).toHaveBeenCalledWith('/trust-apply distrust /workspace/app');
  });

  it('dismisses on cancel', async () => {
    const { ctx, raw } = makeCtx();
    await openTrustSelector(ctx);
    const panel = raw.showPanel.mock.calls[0]?.[0] as { handleInput(data: string): void };
    panel.handleInput(CANCEL);
    expect(raw.dismissPanel).toHaveBeenCalled();
    expect(raw.enqueue).not.toHaveBeenCalled();
  });
});

describe('openShowImagesSelector callbacks', () => {
  it('persists the confirmed choice and updates both settings copies', async () => {
    await useTempConfigDir();
    const { ctx, raw } = makeCtx({ showImages: false });
    await openShowImagesSelector(ctx);
    const panel = raw.showPanel.mock.calls[0]?.[0] as {
      getSelectList(): { handleInput(data: string): void };
    };
    panel.getSelectList().handleInput(CONFIRM); // 'no' is preselected
    expect(raw.dismissPanel).toHaveBeenCalled();
    expect(raw.uiSettings.showImages).toBe(false);
    expect(raw.toolLog.imageSettings.showImages).toBe(false);
    expect(raw.add).toHaveBeenCalledWith('Settings', 'Show images: off');
  });

  it('turns images on when yes is confirmed', async () => {
    await useTempConfigDir();
    const { ctx, raw } = makeCtx({ showImages: true });
    await openShowImagesSelector(ctx);
    const panel = raw.showPanel.mock.calls[0]?.[0] as {
      getSelectList(): { handleInput(data: string): void };
    };
    panel.getSelectList().handleInput(CONFIRM); // 'yes' is preselected
    expect(raw.uiSettings.showImages).toBe(true);
    expect(raw.add).toHaveBeenCalledWith('Settings', 'Show images: on');
  });

  it('dismisses on cancel', async () => {
    const { ctx, raw } = makeCtx();
    await openShowImagesSelector(ctx);
    const panel = raw.showPanel.mock.calls[0]?.[0] as {
      getSelectList(): { handleInput(data: string): void };
    };
    panel.getSelectList().handleInput(CANCEL);
    expect(raw.dismissPanel).toHaveBeenCalled();
  });
});

describe('openScopedModelsPicker callbacks', () => {
  it('persists a null selection as "all models enabled"', async () => {
    await useTempConfigDir();
    const { ctx, raw } = makeCtx({ authProviders: [{ value: 'kilo' }] });
    await openScopedModelsPicker(ctx);
    const panel = raw.showPanel.mock.calls[0]?.[0] as { handleInput(data: string): void };
    panel.handleInput(CTRL_S); // app.models.save — nothing changed yet
    await vi.waitFor(() =>
      expect(raw.add).toHaveBeenCalledWith('Scoped Models', 'All models enabled (saved)')
    );
  });

  it('persists the cleared selection after clear-all', async () => {
    await useTempConfigDir();
    const { ctx, raw } = makeCtx({ authProviders: [{ value: 'kilo' }] });
    await openScopedModelsPicker(ctx);
    const panel = raw.showPanel.mock.calls[0]?.[0] as { handleInput(data: string): void };
    // null already means "all enabled", so enable-all is a no-op there;
    // clear-all turns the selection into an explicit (empty) array.
    panel.handleInput(CTRL_X); // app.models.clearAll
    panel.handleInput(CTRL_S);
    await vi.waitFor(() =>
      expect(raw.add).toHaveBeenCalledWith('Scoped Models', 'Enabled: 0 models (saved)')
    );
  });

  // [NOT TESTABLE: the 'Could not save' branch requires patchUiSettings to
  // resolve undefined, but writeUiSettings swallows every FS error and
  // readUiSettings falls back to defaults — the branch is defensive dead code
  // in the current settings-store implementation.]

  it('dismisses on cancel', async () => {
    await useTempConfigDir();
    const { ctx, raw } = makeCtx({ authProviders: [{ value: 'kilo' }] });
    await openScopedModelsPicker(ctx);
    const panel = raw.showPanel.mock.calls[0]?.[0] as { handleInput(data: string): void };
    panel.handleInput(CTRL_C); // empty search → cancel
    expect(raw.dismissPanel).toHaveBeenCalled();
  });

  it('reports a catalog failure as an error row', async () => {
    const { ctx, raw } = makeCtx();
    // No authenticated providers → refusal path already covered; here the
    // registry itself throws inside the try block.
    vi.mocked(ctx.runtime.authProviders).mockImplementation(() => {
      throw new Error('registry boom');
    });
    await openScopedModelsPicker(ctx);
    expect(raw.add).toHaveBeenCalledWith(
      'Error',
      'Failed to open scoped models picker: registry boom'
    );
  });
});

describe('openThemePicker', () => {
  type ThemePickerArgs = [
    string,
    (selection: string) => void,
    () => void,
    (selection: string) => void,
    { light: string; dark: string; active: boolean },
  ];

  async function openPicker(): Promise<{
    raw: Record<string, unknown>;
    ctx: UIContext;
    args: ThemePickerArgs;
  }> {
    hoisted.themePickerArgs.length = 0;
    const harness = makeCtx();
    openThemePicker(harness.ctx);
    await vi.waitFor(() => expect(hoisted.themePickerArgs).toHaveLength(1));
    return { ...harness, args: hoisted.themePickerArgs[0] as ThemePickerArgs };
  }

  it('applies and persists a single-theme selection', async () => {
    const { ctx, raw, args } = await openPicker();
    args[1]('light');
    expect(raw.dismissPanel).toHaveBeenCalled();
    expect(
      (raw.themeController as { setThemeSetting: ReturnType<typeof vi.fn> }).setThemeSetting
    ).toHaveBeenCalledWith('light');
    expect(ctx.persistThemeSetting).toHaveBeenCalledWith('light');
    expect(raw.add).toHaveBeenCalledWith('Theme', 'light');
  });

  it('persists a light/dark pair as an auto selection', async () => {
    const { ctx, raw, args } = await openPicker();
    args[1]('light/dark');
    expect(ctx.persistThemeSetting).toHaveBeenCalledWith('light/dark');
    expect(raw.add).toHaveBeenCalledWith('Theme', 'auto: light / dark (follows terminal)');
  });

  it('reports a theme that cannot be applied', async () => {
    const { ctx, raw, args } = await openPicker();
    vi.mocked(
      (raw.themeController as { setThemeSetting: ReturnType<typeof vi.fn> }).setThemeSetting
    ).mockReturnValue({ success: false, error: 'palette broken' });
    args[1]('light');
    expect(raw.add).toHaveBeenCalledWith('Theme', 'Cannot apply light: palette broken');
    expect(ctx.persistThemeSetting).not.toHaveBeenCalled();
  });

  it('restores the saved theme on cancel', async () => {
    const { raw, args } = await openPicker();
    args[2]();
    expect(raw.dismissPanel).toHaveBeenCalled();
    expect(
      (raw.themeController as { applyFromSettings: ReturnType<typeof vi.fn> }).applyFromSettings
    ).toHaveBeenCalled();
  });

  it('previews a hovered theme', async () => {
    const { raw, args } = await openPicker();
    args[3]('light');
    expect(
      (raw.themeController as { preview: ReturnType<typeof vi.fn> }).preview
    ).toHaveBeenCalledWith('light');
  });

  it('passes the active pair when auto-sync is on', async () => {
    hoisted.themePickerArgs.length = 0;
    const harness = makeCtx();
    vi.mocked(
      (harness.raw.themeController as { getThemeSetting: ReturnType<typeof vi.fn> }).getThemeSetting
    ).mockReturnValue('light/dark');
    openThemePicker(harness.ctx);
    await vi.waitFor(() => expect(hoisted.themePickerArgs).toHaveLength(1));
    const args = hoisted.themePickerArgs[0] as ThemePickerArgs;
    expect(args[4]).toEqual({ light: 'light', dark: 'dark', active: true });
  });
});
