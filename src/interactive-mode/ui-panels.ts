/**
 * Panel openers — the overlay pickers and dialogs the TUI can show.
 *
 * Extracted from `ui.ts`. Every function receives the shared `ctx` object
 * (state + layout + methods) and reads `ctx.*`, so the orchestrator keeps
 * ownership of the state while the panel code lives on its own.
 */

import { homedir } from 'node:os';
import { MAX_PICKER_HEIGHT, PANEL_WIDTH_OFFSET } from '../utils/constants.ts';
import { SessionSelector } from './session-selector.ts';
import { writeUiSettings, readUiSettingsAsync, patchUiSettings } from './settings-store.ts';
import { currentThemeName_, writeThemeSetting } from './theme.ts';
import { getAvailableThemes } from './theme/theme.ts';
import { safeRead, toSessionRecords } from './ui-helpers.ts';
import { SearchPicker } from './picker.ts';
import type { Component, SelectItem } from '@earendil-works/pi-tui';
import {
  resumeDirectoryOptions,
  resumeDirectoryTarget,
  sameDirectory,
} from './resume-directory.ts';
import type { UIContext } from './ui-types.ts';
import { treeEntries } from './history.ts';
import {
  pickModel as pickModelFn,
  pickProviderModel as pickProviderModelFn,
} from './model-picker.ts';
import { catalogModels } from './model-catalog-runtime.ts';
import { signIn as signInFn, signOut as signOutFn } from './auth-flow.ts';
import { ThinkingSelectorComponent } from './components/thinking-selector.ts';
import { ScopedModelsSelectorComponent } from './components/scoped-models-selector.ts';
import { TrustSelectorComponent } from './components/trust-selector.ts';
import {
  ConfigSelectorComponent,
  builtinThemeRows,
  namespaceConfigRow,
  skillConfigRow,
  type ConfigNamespaceDescriptor,
  type ConfigRow,
  type ConfigSkillRecord,
} from './components/config-selector.ts';
import { ShowImagesSelectorComponent } from './components/show-images-selector.ts';
import { SteppedSubmenu } from './components/settings-submenu.ts';
import { TreeSelectorComponent } from './components/tree-selector.ts';
import { TodoPanelComponent } from './todo-hud.ts';
import { SubagentPanelComponent, refreshSubagents } from './subagent-hud.ts';

// ── Overlay stack ────────────────────────────────────────────────────────────

/** The message a thrown value carries, for notices that must not rethrow. */
function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** A panel that can be pushed onto the overlay stack and consume keyboard input. */
export interface Panel extends Component {
  handleInput(data: string): void;
}

/** Pop one overlay (or all of them when `clearAll`). */
export function dismissPanel(ctx: UIContext, clearAll = false): void {
  if (clearAll) {
    // Close all nested overlays (e.g., provider -> model picker)
    while (ctx.overlayHandles.length > 0) {
      const handle = ctx.overlayHandles.pop();
      ctx.overlayPanels.pop();
      handle?.hide();
    }
  } else if (ctx.overlayHandles.length > 0) {
    // Close only the topmost overlay
    const handle = ctx.overlayHandles.pop();
    ctx.overlayPanels.pop();
    handle?.hide();
  }
  ctx.selecting = ctx.overlayHandles.length > 0;
  if (!ctx.selecting) ctx.tui.setFocus(ctx.editor);
  ctx.tui.requestRender();
}

/**
 * Hand a key to the panel that currently owns the screen.
 *
 * The TUI dispatches input listeners *before* the focused component and a
 * listener that returns `consume` stops the dispatch, so hiding the overlay
 * from here would strip the panel of its own cancel path: it never settles
 * the promise it owns and the caller awaiting it (approval, question, login,
 * resume-directory picker) hangs with the editor still disabled. Letting the
 * panel see the key keeps dismiss and settle symmetric. Returns false when
 * the top panel takes no keyboard input, so the caller can fall back to the
 * blunt clear-all hide.
 */
export function delegateToTopPanel(ctx: UIContext, data: string): boolean {
  const panel = ctx.overlayPanels[ctx.overlayPanels.length - 1] as Panel | undefined;
  if (panel === undefined || typeof panel.handleInput !== 'function') return false;
  panel.handleInput(data);
  return true;
}

