import { describe, expect, it, vi } from 'vitest';
import type { Runtime, RuntimeOptions } from '../src/runtime/runtime.ts';
import { runUI } from '../src/interactive-mode/ui.ts';
import * as uiShell from '../src/interactive-mode/ui-shell.ts';
import * as uiBoot from '../src/interactive-mode/ui-boot.ts';
import * as crashHandler from '../src/interactive-mode/crash-handler.ts';

vi.mock('../src/interactive-mode/ui-shell.ts', () => ({
  buildShell: vi.fn(),
}));
vi.mock('../src/interactive-mode/ui-boot.ts', () => ({
  runBootSequence: vi.fn(),
  installProcessSignals: vi.fn(),
  runShutdownSequence: vi.fn(),
}));
vi.mock('../src/interactive-mode/crash-handler.ts', () => ({
  installCrashHandlers: vi.fn(),
}));

const mockBuildShell = vi.mocked(uiShell.buildShell);
const mockRunBootSequence = vi.mocked(uiBoot.runBootSequence);
const mockInstallProcessSignals = vi.mocked(uiBoot.installProcessSignals);
const mockRunShutdownSequence = vi.mocked(uiBoot.runShutdownSequence);
const mockInstallCrashHandlers = vi.mocked(crashHandler.installCrashHandlers);

function makeRuntime(): Runtime {
  return {
    session: { id: 'sess-1' },
    ctx: { get: vi.fn() },
  } as any;
}

describe('runUI', () => {
  const options: RuntimeOptions & { cwd: string } = {
    provider: 'p-1',
    model: 'm-1',
    cwd: '/cwd',
  } as any;
  const initial = { provider: 'p-1', model: 'm-1' };
  const hooks = {};

  beforeEach(() => {
    vi.resetAllMocks();
    mockBuildShell.mockReturnValue({
      options,
      initial,
      runtime: makeRuntime(),
      hooks,
      tui: {},
      core: {},
      editor: {},
      editorTheme: {},
      themeController: {},
      st: {},
      footerSession: {},
      footerHost: {},
      layout: {},
      ctx: { get: vi.fn(), donePromise: Promise.resolve() },
    } as any);
    mockRunBootSequence.mockResolvedValue(undefined);
    mockInstallProcessSignals.mockReturnValue(vi.fn());
    mockRunShutdownSequence.mockResolvedValue(undefined);
    mockInstallCrashHandlers.mockReturnValue(vi.fn());
  });

  it('builds shell and runs boot sequence', async () => {
    const runtime = makeRuntime();
    await runUI(options, initial, runtime, hooks);

    expect(mockBuildShell).toHaveBeenCalledWith(options, initial, runtime, hooks);
    expect(mockRunBootSequence).toHaveBeenCalled();
    expect(mockRunShutdownSequence).toHaveBeenCalled();
  });

  it('installs crash handlers and process signals', async () => {
    const runtime = makeRuntime();
    await runUI(options, initial, runtime, hooks);

    expect(mockInstallCrashHandlers).toHaveBeenCalled();
    expect(mockInstallProcessSignals).toHaveBeenCalled();
  });

  it('calls hooks.buildShell with hooks', async () => {
    const runtime = makeRuntime();
    const customHooks = { afterFirstPaint: vi.fn() };
    await runUI(options, initial, runtime, customHooks);

    expect(mockBuildShell).toHaveBeenCalledWith(options, initial, runtime, customHooks);
  });

  it('shuts down even when boot throws', async () => {
    const runtime = makeRuntime();
    mockRunBootSequence.mockRejectedValue(new Error('boot failed'));

    await expect(runUI(options, initial, runtime, hooks)).rejects.toThrow('boot failed');
    expect(mockRunShutdownSequence).toHaveBeenCalled();
  });
});
