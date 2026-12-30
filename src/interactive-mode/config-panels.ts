/**
 * Config browser panel extracted from `ui-panels.ts`.
 */
import { homedir } from 'node:os';
import { getAvailableThemes } from './theme/theme.ts';
import {
  ConfigSelectorComponent,
  builtinThemeRows,
  namespaceConfigRow,
  skillConfigRow,
  type ConfigNamespaceDescriptor,
  type ConfigRow,
  type ConfigSkillRecord,
} from './components/config-selector.ts';
import { describeError } from './panel-stack.ts';
import { openThemePicker } from './pref-panels.ts';
import type { UIContext } from './ui-types.ts';

/**
 * Config browser — the live `/config` panel.
 *
 * Reads the live DSH configuration sources the UI layer can reach without
 * importing DSH service types, and hands their rows to the config browser
 * (`components/config-selector.ts`), which groups them origin → scope → source:
 * - settings namespaces — `runtime.ctx.get('settings').describe()`, one row per
 *   profile plugin row that carries a config form
 * - skills — `runtime.ctx.get('skills').list()`, whose records carry the
 *   discovery source that separates the user and project scope groups
 * - themes — the built-in theme registry
 *
 * Selecting a namespace reports where it is edited (the profile's patch file);
 * a theme row hands over to the theme picker. A source whose runtime service
 * is not attached (deferred rows) degrades to a notice on the panel; when no
 * source is attached at all, the whole browser degrades to the same notice the
 * old selector printed, and nothing throws.
 */
/** The config browser's synchronous sources: theme rows, namespaces, skills. */
function collectConfigSources(ctx: UIContext): {
  rows: ConfigRow[];
  notices: string[];
  skills:
    | { list(options?: { cwd?: string; signal?: AbortSignal }): Promise<ConfigSkillRecord[]> }
    | undefined;
  settingsAvailable: boolean;
} {
  const notices: string[] = [];
  const rows: ConfigRow[] = [...builtinThemeRows(getAvailableThemes())];
  const settings = ctx.runtime.ctx.get('settings') as
    | { describe(options?: { redactSecrets?: boolean }): ConfigNamespaceDescriptor[] }
    | undefined;
  if (settings === undefined) {
    notices.push('Settings namespaces unavailable — the settings service is not loaded yet.');
  } else {
    let descriptors: ConfigNamespaceDescriptor[] = [];
    try {
      descriptors = settings.describe({ redactSecrets: true });
    } catch (error) {
      notices.push(`Could not read settings namespaces: ${describeError(error)}`);
    }
    if (descriptors.length === 0) notices.push('No configurable plugin rows in this profile.');
    for (const descriptor of descriptors) rows.push(namespaceConfigRow(descriptor));
  }
  const skills = ctx.runtime.ctx.get('skills') as
    | {
        list(options?: { cwd?: string; signal?: AbortSignal }): Promise<ConfigSkillRecord[]>;
      }
    | undefined;
  if (skills === undefined) {
    notices.push('Skills unavailable — the skills registry is not loaded yet.');
  }
  return { rows, notices, skills, settingsAvailable: settings !== undefined };
}

/** The config browser panel, with each row kind routed to its own surface. */
function createConfigBrowser(
  ctx: UIContext,
  rows: ConfigRow[],
  notices: string[],
  discovery: AbortController
): ConfigSelectorComponent {
  return new ConfigSelectorComponent({
    rows,
    home: homedir(),
    notices,
    maxVisible: ConfigSelectorComponent.maxVisibleForRows(ctx.tui.terminal.rows),
    onSelect: (row) => {
      ctx.dismissPanel();
      discovery.abort();
      if (row.kind === 'themes') {
        openThemePicker(ctx);
        return;
      }
      if (row.kind === 'skills') {
        ctx.add(
          'Skills',
          `${row.id} — ${row.description ?? 'skill'} · invoke with /skill:${row.id} · ${row.path ?? 'registered at runtime'}`
        );
        return;
      }
      void ctx.runBusy(async () => {
        ctx.add('Config', `${row.id} — edit it in your profile's patch file (cordis.patch.yml).`);
      });
    },
    onCancel: () => {
      discovery.abort();
      ctx.dismissPanel();
    },
    onExit: () => {
      discovery.abort();
      ctx.dismissPanel(true);
    },
  });
}

/** The lazy skill rows: the panel opens synchronous, the registry fills in. */
function fillConfigSkillRows(
  browser: ConfigSelectorComponent,
  rows: ConfigRow[],
  skills: { list(options?: { cwd?: string; signal?: AbortSignal }): Promise<ConfigSkillRecord[]> },
  ctx: UIContext,
  discovery: AbortController
): void {
  void (async () => {
    let skillRows: ConfigRow[] = [];
    try {
      const listed = await skills.list({ cwd: ctx.options.cwd, signal: discovery.signal });
      skillRows = listed.map(skillConfigRow);
    } catch (error) {
      if (!discovery.signal.aborted) {
        ctx.add('Config', `Could not read skills: ${describeError(error)}`);
      }
      return;
    }
    if (discovery.signal.aborted) return;
    browser.setRows([...rows, ...skillRows]);
    ctx.tui.requestRender();
  })();
}

export async function openConfigSelector(ctx: UIContext): Promise<void> {
  const { rows, notices, skills, settingsAvailable } = collectConfigSources(ctx);
  // With neither source the browser would be an empty frame — refuse instead.
  if (!settingsAvailable && skills === undefined) {
    ctx.add('Config', 'Config browser unavailable — the settings service is not loaded yet.');
    return;
  }
  // Skills discovery is lazy: the panel opens with the synchronous sources and
  // fills the skill rows once the registry answers (or not, if it was closed).
  const discovery = new AbortController();
  const browser = createConfigBrowser(ctx, rows, notices, discovery);
  // The dismissal path is the browser's own onCancel/onExit handlers (see
  // createConfigBrowser), which also abort the lazy fill — showing first and
  // filling after is the panel's design, not a leaked overlay.
  // oxlint-disable-next-line dspi/panel-dismiss-in-finally
  ctx.showPanel(browser);
  if (skills === undefined) return;
  fillConfigSkillRows(browser, rows, skills, ctx, discovery);
}