/** Show a panel (picker, dialog) as an overlay above the editor. */
export function showPanel(ctx: UIContext, panel: Panel): void {
  ctx.selecting = true;
  ctx.programStatus.blocked('question', 'Waiting for input');
  const handle = ctx.tui.showOverlay(panel, {
    anchor: 'center',
    margin: 2,
    minWidth: 50,
    maxHeight: ctx.tui.terminal.rows - 8,
  });
  ctx.overlayHandles.push(handle);
  ctx.overlayPanels.push(panel);
  ctx.tui.setFocus(panel);
  ctx.tui.requestRender();
}

/**
 * Rows a question/approval panel may use above the always-visible status row.
 * A function (not a number) so a terminal resized while the panel is open
 * keeps the panel on screen.
 */
export function panelHeight(ctx: UIContext): number {
  return Math.max(
    1,
    ctx.tui.terminal.rows -
      ctx.statusContainer.render(Math.max(1, ctx.tui.terminal.columns)).length,
  );
}

/** A generic searchable select list as an overlay; returns the picker. */
export function select(
  ctx: UIContext,
  items: SelectItem[],
  title: string,
  onSelect: (value: string) => void,
  selected?: string,
  searchable = true,
): SearchPicker {
  const picker = new SearchPicker(
    items,
    title,
    Math.max(1, Math.min(MAX_PICKER_HEIGHT, ctx.tui.terminal.rows - PANEL_WIDTH_OFFSET)),
    selected,
    searchable,
  );
  picker.onCancel = () => ctx.dismissPanel();
  picker.onSelect = (value: string) => {
    ctx.dismissPanel();
    onSelect(value);
  };
  ctx.showPanel(picker);
  return picker;
}

/** Apply + persist the theme setting (name or "<light>/<dark>" pair). */
export function persistThemeSetting(ctx: UIContext, setting: string): void {
  ctx.themeSetting = setting;
  ctx.themeController.setThemeSetting(setting);
  writeThemeSetting(setting);
}

/** Ask which directory to resume a saved session in. */
export async function chooseResumeDirectory(
  ctx: UIContext,
  sessionId: string,
): Promise<string | null | undefined> {
  const sessionDirectory = await ctx.runtime.sessionDirectory(sessionId);
  if (!sessionDirectory || (await sameDirectory(sessionDirectory, ctx.options.cwd)))
    return undefined;
  const choice = await new Promise<string | null>((resolve) => {
    const picker = select(
      ctx,
      resumeDirectoryOptions(sessionDirectory, ctx.options.cwd),
      'Resume in directory',
      resolve,
      'session',
      false,
    );
    picker.onCancel = () => {
      ctx.dismissPanel();
      resolve(null);
    };
  });
  return choice === null ? null : resumeDirectoryTarget(choice, ctx.options.cwd);
}

/** Thinking level selector — opens the visual picker for reasoning effort. */
export async function openThinkingSelector(ctx: UIContext): Promise<void> {
  let info;
  try {
    info = await ctx.runtime.efforts();
  } catch (error) {
    ctx.add('Error', error instanceof Error ? error.message : String(error));
    return;
  }
  const currentLevel = info.current;
  const availableLevels = ['default', ...info.options];
  const picker = new ThinkingSelectorComponent({
    currentLevel,
    availableLevels,
    defaultThinkingLevel: info.defaultEffort,
    onSelect: (level: string) => {
      ctx.dismissPanel();
      void ctx.runBusy(async () => {
        await ctx.runtime.run('/effort ' + (level === 'default' ? 'default' : level));
        ctx.add('Thinking', `Reasoning effort: ${level}`);
        await ctx.refreshStats();
      });
    },
    onCancel: () => ctx.dismissPanel(),
    onSelectAsDefault: (level: string) => {
      ctx.dismissPanel();
      void ctx.runBusy(async () => {
        await ctx.runtime.run('/effort ' + (level === 'default' ? 'default' : level));
        ctx.add('Thinking', `Reasoning effort set as default: ${level}`);
        await ctx.refreshStats();
      });
    },
  });
  ctx.showPanel(picker);
}

