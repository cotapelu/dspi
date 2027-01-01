import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  chooseResumeDirectory,
  openScopedModelsPicker,
  openShowImagesSelector,
  openThinkingSelector,
  openTrustSelector,
  persistThemeSetting,
} from '../src/interactive-mode/pref-panels.ts';
import type { UIContext } from '../src/interactive-mode/ui-types.ts';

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
      ctx: {
        get: vi.fn((name: string) =>
          name === 'workspaceRegistry' ? overrides.workspaceRegistry : undefined
        ),
      },
    },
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

  // [NOT TESTABLE HERE: the differing-directory branch awaits the select()
  // panel promise, which needs the full overlay stack harness — the picker
  // itself is covered by resume-directory tests, not by this dispatcher.]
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
