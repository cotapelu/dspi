/**
 * Preference pickers (theme, thinking effort, scoped models, trust, show
 * images, settings submenu) extracted from `ui-panels.ts`.
 */
import {
  sameDirectory,
  resumeDirectoryOptions,
  resumeDirectoryTarget,
} from './resume-directory.ts';
import { writeUiSettings, readUiSettingsAsync, patchUiSettings } from './settings-store.ts';
import { currentThemeName_, writeThemeSetting } from './theme.ts';
import { ScopedModelsSelectorComponent } from './components/scoped-models-selector.ts';
import { TrustSelectorComponent } from './components/trust-selector.ts';
import { ShowImagesSelectorComponent } from './components/show-images-selector.ts';
import { catalogModels } from './model-catalog-runtime.ts';
import { ThinkingSelectorComponent } from './components/thinking-selector.ts';
import { select } from './panel-stack.ts';
import type { UIContext } from './ui-types.ts';

/** Apply + persist the theme setting (name or "<light>/<dark>" pair). */
export function persistThemeSetting(ctx: UIContext, setting: string): void {
  ctx.themeSetting = setting;
  ctx.themeController.setThemeSetting(setting);
  writeThemeSetting(setting);
}

/** Ask which directory to resume a saved session in. */
export async function chooseResumeDirectory(
  ctx: UIContext,
  sessionId: string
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
      false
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
        ctx.add('Reasoning', `Reasoning effort: ${level}`);
        await ctx.refreshStats();
      });
    },
    onCancel: () => ctx.dismissPanel(),
    onSelectAsDefault: (level: string) => {
      ctx.dismissPanel();
      void ctx.runBusy(async () => {
        await ctx.runtime.run('/effort ' + (level === 'default' ? 'default' : level));
        ctx.add('Reasoning', `Reasoning effort set as default: ${level}`);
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
      { light, dark, active: activePair !== undefined }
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
        .map((provider: import('../runtime/contract.ts').AuthProvider) => provider.value)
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
        onPersist: (enabledIds: string[] | null) => {
          // Merge into the raw document: a full read-modify-write through
          // readUiSettings would drop fields this build does not know about.
          void patchUiSettings({ scopedModelIds: enabledIds }).then((saved) => {
            if (saved === undefined) {
              ctx.add('Error', 'Could not save the scoped-model selection.');
              return;
            }
            ctx.add(
              'Scoped Models',
              enabledIds === null
                ? 'All models enabled (saved)'
                : `Enabled: ${saved.scopedModelIds?.length ?? 0} models (saved)`
            );
          });
        },
        onCancel: () => ctx.dismissPanel(),
      }
    );
    ctx.showPanel(picker);
  } catch (error) {
    ctx.add(
      'Error',
      `Failed to open scoped models picker: ${error instanceof Error ? error.message : String(error)}`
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
        `Project will be ${result.trusted ? 'trusted' : 'untrusted'} after this response`
      );
    },
    onCancel: () => ctx.dismissPanel(),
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
    () => ctx.dismissPanel()
  );
  ctx.showPanel(picker);
}