/** Select a theme (built-in or user themes) with live preview. */
export function openThemePicker(ctx: UIContext): void {
  void import('./components/theme-selector.ts').then(({ ThemeSelectorComponent }) => {
    const setting = ctx.themeController.getThemeSetting();
    // The setting is a "<light>/<dark>" pair exactly when auto-sync is on.
    const activePair =
      setting !== undefined && setting.indexOf('/') !== -1 ? setting.split('/') : undefined;
    const [light = 'light', dark = 'dark'] = activePair ?? [];
    const picker = new ThemeSelectorComponent(
      currentThemeName_(),
      (selection) => {
        ctx.dismissPanel();
        if (selection.includes('/')) {
          // Auto: persist the pair; the controller re-applies on every
          // terminal light/dark change from here on.
          ctx.persistThemeSetting(selection);
          ctx.add('Theme', `auto: ${selection.split('/').join(' / ')} (follows terminal)`);
          return;
        }
        const applied = ctx.themeController.setThemeSetting(selection);
        if (!applied.success) {
          ctx.add('Theme', `Cannot apply ${selection}: ${applied.error ?? 'unknown error'}`);
          return;
        }
        ctx.persistThemeSetting(selection);
        ctx.add('Theme', selection);
      },
      () => {
        ctx.dismissPanel();
        // A preview must not outlive a cancelled pick.
        ctx.themeController.applyFromSettings();
      },
      (selection) => ctx.themeController.preview(selection),
      { light, dark, active: activePair !== undefined },
    );
    ctx.showPanel(picker);
  });
}

