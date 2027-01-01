import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { join } from 'node:path';
import { ensureProfile, runProfile } from '../src/runtime/dsh-boot.ts';
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths';
import * as dshAppBoot from '@deepseek-ai/dsh-app-boot';
import { installProxyFromEnvironment } from '@deepseek-ai/dsh-http-proxy';
import { provideCmdline } from '@deepseek-ai/dsh-cmdline';
import {
  DSH_LAUNCH_ENVIRONMENT_KEY,
  type LaunchEnvironmentSnapshot,
} from '@deepseek-ai/dsh-launch-environment';
import type { Context } from '@deepseek-ai/cordis';
import * as fsPromises from 'node:fs/promises';
import * as fs from 'node:fs';

vi.mock('node:fs', () => ({
  existsSync: vi.fn(() => false),
}));

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...actual,
    access: vi.fn(),
    writeFile: vi.fn(),
  };
});

vi.mock('@deepseek-ai/dsh-home-paths', () => ({
  resolveDshHome: vi.fn(() => '/home/user/.dsh'),
}));

vi.mock('@deepseek-ai/dsh-app-boot', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@deepseek-ai/dsh-app-boot')>();
  class FakeResolution {
    constructor(_anchor: unknown, _layout: unknown) {}
  }
  return {
    ...actual,
    initProfile: vi.fn(),
    resolveProfileDir: vi.fn(
      (name: string, home?: string) => `${home ?? '/home/user/.dsh'}/${name}`
    ),
    loadProfile: vi.fn(),
    reportSkippedBundles: vi.fn(),
    readProfilePatches: vi.fn(() => []),
    boot: vi.fn(),
    composeEntries: vi.fn(),
    createRuntimeResolution: vi.fn(),
    loadOverlayPatches: vi.fn(() => []),
    installFailLoud: vi.fn(),
    ProfileRuntimeResolution: FakeResolution,
  };
});

vi.mock('@deepseek-ai/dsh-http-proxy', () => ({
  installProxyFromEnvironment: vi.fn(),
}));

vi.mock('@deepseek-ai/dsh-cmdline', () => ({
  provideCmdline: vi.fn(),
}));

const mockExistsSync = vi.mocked(fs.existsSync);
const mockInitProfile = vi.mocked(dshAppBoot.initProfile);
const mockResolveProfileDir = vi.mocked(dshAppBoot.resolveProfileDir);
const mockLoadProfile = vi.mocked(dshAppBoot.loadProfile);
const mockReportSkippedBundles = vi.mocked(dshAppBoot.reportSkippedBundles);
const mockReadProfilePatches = vi.mocked(dshAppBoot.readProfilePatches);
const mockAccess = vi.mocked(fsPromises.access);
const mockWriteFile = vi.mocked(fsPromises.writeFile);
const mockBoot = vi.mocked(dshAppBoot.boot);
const mockComposeEntries = vi.mocked(dshAppBoot.composeEntries);
const mockCreateRuntimeResolution = vi.mocked(dshAppBoot.createRuntimeResolution);
const mockLoadOverlayPatches = vi.mocked(dshAppBoot.loadOverlayPatches);
const mockInstallProxy = vi.mocked(installProxyFromEnvironment);
const mockProvideCmdline = vi.mocked(provideCmdline);

const profile = {
  name: 'default',
  dir: '/home/user/.dsh/default',
  patchPath: '/home/user/.dsh/default/cordis.yml',
  patches: [],
  skippedBundles: [],
  layers: [
    {
      packageName: 'plugin-a',
      packageDir: '/home/user/.dsh/default/node_modules/plugin-a',
      patchPaths: [],
      patches: [],
    },
  ],
};

