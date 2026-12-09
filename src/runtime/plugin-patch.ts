import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { resolveAgentsHome, resolveDshHome } from '@deepseek-ai/dsh-home-paths';
import type { PluginOptions } from '../plugin.ts';

/**
 * The plugin entry, resolved from this module's location rather than a fixed
 * relative path: source runs live at `src/plugin.ts` next to the launcher,
 * the bundle ships `dist/plugin.mjs` beside `dist/cli.mjs`, and both must
 * resolve no matter which directory this file is loaded from.
 */
function pluginEntryPath(): string {
  let dir = fileURLToPath(new URL('.', import.meta.url));
  for (let depth = 0; depth < 4; depth += 1) {
    for (const name of ['plugin.ts', 'plugin.mjs']) {
      const candidate = join(dir, name);
      if (existsSync(candidate)) return candidate;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return join(fileURLToPath(new URL('.', import.meta.url)), 'plugin.mjs');
}

// Mount the SDK app services without its Office dependencies.
export function profilePatch(appService: string) {
  return [
    {
      id: 'system-prompt',
      config: { personaPrefix: 'You are a coding agent powered by the {{model}} model.' },
    },
    { id: 'session-title-llm', disabled: true },
    { id: 'hmr', disabled: true },
    { id: 'tool-plugin-manager', disabled: false },
    {
      insert: [
        { id: 'connection', name: '@deepseek-ai/dsh-client-connection' },
        { id: 'file-upload', name: '@deepseek-ai/dsh-client-file-upload' },
        { id: 'workspace', name: '@deepseek-ai/dsh-workspace' },
        { id: 'schedule', name: '@deepseek-ai/dsh-schedule', inject: [appService] },
        { id: 'time-context', name: '@deepseek-ai/dsh-time-context' },
        { id: 'tool-schedule', name: '@deepseek-ai/dsh-tool-schedule' },
        { id: 'tool-ask-user', name: '@deepseek-ai/dsh-tool-ask-user' },
        { id: 'present', name: '@deepseek-ai/dsh-tool-present' },
        { id: 'file-reference-local', name: '@deepseek-ai/dsh-file-reference-local' },
        {
          id: 'deliverable-file-references',
          name: '@deepseek-ai/dsh-deliverable-file-references',
        },
        // Services `runtime.ts` exposes getters for that `@deepseek-ai/dsh-base`
        // does not include as a row. Without these the getters can only ever
        // report "not attached yet": `ctx.get` looks up cordis keys, and a key
        // no plugin ever provides is undefined no matter how long boot waits.
        // (`ctx.fs` is already covered — the base profile's `fs-sandbox` row is
        // the filesystem provider.)
        { id: 'mcp-manager', name: '@deepseek-ai/dsh-mcp-manager' },
        { id: 'session-reference', name: '@deepseek-ai/dsh-session-reference' },
        { id: 'action-cards', name: '@deepseek-ai/dsh-action-cards' },
        // Medium priority. `computerUse` follows the upstream
        // `cua-bundle` row id: the package default-exports the registry
        // Service, so cordis mounts it as a row the same way it mounts
        // `dsh-plugin-manager`.
        { id: 'computer-use', name: '@deepseek-ai/dsh-computer-use' },
        { id: 'plugin-market', name: '@deepseek-ai/dsh-plugin-market' },
        // Low priority.
        { id: 'plugin-recommendations', name: '@deepseek-ai/dsh-plugin-recommendations' },
        { id: 'office-kit', name: '@deepseek-ai/dsh-office-kit' },
        // Skills: the agent skill registry, a filesystem provider, and the tool
        // wrapper so the Runtime can expose `skills` to the TUI.
        { id: 'skill', name: '@deepseek-ai/dsh-skill' },
        {
          id: 'skill-filesystem',
          name: '@deepseek-ai/dsh-skill-filesystem',
          config: {
            dshHome: resolveDshHome(),
            agentsHome: resolveAgentsHome(),
            bundledSkillDir: '',
          },
        },
        { id: 'tool-skill', name: '@deepseek-ai/dsh-tool-skill' },
      ],
    },
  ];
}

export function pluginPatch(config: PluginOptions = {}) {
  return [
    ...profilePatch('lazydshApp'),
    {
      insert: [
        {
          id: 'lazydsh',
          name: pluginEntryPath(),
          config,
        },
      ],
    },
  ];
}
