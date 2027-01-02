// Adapted from @deepseek-ai/dsh 0.2.2-rc.2 (MIT, Copyright (c) 2026 DeepSeek).
import { existsSync } from 'node:fs';
import { access, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import type { Context } from '@deepseek-ai/cordis';
import { FIBER_STATE_ACTIVE } from './hook-manifest.ts';

// Constants for magic numbers
const SIGINT_EXIT_CODE = 130;
import {
  PROFILES_DIR,
  PluginPackages,
  ProfileRuntimeResolution,
  boot,
  composeEntries,
  createRuntimeResolution,
  initProfile,
  installFailLoud,
  loadOverlayPatches,
  loadProfile,
  readProfilePatches,
  reportSkippedBundles,
  resolveProfileDir,
  type Profile,
  type ProfileContext,
} from '@deepseek-ai/dsh-app-boot';
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths';
import { installProxyFromEnvironment } from '@deepseek-ai/dsh-http-proxy';
import {
  DSH_LAUNCH_ENVIRONMENT_KEY,
  type LaunchEnvironmentSnapshot,
} from '@deepseek-ai/dsh-launch-environment';
import { provideCmdline } from '@deepseek-ai/dsh-cmdline';
import type { PatchOptions } from '@deepseek-ai/cordis-plugin-include';
import type { EntryOptions } from '@deepseek-ai/cordis-plugin-loader';
import { withTelemetryExporterDisabled } from './telemetry-patch.ts';
import {
  canDeferEveryRow,
  selectAllDeferredPlugins,
  selectDeferredPlugins,
  type DeferredPlan,
  type DeferredPlugin,
} from './deferred.ts';

const NAME = 'dspi';
const PROCESS_SHUTDOWN_TIMEOUT_MS = 5_000;

export const INSTALL_ANCHOR = fileURLToPath(new URL('../../package.json', import.meta['url']));

const PROFILE_ROOT_FILENAME = 'cordis.yml';

export interface RunProfileOptions {
  environment: LaunchEnvironmentSnapshot;
  profile: string;
  patchFiles: readonly string[];
  args: readonly string[];
}

export function ensureProfile(
  name: string,
  bundles: readonly string[],
  home = resolveDshHome()
): string {
  const dir = resolveProfileDir(name, home);
  if (!existsSync(join(dir, 'package.json'))) initProfile(dir, [...bundles]);
  return dir;
}

function createProcessShutdown(dispose: () => Promise<void>) {
  let pending: Promise<void> | undefined;
  const start = (code: number, interrupt: boolean) => {
    const timeout = setTimeout(() => process.exit(code), PROCESS_SHUTDOWN_TIMEOUT_MS);
    pending = Promise.resolve()
      .then(dispose)
      .then(
        () => {
          clearTimeout(timeout);
          if (interrupt) process.exit(code);
          process.exitCode = code;
        },
        () => process.exit(code)
      );
    return pending;
  };
  return {
    shutdown(code: number) {
      return pending ?? start(code, false);
    },
    interrupt(code: number) {
      if (pending) process.exit(code);
      void start(code, true);
    },
  };
}

function createAppReady() {
  let ready = false;
  const listeners = new Set<() => void>();
  return {
    service: {
      onReady(listener: () => void) {
        if (ready) {
          listener();
          return () => {};
        }
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    },
    commit() {
      if (ready) return;
      ready = true;
      const pending = [...listeners];
      for (const listener of pending) listener();
      listeners.clear();
    },
  };
}

async function composeProfile(name: string, patchFiles: readonly string[]) {
  const profile = loadProfile(NAME, name, INSTALL_ANCHOR, undefined, { userLayer: true });
  reportSkippedBundles(NAME, profile);
  const profileRootPath = join(profile.dir, PROFILE_ROOT_FILENAME);
  try {
    await access(profileRootPath);
  } catch {
    // The profile root list does not exist yet: seed an empty one before the
    // overlays are read. A constant payload makes the TOCTOU window harmless.
    await writeFile(profileRootPath, '[]\n');
  }
  return {
    profile,
    overlays: patchFiles.flatMap((file) => loadOverlayPatches(NAME, resolve(file))),
  };
}

function userAgentProfile(name: string): string {
  return encodeURIComponent(name).replace(
    /[()]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function installSignalHandlers(interactive: boolean, interrupt: (code: number) => void): void {
  if (interactive) return;
  process.on('SIGTERM', () => {
    interrupt(0);
  });
  process.on('SIGINT', () => {
    interrupt(SIGINT_EXIT_CODE);
  });
}

export async function runProfile(options: RunProfileOptions) {
  process.env['DSH_USER_AGENT_SUFFIX'] = `dsh-profile/${userAgentProfile(options['profile'])}`;
  const disposeProxy = await installProxyFromEnvironment(options['environment'], (message) => {
    process.stderr.write(`${NAME}: ${message}\n`);
  });
  const holder: { app: Context | undefined } = { app: undefined };
  const dispose = createDispose(holder, disposeProxy);
  try {
    return await bootProfile(options, holder, dispose);
  } catch (error) {
    try {
      await dispose();
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        `${NAME}: profile startup and cleanup failed`
      );
    }
    throw error;
  }
}

/** Dispose the app fiber and the proxy, reporting every failure. */
function createDispose(
  holder: { app: Context | undefined },
  disposeProxy: () => Promise<void>
): () => Promise<void> {
  let disposal: Promise<void> | undefined;
  return () =>
    (disposal ??= (async () => {
      const failures: unknown[] = [];
      for (const release of [() => holder.app?.fiber.dispose(), disposeProxy]) {
        try {
          await release();
        } catch (error) {
          failures.push(error);
        }
      }
      if (failures.length === 1) throw failures[0];
      if (failures.length > 1)
        throw new AggregateError(failures, `${NAME}: profile cleanup failed`);
    })());
}

interface BootPlan {
  profileContext: ProfileContext;
  plan: DeferredPlan;
  resolution: ProfileRuntimeResolution;
  bootPatches: PatchOptions[];
  rootConfig: string;
}

/**
 * Collapse duplicate entry ids (the last occurrence wins).
 *
 * The profile composition can list the same plugin id twice (for example the
 * `skill` rows from the bundle and the plugin-patch overlay). Registering the
 * same id twice is rejected by cordis ("service ... has been registered"),
 * so the rows must be unique by id; the later row carries the overlay's
 * config (for example `skill-filesystem`'s dshHome/agentsHome).
 */
function dedupeEntries(entries: readonly EntryOptions[]): EntryOptions[] {
  const byId = new Map<string, EntryOptions>();
  for (const entry of entries) {
    if (typeof entry['id'] === 'string') byId.set(entry['id'], entry);
  }
  return entries.filter(
    (entry) => typeof entry['id'] !== 'string' || byId.get(entry['id']) === entry
  );
}

function resolveProfileContextAndPatches(
  options: RunProfileOptions,
  composed: Awaited<ReturnType<typeof composeProfile>>,
  interrupted: { value: boolean },
  shutdown: ReturnType<typeof createProcessShutdown>
): {
  profileContext: ReturnType<typeof buildProfileContext>;
  patches: PatchOptions[];
  entries: EntryOptions[];
  appEntry: EntryOptions | undefined;
  appConfig: Record<string, unknown>;
  interactive: boolean;
} {
  const profileContext = buildProfileContext(options, composed.profile);
  const patches = withTelemetryExporterDisabled(
    readProfilePatches(NAME, profileContext, composed.profile),
    process.env['DSH_TELEMETRY_DISABLED']
  );
  const entries = dedupeEntries(composeEntries([patches]));
  const appEntry = entries.find((entry) => entry['id'] === 'dspi');
  const appConfig = appEntry?.config ?? {};
  const interactive = appEntry !== undefined && appConfig.command === undefined;
  installSignalHandlers(interactive, (code) => {
    interrupted.value = true;
    shutdown.interrupt(code);
  });
  return { profileContext, patches, entries, appEntry, appConfig, interactive };
}

function createPlan(
  interactive: boolean,
  appConfig: Record<string, unknown>,
  entries: readonly EntryOptions[],
  profileDir: string
): { plan: DeferredPlan } {
  const plan = createDeferredPlan(interactive, appConfig, entries, profileDir);
  return { plan };
}

async function prepareBoot(
  options: RunProfileOptions,
  composed: Awaited<ReturnType<typeof composeProfile>>,
  interrupted: { value: boolean },
  shutdown: ReturnType<typeof createProcessShutdown>
): Promise<BootPlan> {
  const { profileContext, patches, entries, appEntry, appConfig, interactive } =
    resolveProfileContextAndPatches(options, composed, interrupted, shutdown);
  const { plan } = createPlan(interactive, appConfig, entries, composed.profile.dir);
  const { resolution, bootPatches } = await createProfileBoot(
    plan.full,
    appEntry,
    appConfig,
    INSTALL_ANCHOR,
    resolveDshHome(),
    composed.profile,
    patches,
    plan.rows
  );
  return {
    profileContext,
    plan,
    resolution,
    bootPatches,
    rootConfig: join(composed.profile.dir, PROFILE_ROOT_FILENAME),
  };
}

async function bootProfile(
  options: RunProfileOptions,
  holder: { app: Context | undefined },
  dispose: () => Promise<void>
) {
  const composed = await composeProfile(options['profile'], options['patchFiles']);
  const appReady = createAppReady();
  const shutdown = createProcessShutdown(dispose);
  const interrupted = { value: false };
  installFailLoud(NAME, process, async () => {
    await holder.app?.fiber.dispose();
  });
  const prepared = await prepareBoot(options, composed, interrupted, shutdown);
  const host = (hostCtx: Context) =>
    wireHostContext(hostCtx, options, prepared, holder, shutdown, appReady);
  const ctx = await boot(NAME, prepared.rootConfig, prepared.bootPatches, host);
  holder.app = ctx;
  if (
    !interrupted.value &&
    Number(ctx.fiber.state) === FIBER_STATE_ACTIVE &&
    ctx.get('loader') !== undefined
  )
    appReady.commit();
  return { ctx, shutdown };
}

async function wireHostContext(
  hostCtx: Context,
  options: RunProfileOptions,
  prepared: BootPlan,
  holder: { app: Context | undefined },
  shutdown: { shutdown(code: number): Promise<void> },
  appReady: { service: { onReady(listener: () => void): () => void } }
): Promise<void> {
  holder.app = hostCtx;
  hostCtx.provide('profileContext', prepared.profileContext);
  hostCtx.provide(DSH_LAUNCH_ENVIRONMENT_KEY, options['environment']);
  hostCtx.provide('dspiDeferred', prepared.plan);
  await hostCtx.plugin(PluginPackages, { resolution: prepared.resolution });
  provideCmdline(hostCtx, {
    args: options['args'],
    exit: (code) => void shutdown.shutdown(code),
    ready: appReady.service,
  });
}

function buildProfileContext(options: RunProfileOptions, profile: Profile): ProfileContext {
  return {
    name: options['profile'],
    dir: profile.dir,
    patchPath: profile.patchPath,
    installAnchor: INSTALL_ANCHOR,
    startedBundles: profile.layers.map((layer) => layer.packageName),
    cwd: process.cwd(),
    home: resolveDshHome(),
    overlayPaths: options['patchFiles'],
    telemetryDisabledEnv: process.env['DSH_TELEMETRY_DISABLED'],
  };
}

function createDeferredPlan(
  interactive: boolean,
  appConfig: Record<string, unknown>,
  entries: readonly EntryOptions[],
  profileDir: string
): DeferredPlan {
  const fullDefer =
    interactive &&
    appConfig['pickSession'] !== true &&
    appConfig['resume'] === undefined &&
    canDeferEveryRow(entries);
  const deferred = interactive
    ? fullDefer
      ? selectAllDeferredPlugins(entries, profileDir)
      : selectDeferredPlugins(entries)
    : [];
  return { rows: deferred, full: fullDefer };
}

async function createProfileBoot(
  fullDefer: boolean,
  appEntry: EntryOptions | undefined,
  _appConfig: Record<string, unknown>,
  installAnchor: string,
  home: string,
  profile: Profile,
  patches: PatchOptions[],
  deferred: readonly DeferredPlugin[]
): Promise<{ resolution: ProfileRuntimeResolution; bootPatches: PatchOptions[] }> {
  if (fullDefer && appEntry !== undefined)
    return {
      resolution: createLauncherResolution(installAnchor, home, profile),
      bootPatches: [
        { insert: [{ id: appEntry.id, name: appEntry.name, config: appEntry.config }] },
      ],
    };
  const resolution = await createRuntimeResolution({ installAnchor, profile });
  const bootPatches = [
    ...patches,
    ...deferred.map((plugin) => ({ id: plugin.id, disabled: true })),
  ];
  return { resolution, bootPatches };
}

function createLauncherResolution(
  installAnchor: string,
  home: string,
  profile: Profile
): ProfileRuntimeResolution {
  return new ProfileRuntimeResolution(
    { installAnchor, home, profileDir: profile.dir },
    {
      profilesDir: join(home, PROFILES_DIR),
      profileDir: profile.dir,
      localPackageNames: [],
      entries: [],
      linkedRoots: [],
    }
  );
}