describe('ensureProfile', () => {
  beforeEach(() => {
    mockInitProfile.mockClear();
    mockResolveProfileDir.mockClear();
    mockResolveProfileDir.mockImplementation(
      (name: string, home?: string) => `${home ?? '/home/user/.dsh'}/${name}`
    );
    mockLoadProfile.mockClear();
    mockLoadProfile.mockReturnValue(profile);
    mockAccess.mockClear();
    mockAccess.mockRejectedValue(new Error('ENOENT'));
    mockWriteFile.mockClear();
    mockWriteFile.mockResolvedValue(undefined);
  });

  it('creates profile directory if package.json missing', () => {
    vi.mocked(resolveDshHome).mockReturnValue('/home/user/.dsh');
    const result = ensureProfile('default', ['plugin-a']);
    expect(mockInitProfile).toHaveBeenCalledWith('/home/user/.dsh/default', ['plugin-a']);
    expect(result).toBe('/home/user/.dsh/default');
  });

  it('skips init if package.json exists', () => {
    mockExistsSync.mockReturnValue(true);
    const result = ensureProfile('default', ['plugin-a']);
    expect(mockInitProfile).not.toHaveBeenCalled();
    expect(result).toBe('/home/user/.dsh/default');
  });

  it('uses custom home directory', () => {
    const result = ensureProfile('default', ['plugin-a'], '/custom/home');
    expect(mockResolveProfileDir).toHaveBeenCalledWith('default', '/custom/home');
    expect(result).toBe('/custom/home/default');
  });
});

