import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  installProcessSignals,
  runBootSequence,
  runShutdownSequence,
  type BootDeps,
  type ShutdownDeps,
} from '../src/interactive-mode/ui-boot.ts';
import { metrics } from '../src/utils/index.js';
import type { UIContext } from '../src/interactive-mode/ui-types.ts';

/**
 * Unit tests for the TUI boot/shutdown sequences. The context is mocked at
 * the UI boundary; the real console capture writes into a temp dshHome and
 * the real metrics interval is torn down after each test.
 */

let dshHome: string;

function makeCtx(overrides: Record<string, unknown> = {}): {
  ctx: UIContext;
  raw: Record<string, unknown>;
} {
  const raw: Record<string, unknown> = {
    st: { startupFailed: false, continuationId: undefined, decision: undefined },
    initial: { provider: 'deepseek', model: 'deepseek-chat' },
    runtime: { close: vi.fn(() => Promise.resolve()) },
    tui: { start: vi.fn(), stop: vi.fn() },
    programResume: { report: vi.fn(), clear: vi.fn(), reportAgain: vi.fn() },
    update: vi.fn(),
    themeController: {
      applyFromSettings: vi.fn(),
      waitForTerminalColors: vi.fn(),
      dispose: vi.fn(),
      disableAutoSync: vi.fn(),
    },
    runAfterFirstPaint: vi.fn(() => Promise.resolve()),
    openInitialSession: vi.fn(() => Promise.resolve()),
    refreshSkillCommands: vi.fn(() => Promise.resolve()),
    keybindings: { dispose: vi.fn() },
    footerDataProvider: { dispose: vi.fn() },
    ...overrides,
  };
  return { ctx: raw as unknown as UIContext, raw };
}

function makeDeps(ctx: UIContext): BootDeps {
  return {
    ctx,
    options: { cwd: tmpdir(), dshHome } as BootDeps['options'],
    console: { restore: undefined },
  };
}

afterEach(() => {
  metrics.shutdown();
  rmSync(dshHome, { recursive: true, force: true });
});

describe('runBootSequence', () => {
  it('starts the TUI, applies the theme, and opens the first session', async () => {
    dshHome = mkdtempSync(join(tmpdir(), 'dspi-boot-'));
    const { ctx, raw } = makeCtx();
    const deps = makeDeps(ctx);

    await runBootSequence(deps);

    expect(raw.tui !== undefined).toBe(true);
    expect((raw.tui as { start: ReturnType<typeof vi.fn> }).start).toHaveBeenCalledOnce();
    expect(
      (raw.programResume as { report: ReturnType<typeof vi.fn> }).report
    ).toHaveBeenCalledOnce();
    expect(raw.update).toHaveBeenCalled();
    const theme = raw.themeController as {
      applyFromSettings: ReturnType<typeof vi.fn>;
      waitForTerminalColors: ReturnType<typeof vi.fn>;
    };
    expect(theme.applyFromSettings).toHaveBeenCalledOnce();
    expect(theme.waitForTerminalColors).toHaveBeenCalledOnce();
    expect(raw.runAfterFirstPaint).toHaveBeenCalledOnce();
    expect(raw.openInitialSession).toHaveBeenCalledOnce();
    expect(raw.refreshSkillCommands).toHaveBeenCalledOnce();
    // Console capture was installed and can be restored.
    expect(typeof deps.console.restore).toBe('function');
    deps.console.restore?.();
  });

  it('skips the first session when startup already failed', async () => {
    dshHome = mkdtempSync(join(tmpdir(), 'dspi-boot-'));
    const { ctx, raw } = makeCtx({ st: { startupFailed: true } });
    const deps = makeDeps(ctx);

    await runBootSequence(deps);

    expect(raw.openInitialSession).not.toHaveBeenCalled();
    expect(raw.refreshSkillCommands).not.toHaveBeenCalled();
    // The TUI still starts so the editor stays usable for a retry.
    expect((raw.tui as { start: ReturnType<typeof vi.fn> }).start).toHaveBeenCalledOnce();
    deps.console.restore?.();
  });

  it('tolerates a missing program-resume reporter', async () => {
    dshHome = mkdtempSync(join(tmpdir(), 'dspi-boot-'));
    const { ctx } = makeCtx({ programResume: undefined });
    const deps = makeDeps(ctx);

    await expect(runBootSequence(deps)).resolves.toBeUndefined();
    deps.console.restore?.();
  });
});

