/**
 * Theme panel — theme picker with live preview.
 *
 * Extracted from `ui-panels.ts`.
 */

import type { UIContext } from './ui-types.ts';
import { currentThemeName_, writeThemeSetting } from './theme.ts';

/** Apply + persist the theme setting (name or "<light>/<dark>" pair). */
export function persistThemeSetting(ctx: UIContext, setting: string): void {
  ctx.themeSetting = setting;
  ctx.themeController.setThemeSetting(setting);
  writeThemeSetting(setting);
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
