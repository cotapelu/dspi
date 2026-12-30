/**
 * Panel openers — the overlay pickers and dialogs the TUI can show.
 *
 * Re-exports the panel modules extracted from this file:
 * `panel-stack.ts`, `pref-panels.ts`, `loop-panels.ts`,
 * `settings-panels.ts`, `config-panels.ts`, `session-panels.ts`.
 *
 * Kept as a barrel so existing imports (`./ui-panels.ts`) keep working.
 */

export type { Panel } from './panel-stack.ts';
export { dismissPanel, delegateToTopPanel, showPanel, panelHeight, select } from './panel-stack.ts';

export {
  persistThemeSetting,
  chooseResumeDirectory,
  openThinkingSelector,
  openThemePicker,
  openScopedModelsPicker,
  openTrustSelector,
  openShowImagesSelector,
} from './pref-panels.ts';

export {
  openLoopPanel,
  describeLoopBudget,
  parseLoopBudget,
  toggleVibeMode,
  toggleLoopMode,
} from './loop-panels.ts';

export { openSettingsSubmenu } from './settings-panels.ts';

export { openConfigSelector } from './config-panels.ts';

export {
  openTodoPanel,
  openSubagentPanel,
  openTreeSelector,
  openImportSession,
  reloadResources,
  pickModel,
  pickProviderModel,
  signIn,
  signOut,
  openSessionPicker,
  openSessionActionPicker,
} from './session-panels.ts';