describe('installProcessSignals', () => {
  it('registers and unregisters the process handlers', () => {
    const before = process.listenerCount('SIGINT');
    const onSignal = vi.fn();
    const uninstall = installProcessSignals(onSignal, undefined);
    expect(process.listenerCount('SIGINT')).toBe(before + 1);
    expect(process.listenerCount('SIGTERM')).toBe(before + 1);
    expect(process.listenerCount('SIGHUP')).toBe(before + 1);
    uninstall();
    expect(process.listenerCount('SIGINT')).toBe(before);
    expect(process.listenerCount('SIGTERM')).toBe(before);
    expect(process.listenerCount('SIGHUP')).toBe(before);
  });

  it('fires the signal callback when the abort signal trips', () => {
    const controller = new AbortController();
    const onSignal = vi.fn();
    const uninstall = installProcessSignals(onSignal, controller.signal);
    controller.abort();
    expect(onSignal).toHaveBeenCalledOnce();
    uninstall();
  });
});

describe('runShutdownSequence', () => {
  function makeShutdownDeps(ctx: UIContext): ShutdownDeps {
    return {
      ...makeDeps(ctx),
      removeSignals: vi.fn(),
      uninstallCrashHandlers: vi.fn(),
    };
  }

  it('tears down every acquired resource in order', async () => {
    dshHome = mkdtempSync(join(tmpdir(), 'dspi-boot-'));
    const decision = vi.fn();
    const { ctx, raw } = makeCtx({ st: { decision } });
    const deps = makeShutdownDeps(ctx);
    deps.console.restore = vi.fn();

    await runShutdownSequence(deps);

    expect(deps.removeSignals).toHaveBeenCalledOnce();
    expect(decision).toHaveBeenCalledWith(null);
    expect(
      (raw.keybindings as { dispose: ReturnType<typeof vi.fn> }).dispose
    ).toHaveBeenCalledOnce();
    const theme = raw.themeController as {
      dispose: ReturnType<typeof vi.fn>;
      disableAutoSync: ReturnType<typeof vi.fn>;
    };
    expect(theme.dispose).toHaveBeenCalledOnce();
    expect(theme.disableAutoSync).toHaveBeenCalledOnce();
    expect(
      (raw.footerDataProvider as { dispose: ReturnType<typeof vi.fn> }).dispose
    ).toHaveBeenCalledOnce();
    expect((raw.programResume as { clear: ReturnType<typeof vi.fn> }).clear).toHaveBeenCalledOnce();
    expect((raw.tui as { stop: ReturnType<typeof vi.fn> }).stop).toHaveBeenCalledWith({
      preserveScreen: true,
    });
    expect((raw.runtime as { close: ReturnType<typeof vi.fn> }).close).toHaveBeenCalledOnce();
    expect(deps.console.restore).toHaveBeenCalledOnce();
    expect(deps.uninstallCrashHandlers).toHaveBeenCalledOnce();
  });

  it('restores the console even when runtime.close rejects', async () => {
    dshHome = mkdtempSync(join(tmpdir(), 'dspi-boot-'));
    const { ctx, raw } = makeCtx();
    const deps = makeShutdownDeps(ctx);
    deps.console.restore = vi.fn();
    vi.mocked((raw.runtime as { close: ReturnType<typeof vi.fn> }).close).mockRejectedValue(
      new Error('close failed')
    );

    await expect(runShutdownSequence(deps)).rejects.toThrow('close failed');
    expect(deps.console.restore).toHaveBeenCalledOnce();
    // The failure short-circuits the remaining teardown steps.
    expect(deps.uninstallCrashHandlers).not.toHaveBeenCalled();
  });

  it('prints the continuation command when a session id is recorded', async () => {
    dshHome = mkdtempSync(join(tmpdir(), 'dspi-boot-'));
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const { ctx, raw } = makeCtx({ st: { continuationId: 'sess-42' } });
    const deps = makeShutdownDeps(ctx);
    deps.console.restore = vi.fn();

    await runShutdownSequence(deps);

    expect(write).toHaveBeenCalledWith(expect.stringContaining('dspi resume'));
    expect(write.mock.calls.join('')).toContain('sess-42');
    write.mockRestore();
  });

  it('stays quiet without a continuation id', async () => {
    dshHome = mkdtempSync(join(tmpdir(), 'dspi-boot-'));
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const { ctx } = makeCtx();
    const deps = makeShutdownDeps(ctx);
    deps.console.restore = vi.fn();

    await runShutdownSequence(deps);

    expect(write).not.toHaveBeenCalled();
    write.mockRestore();
  });
});