describe('runProfile', () => {
  const disposeProxy = vi.fn().mockResolvedValue(undefined);

  function runOptions(profile = 'default') {
    return {
      environment: {} as LaunchEnvironmentSnapshot,
      profile,
      patchFiles: [],
      args: ['--flag'],
    };
  }

  function makeFakeApp(): Context {
    return {
      fiber: { state: 2 },
      get: vi.fn(() => ({ loaded: true })),
    } as unknown as Context;
  }

  function makeFakeHost() {
    return { provide: vi.fn(), plugin: vi.fn().mockResolvedValue(undefined) };
  }

  beforeEach(() => {
    vi.mocked(resolveDshHome).mockReturnValue('/home/user/.dsh');
    mockResolveProfileDir.mockImplementation(
      (name: string, home?: string) => `${home ?? '/home/user/.dsh'}/${name}`
    );
    mockLoadProfile.mockReturnValue(profile);
    mockAccess.mockRejectedValue(new Error('ENOENT'));
    mockWriteFile.mockResolvedValue(undefined);
    mockLoadOverlayPatches.mockReturnValue([]);
    mockInstallProxy.mockResolvedValue(disposeProxy);
    mockCreateRuntimeResolution.mockResolvedValue({} as dshAppBoot.ProfileRuntimeResolution);
    disposeProxy.mockClear();
    disposeProxy.mockResolvedValue(undefined);
    mockBoot.mockReset();
    mockComposeEntries.mockReset();
    mockProvideCmdline.mockReset();
  });

  afterEach(() => {
    delete process.env.DSH_USER_AGENT_SUFFIX;
    vi.restoreAllMocks();
  });

  it('boots the interactive two-phase path with the launcher resolution', async () => {
    const appEntry = { id: 'dspi', name: 'dspi', config: { pickSession: false } };
    mockComposeEntries.mockReturnValue([
      appEntry,
      { id: 'some-plugin', name: 'some-plugin', disabled: false },
    ]);
    const fakeHost = makeFakeHost();
    const fakeApp = makeFakeApp();
    mockBoot.mockImplementation(async (_name, _rootConfig, _patches, host) => {
      await host?.(fakeHost as unknown as Context);
      return fakeApp;
    });

    const result = await runProfile(runOptions());

    expect(result.ctx).toBe(fakeApp);
    expect(process.env.DSH_USER_AGENT_SUFFIX).toBe('dsh-profile/default');
    // Full-defer: only the launcher row boots eagerly; every other row is
    // deferred, so createRuntimeResolution must NOT run.
    expect(mockCreateRuntimeResolution).not.toHaveBeenCalled();
    expect(mockBoot).toHaveBeenCalledWith(
      'dspi',
      join(profile.dir, 'cordis.yml'),
      [{ insert: [{ id: 'dspi', name: 'dspi', config: { pickSession: false } }] }],
      expect.any(Function)
    );
    expect(fakeHost.provide).toHaveBeenCalledWith(
      'profileContext',
      expect.objectContaining({ name: 'default' })
    );
    expect(fakeHost.provide).toHaveBeenCalledWith(DSH_LAUNCH_ENVIRONMENT_KEY, expect.anything());
    expect(fakeHost.provide).toHaveBeenCalledWith(
      'dspiDeferred',
      expect.objectContaining({ full: true })
    );
    expect(mockProvideCmdline).toHaveBeenCalledTimes(1);
  });

  it('commits app-ready and hands the ready service to the cmdline plugin', async () => {
    mockComposeEntries.mockReturnValue([{ id: 'dspi', name: 'dspi', config: {} }]);
    const fakeApp = makeFakeApp();
    mockBoot.mockImplementation(async (_name, _rootConfig, _patches, host) => {
      await host?.(makeFakeHost() as unknown as Context);
      return fakeApp;
    });

    await runProfile(runOptions());

    const firstCmdlineCall = mockProvideCmdline.mock.calls[0];
    if (!firstCmdlineCall) throw new Error('provideCmdline was not called');
    const cmdlineOptions = firstCmdlineCall[1] as unknown as {
      args: readonly string[];
      ready: { onReady(listener: () => void): () => void };
    };
    expect(cmdlineOptions.args).toEqual(['--flag']);
    // Boot committed ready (fiber active + loader present): onReady fires at once.
    let fired = false;
    cmdlineOptions.ready.onReady(() => {
      fired = true;
    });
    expect(fired).toBe(true);
  });

  it('uses the runtime resolution and installs signal handlers when non-interactive', async () => {
    mockComposeEntries.mockReturnValue([{ id: 'dspi', name: 'dspi', config: { command: 'ask' } }]);
    const onSpy = vi.spyOn(process, 'on').mockImplementation(() => process);
    mockBoot.mockResolvedValue(makeFakeApp());

    await runProfile(runOptions());

    expect(mockCreateRuntimeResolution).toHaveBeenCalledTimes(1);
    expect(mockBoot).toHaveBeenCalledWith(
      'dspi',
      join(profile.dir, 'cordis.yml'),
      [],
      expect.any(Function)
    );
    expect(onSpy).toHaveBeenCalledWith('SIGTERM', expect.any(Function));
    expect(onSpy).toHaveBeenCalledWith('SIGINT', expect.any(Function));
  });

  it('encodes the profile name into the user agent suffix', async () => {
    mockComposeEntries.mockReturnValue([{ id: 'dspi', name: 'dspi', config: {} }]);
    mockBoot.mockResolvedValue(makeFakeApp());

    await runProfile(runOptions('a b'));

    expect(process.env.DSH_USER_AGENT_SUFFIX).toBe('dsh-profile/a%20b');
  });

  it('disposes the proxy and rethrows when boot fails', async () => {
    mockComposeEntries.mockReturnValue([{ id: 'dspi', name: 'dspi', config: {} }]);
    mockBoot.mockRejectedValue(new Error('boot failed'));

    await expect(runProfile(runOptions())).rejects.toThrow('boot failed');
    expect(disposeProxy).toHaveBeenCalledTimes(1);
  });

  it('raises an AggregateError when boot and cleanup both fail', async () => {
    const cleanupError = new Error('cleanup failed');
    mockComposeEntries.mockReturnValue([{ id: 'dspi', name: 'dspi', config: {} }]);
    mockBoot.mockRejectedValue(new Error('boot failed'));
    disposeProxy.mockRejectedValue(cleanupError);

    await expect(runProfile(runOptions())).rejects.toBeInstanceOf(AggregateError);
    await expect(runProfile(runOptions())).rejects.toThrow(
      'dspi: profile startup and cleanup failed'
    );
  });

  it('the fail-loud callback disposes the live app fiber', async () => {
    mockComposeEntries.mockReturnValue([{ id: 'dspi', name: 'dspi', config: {} }]);
    const dispose = vi.fn(() => Promise.resolve());
    mockBoot.mockResolvedValue({
      fiber: { state: 2, dispose },
      get: vi.fn(() => ({ loaded: true })),
    } as unknown as Context);

    await runProfile(runOptions());

    const installFailLoud = vi.mocked(dshAppBoot.installFailLoud);
    const callback = installFailLoud.mock.calls.at(-1)?.[2] as (() => Promise<void>) | undefined;
    expect(callback).toBeInstanceOf(Function);
    await callback?.();
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('the cmdline exit callback disposes the app and records the exit code', async () => {
    mockComposeEntries.mockReturnValue([
      { id: 'dspi', name: 'dspi', config: { pickSession: false } },
    ]);
    const dispose = vi.fn(() => Promise.resolve());
    const fakeApp = {
      fiber: { state: 2, dispose },
      get: vi.fn(() => ({ loaded: true })),
    };
    const fakeHost = makeFakeHost();
    mockBoot.mockImplementation(async (_name, _rootConfig, _patches, host) => {
      await host?.(fakeHost as unknown as Context);
      return fakeApp as unknown as Context;
    });
    const priorExitCode = process.exitCode;

    await runProfile(runOptions());

    const cmdlineOptions = vi.mocked(provideCmdline).mock.calls.at(-1)?.[1] as {
      exit(code: number): void;
    };
    cmdlineOptions.exit(3);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(dispose).toHaveBeenCalled();
    expect(disposeProxy).toHaveBeenCalled();
    expect(process.exitCode).toBe(3);
    process.exitCode = priorExitCode;
  });

  it('SIGINT during a non-interactive boot interrupts and force-exits', async () => {
    mockComposeEntries.mockReturnValue([{ id: 'dspi', name: 'dspi', config: { command: 'ask' } }]);
    const dispose = vi.fn(() => Promise.resolve());
    mockBoot.mockResolvedValue({
      fiber: { state: 2, dispose },
      get: vi.fn(() => ({ loaded: true })),
    } as unknown as Context);
    let sigint: (() => void) | undefined;
    let sigterm: (() => void) | undefined;
    const onSpy = vi.spyOn(process, 'on').mockImplementation(((
      event: string,
      handler: () => void
    ) => {
      if (event === 'SIGINT') sigint = handler;
      if (event === 'SIGTERM') sigterm = handler;
      return process;
    }) as never);
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);

    await runProfile(runOptions());
    expect(sigint).toBeInstanceOf(Function);
    expect(sigterm).toBeInstanceOf(Function);

    sigint?.();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(dispose).toHaveBeenCalled();
    expect(exitSpy).toHaveBeenCalledWith(130);
    onSpy.mockRestore();
    exitSpy.mockRestore();
  });

  it('SIGTERM force-exits with code 0 after disposing', async () => {
    mockComposeEntries.mockReturnValue([{ id: 'dspi', name: 'dspi', config: { command: 'ask' } }]);
    const dispose = vi.fn(() => Promise.resolve());
    mockBoot.mockResolvedValue({
      fiber: { state: 2, dispose },
      get: vi.fn(() => ({ loaded: true })),
    } as unknown as Context);
    let sigterm: (() => void) | undefined;
    const onSpy = vi.spyOn(process, 'on').mockImplementation(((
      event: string,
      handler: () => void
    ) => {
      if (event === 'SIGTERM') sigterm = handler;
      return process;
    }) as never);
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);

    await runProfile(runOptions());
    expect(sigterm).toBeInstanceOf(Function);

    sigterm?.();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(dispose).toHaveBeenCalled();
    expect(exitSpy).toHaveBeenCalledWith(0);
    onSpy.mockRestore();
    exitSpy.mockRestore();
  });

  it('reports proxy setup messages through the environment reporter', async () => {
    mockComposeEntries.mockReturnValue([{ id: 'dspi', name: 'dspi', config: {} }]);
    mockBoot.mockResolvedValue(makeFakeApp());
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    await runProfile(runOptions());

    const report = vi.mocked(installProxyFromEnvironment).mock.calls.at(-1)?.[1] as
      | ((message: string) => void)
      | undefined;
    expect(report).toBeInstanceOf(Function);
    report?.('proxy warning');
    expect(stderrSpy).toHaveBeenCalledWith('dspi: proxy warning\n');
    stderrSpy.mockRestore();
  });

  it('force-exits when cleanup fails on top of a failing app fiber', async () => {
    mockComposeEntries.mockReturnValue([
      { id: 'dspi', name: 'dspi', config: { pickSession: false } },
    ]);
    const dispose = vi.fn(() => Promise.reject(new Error('fiber dispose failed')));
    const fakeApp = {
      fiber: { state: 2, dispose },
      get: vi.fn(() => ({ loaded: true })),
    };
    const fakeHost = makeFakeHost();
    mockBoot.mockImplementation(async (_name, _rootConfig, _patches, host) => {
      await host?.(fakeHost as unknown as Context);
      return fakeApp as unknown as Context;
    });
    disposeProxy.mockRejectedValue(new Error('proxy dispose failed'));
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);

    await runProfile(runOptions());

    const cmdlineOptions = vi.mocked(provideCmdline).mock.calls.at(-1)?.[1] as {
      exit(code: number): void;
    };
    const priorExitCode = process.exitCode;
    cmdlineOptions.exit(7);
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Both releases failed → the AggregateError path forces the exit code.
    expect(exitSpy).toHaveBeenCalledWith(7);
    process.exitCode = priorExitCode;
    exitSpy.mockRestore();
  });

  it('disables deferred rows in the boot patches for interactive non-full-defer runs', async () => {
    // Interactive with pickSession:true turns full-defer off, so the runtime
    // resolution runs and every DEFERRED_ENTRY_IDS row is disabled in the
    // boot patches. (Non-interactive runs defer nothing — the list is empty.)
    mockComposeEntries.mockReturnValue([
      { id: 'dspi', name: 'dspi', config: { pickSession: true } },
      { id: 'skill', name: 'skill', disabled: false },
      { id: 'otel', name: 'otel', disabled: false },
      { id: 'unrelated-row', name: 'unrelated', disabled: false },
    ]);
    mockBoot.mockResolvedValue(makeFakeApp());

    await runProfile(runOptions());

    const bootPatches = mockBoot.mock.calls.at(-1)?.[2] as
      | { insert?: unknown[]; disabled?: boolean; id?: string }[]
      | undefined;
    expect(bootPatches).toBeDefined();
    const disabled = bootPatches?.filter((patch) => patch.disabled === true);
    expect(disabled?.map((patch) => patch.id).sort()).toEqual(['otel', 'skill']);
    // Non-deferred rows are untouched (no disabled flag on them).
    expect(
      bootPatches?.some((patch) => patch.id === 'unrelated-row' && patch.disabled === true)
    ).toBe(false);
  });

  it('percent-encodes parentheses in the profile name suffix', async () => {
    mockComposeEntries.mockReturnValue([{ id: 'dspi', name: 'dspi', config: {} }]);
    mockBoot.mockResolvedValue(makeFakeApp());

    await runProfile(runOptions('team(x)'));

    expect(process.env.DSH_USER_AGENT_SUFFIX).toBe('dsh-profile/team%28x%29');
  });
});
