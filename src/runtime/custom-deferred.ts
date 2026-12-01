/**
 * Custom (user-written) plugin activation for lazydsh.
 *
 * Phase 3 of the boot sequence: runs after DSH core deferred plugins are
 * mounted. Reads plugin definitions from a user config file so you can add
 * new plugins without touching lazydsh source code.
 *
 * Config file: `~/.config/lazydsh/custom-plugins.json` (or override via env
 * `LAZYDSH_CUSTOM_PLUGINS`).
 *
 * Config shape:
 * [
 *   { "id": "goal-hook", "name": "@lazydsh/plugin-goal-hook", "enabled": true, "config": { ... } },
 *   { "id": "my-plugin",   "name": "@myorg/some-plugin",   "enabled": true, "config": { ... } }
 * ]
 */

import type { Context, Plugin } from "@deepseek-ai/cordis";
import { interpolate } from "@deepseek-ai/cordis-plugin-loader";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Project root, resolved from this module's location (src/runtime/ → root). */
const PROJECT_ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));

export interface CustomPluginEntry {
  id: string;
  name: string;
  enabled?: boolean;
  config?: unknown;
  inject?: unknown;
}

/** Candidate config paths, in priority order (first readable wins). */
async function resolveConfigPath(): Promise<string | undefined> {
  const candidates = [
    process.env.LAZYDSH_CUSTOM_PLUGINS,
    join(homedir(), ".config", "lazydsh", "custom-plugins.json"),
    join(PROJECT_ROOT, "config", "custom-plugins.json"),
    join(process.cwd(), "config", "custom-plugins.json"),
  ];
  for (const candidate of candidates) {
    if (candidate === undefined || candidate === "") continue;
    if (await fileExists(candidate)) return candidate;
  }
  return undefined;
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await readFile(path, "utf8");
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
    const raw = await readFile(path, "utf8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter((entry) => entry.enabled !== false) // default: enabled = true
      .map((entry) => ({
        id: String(entry.id),
        name: String(entry.name ?? `@lazydsh/plugin-${String(entry.id)}`),
        config: entry.config,
        inject: entry.inject,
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
          ACTIVATION_TIMEOUT_MS,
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
export async function activateCustomPlugins(
  ctx: Context,
  onProgress?: (loaded: number, total: number, id: string) => void,
  configPath?: string,
): Promise<void> {
  const plugins = await loadCustomPlugins(configPath);
  if (plugins.length === 0) return;

  const root = ctx.root;
  const total = plugins.length;
  let loaded = 0;

  const results = await Promise.allSettled(
    plugins.map(async (plugin) => {
      const namespace = await import(plugin.name);
      // Two plugin shapes are supported:
      // 1. Named exports (`export const inject`, `export function apply`) — the
      //    whole namespace is the plugin object (the DSH pattern).
      // 2. A default export whose function carries its own `inject` property.
      const base = (namespace as { default?: Plugin }).default ?? (namespace as Plugin);
      const staticInject = (namespace as { inject?: readonly string[] }).inject;
      const merged = [
        ...((base as { inject?: readonly string[] }).inject ?? []),
        ...(staticInject ?? []),
        ...(Array.isArray(plugin.inject) ? plugin.inject : []),
      ];
      const pluginModule =
        merged.length > 0 ? ({ ...(base as object), inject: merged } as Plugin) : base;

      await withinTimeout(root.plugin(pluginModule, interpolate(root, plugin.config)), plugin.id);
      loaded += 1;
      onProgress?.(loaded, total, plugin.id);
    }),
  );

  results.forEach((result, index) => {
    if (result.status === "rejected") {
      ctx.logger.warn(`lazydsh: custom plugin ${plugins[index].id} failed`, result.reason);
    }
  });
}
