/**
 * Shell construction for the TUI orchestrator.
 *
 * Builds the UI shell (factories, state, context, wiring) so `runUI` in
 * `ui.ts` stays within the function-size limits. Each helper here is small
 * and testable.
 */

import type { Runtime, RuntimeOptions } from '../runtime/runtime.ts';
import { createInitialState } from './ui-initial-state.ts';
import { readUiSettings } from './settings-store.ts';
import { readThemeSetting } from './theme.ts';
import {
  createTui,
  createCoreComponents,
  createEditor,
  createThemeControllerInstance,
  createToolLogInstance,
  createFooterSessionHelper,
  createFooterHost,
  createLayout,
} from './ui-factories.ts';
import { createAliasedContext } from './ui-context.ts';
import type { UIContext } from './ui-types.ts';
import {
  wireShellContext,
  wireServices,
  wireFlowFunctions,
  wireHosts,
  wireExtensionUi,
  wireInput,
  type UiShell,
} from './ui-runtime.ts';

export interface ShellParts {
  uiSettings: ReturnType<typeof readUiSettings>;
  themeSetting: string | undefined;
  tui: ReturnType<typeof createTui>['tui'];
  core: ReturnType<typeof createCoreComponents>;
  editor: ReturnType<typeof createEditor>['editor'];
  editorTheme: ReturnType<typeof createEditor>['editorTheme'];
  themeController: ReturnType<typeof createThemeControllerInstance>;
  st: ReturnType<typeof createInitialState>;
  footerSession: ReturnType<typeof createFooterSessionHelper>;
  footerHost: ReturnType<typeof createFooterHost>;
  layout: ReturnType<typeof createLayout>;
}

export function createShellParts(
  options: RuntimeOptions & { cwd: string },
  initial: {
    provider: string;
    model?: string;
    resume?: string;
    resumeDirectory?: string;
    resumeArgs?: string[];
  },
  runtime: Runtime
): ShellParts {
  const uiSettings = readUiSettings();
  const themeSetting = readThemeSetting();

  const { tui, pasteFromClipboard } = createTui(uiSettings);
  const core = createCoreComponents(tui, options);
  const { editor, editorTheme } = createEditor(tui, uiSettings, pasteFromClipboard);
  const themeController = createThemeControllerInstance(tui, uiSettings, themeSetting);
  const toolLog = createToolLogInstance(uiSettings);
  const st = createInitialState(initial, uiSettings, toolLog);
  const footerSession = createFooterSessionHelper(options, runtime, st);
  const footerHost = createFooterHost(footerSession, core.footerDataProvider, core.footerContainer);
  const layout = createLayout(
    tui,
    core.header,
    core.transcript,
    core.queueView,
    core.statusContainer,
    editor,
    core.footerContainer
  );

  return {
    uiSettings,
    themeSetting,
    tui,
    core,
    editor,
    editorTheme,
    themeController,
    st,
    footerSession,
    footerHost,
    layout,
  };
}

export function buildShell(
  options: RuntimeOptions & { cwd: string },
  initial: {
    provider: string;
    model?: string;
    resume?: string;
    resumeDirectory?: string;
    resumeArgs?: string[];
  },
  runtime: Runtime,
  hooks: {
    afterFirstPaint?: () => Promise<void>;
    registerExtensionUi?: (ui: unknown) => void;
  }
): UiShell {
  const { tui, core, editor, editorTheme, themeController, st, footerSession, footerHost, layout } =
    createShellParts(options, initial, runtime);

  const ctx = createAliasedContext(st) as unknown as UIContext;
  const { promise: done, resolve: finish } = Promise.withResolvers<void>();
  Object.assign(ctx, { donePromise: done, finish });

  const shell: UiShell = {
    options,
    initial,
    runtime,
    hooks,
    tui,
    core,
    editor,
    editorTheme,
    themeController,
    st,
    footerSession,
    footerHost,
    layout,
    ctx,
  };

  wireShellContext(shell);
  wireServices(shell);
  ctx.setAutocomplete();
  wireFlowFunctions(shell);
  wireHosts(shell);
  wireExtensionUi(shell);
  wireInput(shell);

  return shell;
}