/** Scoped-models picker: enable/disable models for Ctrl+P cycling. */
export async function openScopedModelsPicker(ctx: UIContext): Promise<void> {
  try {
    const authenticated = new Set<string>(
      ctx.runtime
        .authProviders()
        .map((provider: import('../runtime/contract.ts').AuthProvider) => provider.value),
    );
    const models = catalogModels([...authenticated]);
    if (models.length === 0) {
      ctx.add('Scoped Models', 'No authenticated providers available. Run /login first.');
      return;
    }
    // Load the saved selection. null (absent or explicit) means every model is
    // in the Ctrl+P cycle; an explicit array narrows it.
    const savedEnabledIds = (await readUiSettingsAsync()).scopedModelIds ?? null;
    const picker = new ScopedModelsSelectorComponent(
      { allModels: models, enabledModelIds: savedEnabledIds },
      {
        onChange: () => {},
        onPersist: async (enabledIds: string[] | null) => {
          // Merge into the raw document: a full read-modify-write through
          // readUiSettings would drop fields this build does not know about.
          const saved = await patchUiSettings({ scopedModelIds: enabledIds });
          if (saved === undefined) {
            ctx.add('Error', 'Could not save the scoped-model selection.');
            return;
          }
          ctx.add(
            'Scoped Models',
            enabledIds === null
              ? 'All models enabled (saved)'
              : `Enabled: ${saved.scopedModelIds?.length ?? 0} models (saved)`,
          );
        },
        onCancel: ctx.dismissPanel,
      },
    );
    ctx.showPanel(picker);
  } catch (error) {
    ctx.add(
      'Error',
      `Failed to open scoped models picker: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

/** Project trust selector: read and persist the directory trust decision. */
export async function openTrustSelector(ctx: UIContext): Promise<void> {
  const cwd = ctx.options.cwd;

  let savedDecision: { decision: boolean; path: string } | null = null;
  let projectTrusted = false;

  try {
    const workspaceRegistry = ctx.runtime.ctx.get('workspaceRegistry') as
      | { get: (cwd: string) => { trusted?: boolean } | undefined }
      | undefined;
    const workspace = workspaceRegistry?.get(cwd);
    if (workspace?.trusted !== undefined) {
      projectTrusted = workspace.trusted;
      savedDecision = { decision: workspace.trusted, path: cwd };
    }
  } catch {}

  const trustOptions = [
    {
      label: 'Trust this project (allow local resources)',
      trusted: true,
      updates: true,
      savedPath: cwd,
    },
    { label: 'Do not trust this project', trusted: false, updates: true, savedPath: cwd },
  ];

  const picker = new TrustSelectorComponent({
    cwd,
    trustOptions,
    savedDecision,
    projectTrusted,
    onSelect: (result) => {
      ctx.dismissPanel();
      // Defer the actual trust mutation to after the current turn completes,
      // because the running turn may be executing tools that check trust.
      ctx.enqueue(`/trust-apply ${result.trusted ? 'trust' : 'distrust'} ${cwd}`);
      ctx.add(
        'Trust',
        `Project will be ${result.trusted ? 'trusted' : 'untrusted'} after this response`,
      );
    },
    onCancel: ctx.dismissPanel,
  });
  ctx.showPanel(picker);
}

/** Show/hide inline images selector. */
export async function openShowImagesSelector(ctx: UIContext): Promise<void> {
  const picker = new ShowImagesSelectorComponent(
    ctx.uiSettings.showImages ?? true,
    (show) => {
      ctx.dismissPanel();
      ctx.uiSettings.showImages = show;
      ctx.toolLog.imageSettings.showImages = show;
      void writeUiSettings(ctx.uiSettings);
      ctx.add('Settings', `Show images: ${show ? 'on' : 'off'}`);
    },
    ctx.dismissPanel,
  );
  ctx.showPanel(picker);
}

/**
 * Arm or reconfigure the loop.
 *
 * The budget fields default to whatever the user last armed with (or to no
 * limit, which is the state `/loop` alone enters). An empty answer on the
 * round budget means "no round limit", so the panel can express *either* budget
 * without a sentinel value the parser would have to agree on.
 */
export async function openLoopPanel(ctx: UIContext): Promise<void> {
  const current = ctx.uiSettings.loopConfig ?? {};
  const status = safeRead(ctx.runtime, () => ctx.runtime.loopStatus());

  if (status?.enabled === true) {
    ctx.runtime.stopLoop();
    ctx.add('Loop', 'Off.');
    return;
  }

  const rounds = await ctx.ask(
    `Loop rounds (empty = no limit${current.maxIterations === undefined ? '' : `, last ${current.maxIterations}`}), Esc to cancel`,
  );
  if (rounds === null) return;
  const secondsAnswer = await ctx.ask(
    `Loop duration in seconds (empty = no limit${current.maxDurationMs === undefined ? '' : `, last ${Math.round(current.maxDurationMs / 1000)}`}), Esc to cancel`,
  );
  if (secondsAnswer === null) return;

  const parsed = parseLoopBudget(rounds, secondsAnswer);
  if (parsed === undefined) {
    ctx.add(
      'Loop',
      'Rounds must be a whole number ≥ 1 and duration a whole number ≥ 0. Nothing was armed.',
    );
    return;
  }

  ctx.uiSettings.loopConfig = parsed;
  void writeUiSettings(ctx.uiSettings);
  ctx.runtime.startLoop(parsed);
  const budget = describeLoopBudget(parsed);
  ctx.add('Loop', `On — ${budget === '' ? 'unbounded' : budget}.`);
}

/** The budget one line of prose, empty when both limits are absent. */
export function describeLoopBudget(config: {
  maxIterations?: number;
  maxDurationMs?: number;
}): string {
  const parts: string[] = [];
  if (config.maxIterations !== undefined) parts.push(`${config.maxIterations} rounds`);
  if (config.maxDurationMs !== undefined) parts.push(`${Math.round(config.maxDurationMs / 1000)}s`);
  return parts.join(' or ');
}

/**
 * Parse the two panel answers into a loop config.
 *
 * `parseLoopArgs` already validates the slash-command form; this accepts the
 * panel's separate round and duration answers, where either may be empty
 * meaning "no limit". Returns `undefined` for a non-numeric or out-of-range
 * answer so the caller can report it without guessing.
 */
export function parseLoopBudget(
  rounds: string,
  durationSeconds: string,
): { maxIterations?: number; maxDurationMs?: number; stopOnError?: boolean } | undefined {
  const config: { maxIterations?: number; maxDurationMs?: number; stopOnError?: boolean } = {};
  const trimmedRounds = rounds.trim();
  if (trimmedRounds !== '') {
    if (!/^\d+$/.test(trimmedRounds)) return undefined;
    const value = Number(trimmedRounds);
    if (!Number.isSafeInteger(value) || value < 1) return undefined;
    config.maxIterations = value;
  }
  const trimmedDuration = durationSeconds.trim();
  if (trimmedDuration !== '') {
    if (!/^\d+$/.test(trimmedDuration)) return undefined;
    const value = Number(trimmedDuration);
    if (!Number.isSafeInteger(value) || value < 1) return undefined;
    config.maxDurationMs = value * 1_000;
  }
  return config;
}

/**
 * Toggle vibe mode from its keybinding.
 *
 * Arming re-arms the last level, which is the same bare-form behaviour `/vibe`
 * has; the explicit `/vibe <level>` command is how the level changes.
 */
export function toggleVibeMode(ctx: UIContext): void {
  const status = safeRead(ctx.runtime, () => ctx.runtime.vibeStatus());
  if (status?.enabled === true) {
    ctx.runtime.stopVibe();
    ctx.add('Vibe', 'Off.');
    return;
  }
  const level = ctx.uiSettings.vibeLevel ?? 'build';
  ctx.uiSettings.vibeLevel = level;
  void writeUiSettings(ctx.uiSettings);
  ctx.runtime.startVibe(level);
  ctx.add('Vibe', `On — level ${level}. Press Ctrl+Shift+Y again to stop.`);
}

/**
 * Toggle the loop from its keybinding.
 *
 * Arming reuses the last budget the user asked for, so the key is a real toggle
 * rather than a second way to open the panel; `/loop` and the panel remain the
 * way to change the numbers.
 */
export function toggleLoopMode(ctx: UIContext): void {
  const status = safeRead(ctx.runtime, () => ctx.runtime.loopStatus());
  if (status?.enabled === true) {
    ctx.runtime.stopLoop();
    ctx.add('Loop', 'Off.');
    return;
  }
  const config = ctx.uiSettings.loopConfig ?? {};
  ctx.uiSettings.loopConfig = config;
  void writeUiSettings(ctx.uiSettings);
  ctx.runtime.startLoop(config);
  const budget = describeLoopBudget(config);
  ctx.add('Loop', `On — ${budget === '' ? 'unbounded' : budget}. Press Ctrl+Y again to stop.`);
}

/** Stepped settings submenu (additional settings groups). */
/** The settings submenu's groups: editor, session, display, advanced. */
const SETTINGS_SUBMENU_STEPS = [
  {
    key: 'editor',
    title: 'Editor Settings',
    description: 'Configure editor behavior',
    options: () => [
      {
        value: 'editorPadding',
        label: 'Editor padding',
        description: 'Padding around editor text',
      },
      {
        value: 'outputPadding',
        label: 'Output padding',
        description: 'Padding around output blocks',
      },
      {
        value: 'autocompleteMaxVisible',
        label: 'Autocomplete max visible',
        description: 'Maximum items in autocomplete list',
      },
    ],
  },
  {
    key: 'session',
    title: 'Session Settings',
    description: 'Configure session behavior',
    options: () => [
      {
        value: 'doubleEscapeAction',
        label: 'Double Escape action',
        description: 'Action on double Escape press',
      },
      {
        value: 'treeFilterMode',
        label: 'Tree filter mode',
        description: 'Default filter mode for session tree',
      },
    ],
  },
  {
    key: 'display',
    title: 'Display Settings',
    description: 'Configure display behavior',
    options: () => [
      {
        value: 'cacheMissNotices',
        label: 'Cache miss notices',
        description: 'Show notices when cache misses occur',
      },
      {
        value: 'collapseChangelog',
        label: 'Collapse changelog',
        description: 'Collapse changelog entries by default',
      },
      { value: 'quietStartup', label: 'Quiet startup', description: 'Suppress startup messages' },
    ],
  },
  {
    key: 'advanced',
    title: 'Advanced Settings',
    description: 'Configure advanced options',
    options: () => [
      {
        value: 'installTelemetry',
        label: 'Install telemetry',
        description: 'Enable installation telemetry',
      },
      {
        value: 'defaultProjectTrust',
        label: 'Default project trust',
        description: 'Default trust level for projects',
      },
      {
        value: 'terminalProgress',
        label: 'Terminal progress (OSC 9;4)',
        description: 'Show terminal progress indicator',
      },
    ],
  },
];

export async function openSettingsSubmenu(ctx: UIContext): Promise<void> {
  const submenu = new SteppedSubmenu(
    SETTINGS_SUBMENU_STEPS,
    (context) => {
      ctx.add('Settings Submenu', `Completed: ${JSON.stringify(context)}`);
    },
    ctx.dismissPanel,
    { initialContext: {} },
  );
  ctx.showPanel(submenu);
}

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
  discovery: AbortController,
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
          `${row.id} — ${row.description ?? 'skill'} · invoke with /skill:${row.id} · ${row.path ?? 'registered at runtime'}`,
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
  discovery: AbortController,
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

/**
 * Todo panel — the session's current checklist. The list is session-owned
 * state (latest `todo/write` snapshot held by the footer data provider), so
 * the panel renders a read-only view and never mutates it.
 */
export async function openTodoPanel(ctx: UIContext): Promise<void> {
  const panel = new TodoPanelComponent({
    todos: ctx.footerDataProvider.getTodos(),
    tui: ctx.tui,
    onCancel: () => dismissPanel(ctx),
  });
  ctx.showPanel(panel);
}

/**
 * Subagent panel — this session's descendant catalog walk. `r` (or Enter)
 * re-walks through `Runtime.subagents()` and updates the footer count too.
 */
export async function openSubagentPanel(ctx: UIContext): Promise<void> {
  const panel = new SubagentPanelComponent({
    subagents: ctx.footerDataProvider.getSubagents(),
    tui: ctx.tui,
    onCancel: () => dismissPanel(ctx),
    onRefresh: async () => {
      const subagents = await refreshSubagents({
        runtime: ctx.runtime,
        provider: ctx.footerDataProvider,
        tui: ctx.tui,
      });
      panel.setSubagents(subagents);
    },
  });
  ctx.showPanel(panel);
}

/**
 * Session tree selector — projects the active session's event log through
 * `history.treeEntries` onto the `TreeSelectorComponent`'s entry model.
 * Selecting a row prints the entry id; cancelling restores the editor.
 */
export async function openTreeSelector(ctx: UIContext): Promise<void> {
  if (!ctx.runtime.session) {
    ctx.add('Error', 'No active session. Run /resume or start a new conversation.');
    return;
  }
  const rows = treeEntries(await ctx.runtime.history());
  if (rows.length === 0) {
    ctx.add('Tree', 'This session has no entries yet.');
    return;
  }
  const selector = new TreeSelectorComponent(
    rows.map((row) => ({
      entry: {
        id: row.id,
        type: row.type,
        ...(row.message === undefined ? {} : { message: row.message }),
        ...(row.summary === undefined ? {} : { summary: row.summary }),
        ...(row.name === undefined ? {} : { name: row.name }),
        ...(row.modelId === undefined ? {} : { modelId: row.modelId }),
        ...(row.thinkingLevel === undefined ? {} : { thinkingLevel: row.thinkingLevel }),
        ...(row.tokensBefore === undefined ? {} : { tokensBefore: row.tokensBefore }),
      },
      children: [],
    })),
    // The tree's ids are `evt-<index>` positions; the session seq lives in a
    // different id space, so passing it as `currentLeafId` never matched a
    // row and silently broke the current-leaf anchor. There is no leaf
    // mapping in this projection, so no row is marked current.
    null,
    ctx.tui.terminal.rows,
    {
      onSelect: (entryId: string) => {
        ctx.dismissPanel();
        ctx.add('Tree', `Entry ${entryId}`);
      },
      onCancel: () => ctx.dismissPanel(),
    },
  );
  ctx.showPanel(selector);
}

/** Parse a session JSONL file: one event per non-empty line, bad lines skipped. */
async function parseSessionFile(path: string): Promise<unknown[]> {
  const { readFile } = await import('node:fs/promises');
  const raw = await readFile(path, 'utf8');
  return raw
    .split('\n')
    .map((line: string) => line.trim())
    .filter((line: string) => line !== '')
    .flatMap((line: string) => {
      try {
        return [JSON.parse(line) as unknown];
      } catch {
        return [];
      }
    });
}

/** Write the parsed events into a fresh session, then close it. */
async function importSessionEvents(
  persistence: {
    create(session: { version: number; id: string; createdAt: number; cwd: string }): Promise<{
      append(events: readonly unknown[]): Promise<void>;
      flush(): Promise<void>;
      close(): Promise<void>;
    }>;
  },
  events: unknown[],
  cwd: string,
): Promise<void> {
  const { SessionId, SESSION_FORMAT_VERSION } = await import('../runtime/contract.ts');
  const now = Date.now();
  const handle = await persistence.create({
    version: SESSION_FORMAT_VERSION,
    id: SessionId('session-' + now.toString(36) + Math.random().toString(36).slice(2, 8)),
    createdAt: now,
    cwd,
  });
  try {
    await handle.append(events);
    await handle.flush();
  } finally {
    await handle.close();
  }
}

/**
 * Import a session from a JSONL event log: read the file, parse each line as
 * a session event, create a fresh session through DSH's persistence service
 * and append the parsed events so it shows up in `/resume`.
 */
export async function openImportSession(ctx: UIContext): Promise<void> {
  const persistence = ctx.runtime.ctx.get('sessionPersistence') as
    | {
        create(session: { version: number; id: string; createdAt: number; cwd: string }): Promise<{
          append(events: readonly unknown[]): Promise<void>;
          flush(): Promise<void>;
          close(): Promise<void>;
        }>;
      }
    | undefined;
  if (persistence === undefined) {
    ctx.add('Import', 'Session import unavailable — the persistence service is not loaded yet.');
    return;
  }
  const path = await ctx.ask('Path to the session JSONL file (Esc to cancel)');
  if (path === null || path.trim() === '') return;
  await ctx.runBusy(async () => {
    // Note: node:fs/promises and runtime/contract.ts are kept as dynamic imports
    // because they are only used in this import session path.
    const events = await parseSessionFile(path.trim());
    if (events.length === 0) {
      ctx.add('Import', 'No events could be parsed from that file.');
      return;
    }
    await importSessionEvents(persistence, events, ctx.options.cwd);
    ctx.add('Import', `Imported ${events.length} events from ${path.trim()}`);
  });
}

/**
 * Reload extension resources — refreshes the profile's package table so a
 * newly installed plugin becomes addressable without restarting. Errors are
 * surfaced as a row rather than a silent no-op.
 */
export async function reloadResources(ctx: UIContext): Promise<void> {
  const packages = ctx.runtime.ctx.get('pluginPackages') as
    | { refresh(): Promise<void> }
    | undefined;
  if (packages === undefined) {
    ctx.add('Reload', 'Resource reload unavailable — package resolution is not loaded yet.');
    return;
  }
  await ctx.runBusy(async () => {
    await packages.refresh();
    ctx.add('Reload', 'Plugin packages refreshed.');
  });
}

/** Model selector (Ctrl+L / /model). */
export async function pickModel(ctx: UIContext): Promise<void> {
  return pickModelFn(ctx.modelPickerHost);
}

/** Model selector pre-scoped to one provider. */
export async function pickProviderModel(
  ctx: UIContext,
  provider: string,
  sessionId?: string,
): Promise<void> {
  return pickProviderModelFn(ctx.modelPickerHost, provider, sessionId);
}

/** Login flow (/login). */
export async function signIn(ctx: UIContext, provider?: string): Promise<void> {
  return signInFn(ctx.authHost, provider);
}

/** Logout flow (/logout). */
export async function signOut(ctx: UIContext, provider?: string): Promise<void> {
  return signOutFn(ctx.authHost, provider);
}

/**
 * DSH-native session picker (resume/archive), shared by `/resume` and its
 * keybinding. Fills its items asynchronously and only while it is on screen.
 */
export function openSessionPicker(ctx: UIContext): void {
  const selector = new SessionSelector({
    currentSessionId: ctx.runtime.session?.id,
    currentDirectory: ctx.options.cwd,
    canMultiDelete: true,
    onSelect: (id: string) => {
      ctx.dismissPanel();
      void ctx.runBusy(() => ctx.applyResume(id));
    },
    onCancel: () => ctx.dismissPanel(),
    onDeleteMultiple: async (ids: string[]) => {
      for (const id of ids) await ctx.runtime.manageSession(id, 'archive');
      ctx.add('Sessions', `Archived ${ids.length} session${ids.length > 1 ? 's' : ''}`);
      void ctx.runtime
        .sessions()
        .then((records: import('../runtime/contract.ts').SessionSummary[]) => {
          selector.setSessions(toSessionRecords(records, ctx.options.cwd));
          ctx.tui.requestRender();
        });
    },
    requestRender: () => ctx.tui.requestRender(),
  });
  ctx.showPanel(selector);
  selector.setLoading();
  void ctx.runtime
    .sessions()
    .then((records: import('../runtime/contract.ts').SessionSummary[]) => {
      selector.setSessions(toSessionRecords(records, ctx.options.cwd));
      ctx.tui.requestRender();
    })
    .catch((error: unknown) => {
      selector.setStatus(
        { type: 'error', message: error instanceof Error ? error.message : String(error) },
        4000,
      );
    });
}

/** Session management picker (archive/restore/pin/unpin). */
/** Which sessions an action can act on: archived ones for restore, the complement otherwise. */
function sessionsForAction(
  records: readonly import('../runtime/contract.ts').SessionSummary[],
  sessionAction: string,
): import('../runtime/contract.ts').SessionSummary[] {
  return records.filter((record) =>
    sessionAction === 'restore'
      ? record.archived
      : !record.archived &&
        (sessionAction === 'pin'
          ? !record.pinned
          : sessionAction === 'unpin'
            ? record.pinned
            : true),
  );
}

/** Fill a session-action picker with the sessions the action can act on. */
function fillSessionActionPicker(
  ctx: UIContext,
  picker: { setItems(items: unknown[]): void },
  records: readonly import('../runtime/contract.ts').SessionSummary[],
): void {
  // `selecting` is true while a picker panel is open, so the items are
  // filled in only then; a dismissed picker is left untouched.
  if (!ctx.selecting) return;
  picker.setItems(
    records.map((record) => ({
      value: record.id,
      label: record.title,
      description: [record.id === ctx.runtime.session?.id ? 'Current' : '', record.directory]
        .filter(Boolean)
        .join(' · '),
    })),
  );
  ctx.tui.requestRender();
}

export function openSessionActionPicker(ctx: UIContext, sessionAction: string): void {
  const title = {
    archive: 'Archive conversation',
    restore: 'Restore conversation',
    pin: 'Pin conversation',
    unpin: 'Unpin conversation',
  }[sessionAction] as string;
  let records: import('../runtime/contract.ts').SessionSummary[] = [];
  const picker = ctx.select([], title, (id: string) => {
    void ctx.runBusy(async () => {
      await ctx.runtime.manageSession(id, sessionAction as 'archive' | 'restore' | 'pin' | 'unpin');
      if (sessionAction === 'archive' && ctx.runtime.session?.id === id)
        await ctx.connect(ctx.route as import('../runtime/contract.ts').Route);
      ctx.add(
        {
          archive: 'Archived',
          restore: 'Restored',
          pin: 'Pinned',
          unpin: 'Unpinned',
        }[sessionAction] as string,
        records.find((record) => record.id === id)?.title ?? id,
      );
    });
  });
  picker.setLoading();
  void ctx.runtime
    .sessions()
    .then((next) => {
      records = sessionsForAction(next, sessionAction);
      fillSessionActionPicker(ctx, picker, records);
    })
    .catch((error: unknown) => {
      if (ctx.selecting) ctx.dismissPanel();
      ctx.add('Error', error instanceof Error ? error.message : String(error));
    });
}
