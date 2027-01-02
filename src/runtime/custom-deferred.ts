/**
 * Custom (user-written) plugin activation for dspi.
 *
 * Phase 3 of the boot sequence: runs after DSH core deferred plugins are
 * mounted. Reads plugin definitions from a user config file so you can add
 * new plugins without touching dspi source code.
 *
 * Config file: `~/.config/dspi/custom-plugins.json` (or override via env
 * `LAZYDSH_CUSTOM_PLUGINS`).
 *
 * Config shape:
 * [
 *   { "id": "my-plugin", "name": "@myorg/my-plugin", "enabled": true, "config": { ... } },
 *   { "id": "my-plugin",   "name": "@myorg/some-plugin",   "enabled": true, "config": { ... } }
 * ]
 */

import { Context, type Plugin } from '@deepseek-ai/cordis';
import { interpolate } from '@deepseek-ai/cordis-plugin-loader';
import type { HookGrant } from './hook-manifest.ts';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Project root, resolved from this module's location (src/runtime/ → root). */
const PROJECT_ROOT = dirname(dirname(dirname(fileURLToPath(import.meta['url']))));

export interface CustomPluginEntry {
  id: string;
  name: string;
  enabled?: boolean;
  /** When true, the extension UI context is passed to the plugin config so it can show dialogs/widgets. */
  ui?: boolean;
  /** When true, the hook host is passed so the plugin can declare a HookManifest. */
  hooks?: boolean;
  config?: unknown;
  inject?: unknown;
}

/** Candidate config paths, in priority order (first readable wins). */
async function resolveConfigPath(): Promise<string | undefined> {
  const candidates = [
    process.env['LAZYDSH_CUSTOM_PLUGINS'],
    join(homedir(), '.config', 'dspi', 'custom-plugins.json'),
    join(PROJECT_ROOT, 'config', 'custom-plugins.json'),
    join(process.cwd(), 'config', 'custom-plugins.json'),
  ];
  for (const candidate of candidates) {
    if (candidate === undefined || candidate === '') continue;
    if (await fileExists(candidate)) return candidate;
  }
  return undefined;
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await readFile(path, 'utf8');
    return true;
  } catch {
    return false;
  }
}

/**
 * Read custom plugin definitions from config file.
 * Entries with `enabled: false` are skipped. Missing file returns [].
 */
export async function loadCustomPlugins(configPath?: string): Promise<CustomPluginEntry[]> {
  const path = configPath ?? (await resolveConfigPath());
  if (path === undefined) return [];

  try {
    const raw = await readFile(path, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter((entry) => entry['enabled'] !== false) // default: enabled = true
      .map((entry) => ({
        id: String(entry['id']),
        name: String(entry['name'] ?? `@dspi/plugin-${String(entry['id'])}`),
        enabled: entry['enabled'],
        ui: entry['ui'] === true,
        hooks: entry['hooks'] === true,
        config: entry['config'],
        inject: entry['inject'],
      }));
  } catch {
    return [];
  }
}

/** A late plugin that never becomes ready must not block the first session. */
const ACTIVATION_TIMEOUT_MS = 5_000;

async function withinTimeout<T>(promise: PromiseLike<T>, id: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`custom plugin ${id} timed out`)),
          ACTIVATION_TIMEOUT_MS
        );
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * Phase 3: Import and apply user-written plugins on the root context.
 * Runs after `activateDeferredPlugins` so DSH core tools/services are ready first.
 * Failures are reported but do not take down the TUI.
 *
 * This function does NOT know any plugin name in advance — it reads the
 * config file and mounts whatever is listed there.
 */
/** Minimal grant surface a host must expose to be handed to a plugin. */
type HookGrantLike = HookGrant;

export async function activateCustomPlugins(
  ctx: Context,
  onProgress?: (loaded: number, total: number, id: string) => void,
  configPath?: string,
  extensionUi?: unknown,
  hookHost?: { grant: (id: string, manifest: never) => HookGrantLike }
): Promise<void> {
  const plugins = await loadCustomPlugins(configPath);
  if (plugins.length === 0) return;

  const root = ctx[Context.root];
  const total = plugins.length;
  let loaded = 0;

  const results = await Promise.allSettled(
    plugins.map(async (plugin) => {
      await activateCustomPlugin(ctx, root, plugin, extensionUi, hookHost);
      loaded += 1;
      onProgress?.(loaded, total, plugin.id);
    })
  );

  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      ctx.logger.warn(`dspi: custom plugin ${plugins[index]!.id} failed`, result.reason);
    }
  });
}

async function activateCustomPlugin(
  _ctx: Context,
  root: Context,
  plugin: CustomPluginEntry,
  extensionUi?: unknown,
  hookHost?: { grant: (id: string, manifest: never) => HookGrantLike }
): Promise<void> {
  const namespace = await import(plugin.name);
  const pluginModule = buildPluginModule(namespace, plugin.inject);
  const pluginConfig = buildPluginConfig(plugin.config, plugin, extensionUi, hookHost);

  await withinTimeout(root.plugin(pluginModule, interpolate(root, pluginConfig)), plugin.id);
}

function buildPluginModule(namespace: unknown, pluginInject: CustomPluginEntry['inject']): Plugin {
  const base = (namespace as { default?: Plugin }).default ?? (namespace as Plugin);
  const staticInject = (namespace as { inject?: readonly string[] }).inject;
  const merged = [
    ...((base as { inject?: readonly string[] }).inject ?? []),
    ...(staticInject ?? []),
    ...(Array.isArray(pluginInject) ? pluginInject : []),
  ];
  return merged.length > 0 ? ({ ...(base as object), inject: merged } as Plugin) : base;
}

function buildPluginConfig(
  baseConfig: CustomPluginEntry['config'],
  plugin: CustomPluginEntry,
  extensionUi?: unknown,
  hookHost?: { grant: (id: string, manifest: never) => HookGrantLike }
): Record<string, unknown> {
  const config = baseConfig ?? {};
  let merged =
    plugin.ui && extensionUi !== undefined
      ? { ...(config as Record<string, unknown>), extensionUi }
      : config;
  if (plugin.hooks === true && hookHost !== undefined) {
    merged = { ...merged, hookHost };
  }
  return merged as Record<string, unknown>;
}
