/**
 * Context wiring for the TUI, extracted from `runUI` in `ui.ts`.
 *
 * The orchestrator builds the shell (factories + state) and then calls these
 * wire functions to attach every behavior onto the shared, aliased context.
 * Each function stays within the size limits; together they replace the ~40
 * closures `runUI` used to own inline.
 */

import type { CredentialSource, Route, RuntimeOptions } from '../runtime/contract.ts';
import type { EditorTheme, Keybinding, SelectItem, TuiAltScreen } from '@earendil-works/pi-tui';
import type { PromptEditor } from './presentation.ts';
import type { ThemeController, Theme } from './theme/theme.ts';
import { theme as themeProxy, currentThemeName_, setThemeByName } from './theme.ts';
import {
  builtinThemeNames,
  markdownTheme,
  mermaidMode,
  mermaidTransformer,
} from './ui-markdown.ts';
import type { CoreComponents, FooterHost, UiLayout } from './ui-factories.ts';
import { createRuntimeServices } from './ui-runtime-services.ts';
import { createCallbacks } from './ui-callbacks.ts';
import { createExtensionUIContext } from './extension-ui-context.ts';
import { AssistantMessageComponent } from './components/assistant-message.ts';
import { ToolRow } from './tools.ts';
import { BashExecutionComponent } from './bash-execution.ts';
import { CompactionSummaryMessageComponent } from './components/compaction-summary-message.ts';
import { BranchSummaryMessageComponent } from './components/branch-summary-message.ts';
import { editInExternalEditor, editorCommand } from './external-editor.ts';
import { getAppKeybindings } from './keybindings.ts';
import { setupKeybindings } from './ui-keybindings.ts';
import { handleSlashCommand as handleSlashCommandFlow } from './ui-commands.ts';
import {
  pickModel as pickModelFlow,
  pickProviderModel as pickProviderModelFlow,
  type ModelPickerHost,
} from './model-picker.ts';
import { signIn as signInFlow, signOut as signOutFlow, type AuthHost } from './auth-flow.ts';
import type { Runtime } from '../runtime/runtime.ts';
import type { BashIntent } from './bash-mode.ts';
import type { UIState, UIContext, ConnectOptions, FooterSessionData } from './ui-types.ts';
import type { RunUIInitial } from './ui-initial-state.ts';
import type { SearchPicker } from './picker.ts';
import {
  type Panel,
  openThemePicker as openThemePickerPanel,
  openThinkingSelector as openThinkingSelectorPanel,
  openScopedModelsPicker as openScopedModelsPickerPanel,
  openConfigSelector as openConfigSelectorPanel,
  openTrustSelector as openTrustSelectorPanel,
  openTreeSelector as openTreeSelectorPanel,
  openImportSession as openImportSessionPanel,
  reloadResources as reloadResourcesPanel,
  openLoopPanel as openLoopPanelPanel,
  openSessionPicker as openSessionPickerPanel,
  openSessionActionPicker as openSessionActionPickerPanel,
  openTodoPanel as openTodoPanelPanel,
  openSubagentPanel as openSubagentPanelPanel,
  openShowImagesSelector as openShowImagesSelectorPanel,
  openSettingsSubmenu as openSettingsSubmenuPanel,
  dismissPanel as dismissPanelFlow,
  delegateToTopPanel as delegateToTopPanelFlow,
  showPanel as showPanelFlow,
  panelHeight as panelHeightFlow,
  select as selectFlow,
  persistThemeSetting as persistThemeSettingFlow,
  chooseResumeDirectory as chooseResumeDirectoryFlow,
} from './ui-panels.ts';
import {
  suspendToBackground as suspendToBackgroundFlow,
  cycleModel as cycleModelFlow,
  dequeueToEditor as dequeueToEditorFlow,
  requestExit as requestExitFlow,
  stop as stopFlow,
  cancelTurn as cancelTurnFlow,
  runBash as runBashFlow,
  startNewConversation as startNewConversationFlow,
  runAfterFirstPaint as runAfterFirstPaintFlow,
  openInitialSession as openInitialSessionFlow,
  openExternalEditor as openExternalEditorFlow,
  copyLastMessage as copyLastMessageFlow,
  renderToText as renderToTextFlow,
  cycleThinking as cycleThinkingFlow,
  toggleThinkingBlockVisibility as toggleThinkingBlockVisibilityFlow,
  copyWithSelection as copyWithSelectionFlow,
} from './ui-lifecycle.ts';
import { connect as connectFlow, switchModel as switchModelFlow } from './ui-connect.ts';
import { handleSubmit, executeTurn as executeTurnFlow } from './ui-streaming.ts';

export interface UiHooks {
  afterFirstPaint?: () => Promise<void>;
  /** Register the extension UI context so custom plugins with `"ui": true` can receive it. */
  registerExtensionUi?: (ui: unknown) => void;
}

export interface UiShell {
  options: RuntimeOptions & { cwd: string };
  initial: RunUIInitial;
  runtime: Runtime;
  hooks: UiHooks;
  tui: TuiAltScreen;
  core: CoreComponents;
  editor: PromptEditor;
  editorTheme: EditorTheme;
  themeController: ThemeController;
  st: UIState;
  footerSession: () => FooterSessionData;
  footerHost: FooterHost;
  layout: UiLayout;
  ctx: UIContext;
}

/** Attach the shared state, components, runtime, and static references. */
export function wireShellContext(shell: UiShell): void {
  const { ctx, core, layout, tui, editor, editorTheme, themeController, st } = shell;
  Object.assign(ctx, {
    tui,
    header: core.header,
    transcript: core.transcript,
    queueView: core.queueView,
    queue: core.queue,
    statusContainer: core.statusContainer,
    programStatus: core.programStatus,
    programResume: core.programResume,
    footerDataProvider: core.footerDataProvider,
    footerContainer: core.footerContainer,
    editor,
    editorTheme,
    scroll: layout.scroll,
    history: layout.history,
    widgetsAbove: layout.widgetsAbove,
    widgetsBelow: layout.widgetsBelow,
    runtime: shell.runtime,
    options: shell.options,
    initial: shell.initial,
    st,
    themeController,
    footerSession: shell.footerSession,
    mermaidMode,
    markdownTheme,
    mermaidTransformer,
  });
  Object.assign(ctx, {
    AssistantMessageComponent,
    ToolRow,
    BashExecutionComponent,
    CompactionSummaryMessageComponent,
    BranchSummaryMessageComponent,
    editorCommand,
    editInExternalEditor,
    ensureFooter: shell.footerHost.ensureFooter,
  });
}

/** Attach the runtime services (update/add/queue/ask/...) built from the state. */
export function wireServices(shell: UiShell): void {
  const { ctx } = shell;
  const services = createRuntimeServices({
    ctx,
    footerSession: shell.footerSession,
    ensureFooter: shell.footerHost.ensureFooter,
    markdownTheme,
    mermaidTransformer,
  });
  Object.assign(ctx, services);
}

/** Attach the thin flow wrappers (connect/switchModel/panels/lifecycle/...). */
export function wireFlowFunctions(shell: UiShell): void {
  const { ctx, hooks } = shell;
  Object.assign(ctx, {
    connect: (route: Route, connection: ConnectOptions = {}) => connectFlow(ctx, route, connection),
    switchModel: (route: Route, connection: ConnectOptions = {}) =>
      switchModelFlow(ctx, route, connection),
    handleSlashCommand: (text: string) => handleSlashCommandFlow(ctx, text),
    executeTurn: (...args: Parameters<typeof executeTurnFlow>) =>
      executeTurnFlow(ctx, ...(args.slice(1) as [string, boolean, string | undefined])),
    dismissPanel: (clearAll = false) => dismissPanelFlow(ctx, clearAll),
    delegateToTopPanel: (data: string) => delegateToTopPanelFlow(ctx, data),
    showPanel: (panel: Panel) => showPanelFlow(ctx, panel),
    panelHeight: () => panelHeightFlow(ctx),
    persistThemeSetting: (setting: string) => persistThemeSettingFlow(ctx, setting),
    select: (
      items: SelectItem[],
      title: string,
      onSelect: (value: string) => void,
      selected?: string,
      searchable = true
    ): SearchPicker => selectFlow(ctx, items, title, onSelect, selected, searchable),
    chooseResumeDirectory: (sessionId: string) => chooseResumeDirectoryFlow(ctx, sessionId),
    startNewConversation: (clearScreen: boolean) => startNewConversationFlow(ctx, clearScreen),
    requestExit: () => requestExitFlow(ctx),
    stop: () => stopFlow(ctx),
    cancelTurn: () => cancelTurnFlow(ctx),
    openExternalEditor: () => openExternalEditorFlow(ctx),
    copyLastMessage: () => copyLastMessageFlow(ctx),
    copyWithSelection: () => copyWithSelectionFlow(ctx),
    renderToText: (component: { render(width: number): readonly string[] }) =>
      renderToTextFlow(component),
    cycleThinking: () => cycleThinkingFlow(ctx),
    toggleThinkingBlockVisibility: () => toggleThinkingBlockVisibilityFlow(ctx),
    suspendToBackground: () => suspendToBackgroundFlow(ctx),
    cycleModel: (direction: 1 | -1) => cycleModelFlow(ctx, direction),
    dequeueToEditor: () => dequeueToEditorFlow(ctx),
    runBash: (intent: BashIntent) => runBashFlow(ctx, intent),
    runAfterFirstPaint: () => runAfterFirstPaintFlow(ctx, hooks),
    openInitialSession: () => openInitialSessionFlow(ctx),
  });

  wirePanelOpeners(ctx);
}

/** Wire every panel opener onto `ctx`, each wrapped so `ctx` is forwarded as its first argument. */
function wirePanelOpeners(ctx: UIContext): void {
  Object.assign(ctx, {
    openThemePicker: () => openThemePickerPanel(ctx),
    openThinkingSelector: () => openThinkingSelectorPanel(ctx),
    openScopedModelsPicker: () => openScopedModelsPickerPanel(ctx),
    openConfigSelector: () => openConfigSelectorPanel(ctx),
    openTrustSelector: () => openTrustSelectorPanel(ctx),
    openTreeSelector: () => openTreeSelectorPanel(ctx),
    openImportSession: () => openImportSessionPanel(ctx),
    reloadResources: () => reloadResourcesPanel(ctx),
    openLoopPanel: () => openLoopPanelPanel(ctx),
    openSessionPicker: () => openSessionPickerPanel(ctx),
    openSessionActionPicker: (action: 'archive' | 'restore' | 'pin' | 'unpin') =>
      openSessionActionPickerPanel(ctx, action),
    openTodoPanel: () => openTodoPanelPanel(ctx),
    openSubagentPanel: () => openSubagentPanelPanel(ctx),
    openShowImagesSelector: () => openShowImagesSelectorPanel(ctx),
    openSettingsSubmenu: () => openSettingsSubmenuPanel(ctx),
  });
}

interface WiredHosts {
  callbacks: ReturnType<typeof createCallbacks>;
  modelPickerHost: ModelPickerHost;
  authHost: AuthHost;
}

/** Build the callbacks and the model-picker/auth host objects for the shell. */
function buildHosts(shell: UiShell): WiredHosts {
  const { ctx, runtime, options, tui } = shell;
  const callbacks = createCallbacks(ctx);
  const modelPickerHost: ModelPickerHost = {
    runtime,
    dshHome: options.dshHome,
    tui,
    add: (label, text) => ctx.add(label, text),
    showPanel: (panel) => ctx.showPanel(panel),
    dismissPanel: (clearAll) => ctx.dismissPanel(clearAll),
    hasOverlays: () => ctx.st.overlayHandles.length > 0,
    connect: (route, connection) => ctx.connect(route, connection),
    switchModel: (route, connection) => ctx.switchModel(route, connection),
    select: (items, title, onSelect, selected, searchable) =>
      ctx.select(items, title, onSelect, selected, searchable),
  };
  const authHost: AuthHost = {
    runtime,
    callbacks,
    signal: options.signal,
    tui,
    add: (label, text) => ctx.add(label, text),
    runBusy: (action, label) => ctx.runBusy(action, label),
    showPanel: (panel) => ctx.showPanel(panel),
    dismissPanel: () => ctx.dismissPanel(),
    isClosing: () => ctx.st.closing,
    editor: ctx.editor,
    forgetAnnounced: (provider) => ctx.st.announcedAuth.delete(provider),
    takeBlockedPrompt: () => {
      const prompt = ctx.st.blockedPrompt;
      ctx.st.blockedPrompt = undefined;
      return prompt;
    },
    requestRender: () => ctx.update(),
    refreshStats: () => ctx.refreshStats(),
  };
  return { callbacks, modelPickerHost, authHost };
}

/** Attach the model/session/auth host objects and the wrappers that use them. */
export function wireHosts(shell: UiShell): void {
  const { ctx, runtime } = shell;
  const { callbacks, modelPickerHost, authHost } = buildHosts(shell);
  Object.assign(ctx, { callbacks, modelPickerHost, authHost });
  ctx.pickModel = (sessionId = runtime.session?.id ?? ctx.st.resume) =>
    pickModelFlow(modelPickerHost, sessionId);
  ctx.pickProviderModel = (provider: string, sessionId?: string) =>
    pickProviderModelFlow(modelPickerHost, provider, sessionId);
  ctx.signIn = (provider?: string) => signInFlow(authHost, provider);
  ctx.signOut = (provider?: string) => signOutFlow(authHost, provider);
  ctx.applyResume = async (value: string) => {
    if (!ctx.st.route.model) throw new Error('Select a model first with /model.');
    const directory = await ctx.chooseResumeDirectory(value);
    if (directory === null) return;
    await ctx.connect(
      { provider: ctx.st.route.provider, model: ctx.st.route.model },
      { sessionId: value, directory }
    );
  };
  ctx.announceCredentialSource = (provider: string, source: CredentialSource) => {
    if (source.kind !== 'environment') {
      ctx.st.announcedAuth.delete(provider);
      return;
    }
    if (ctx.st.announcedAuth.has(provider)) return;
    ctx.st.announcedAuth.add(provider);
    ctx.add('Credentials', `Using ${source.label} for ${provider}. Unset it to switch.`);
  };
  ctx.probeCredentialSource = async (provider: string) => {
    try {
      ctx.announceCredentialSource(provider, await runtime.credentialSource(provider));
    } catch {
      // An auth-source probe must never interrupt the UI.
    }
  };
}

/** Build and attach the extension UI context handed to `"ui": true` plugins. */
export function wireExtensionUi(shell: UiShell): void {
  const { ctx, tui, themeController, editor, core } = shell;
  const keybindings = getAppKeybindings();
  const extensionUi = createExtensionUIContext({
    tui,
    theme: themeController,
    // pi-tui types `matches` on the manager as (string, Keybinding); the
    // extension host only needs (string, string). Adapt at the boundary.
    keybindings: {
      matches: (data: string, key: string) => keybindings.matches(data, key as Keybinding),
    },
    showPanel: (panel) => ctx.showPanel(panel),
    showPanelTracked: (panel) => {
      ctx.showPanel(panel);
      return ctx.overlayHandles[ctx.overlayHandles.length - 1]!;
    },
    dismissPanel: (clearAll?: boolean) => ctx.dismissPanel(clearAll),
    panelHeight: () => ctx.panelHeight(),
    add: (label, text, stop, reasoning) => ctx.add(label, text, stop, reasoning),
    runBusy: (action, label) => ctx.runBusy(action, label),
    editor,
    footerData: core.footerDataProvider,
    status: {
      show: (kind, message) => {
        if (kind === 'idle') core.statusContainer.show('idle');
        else core.statusContainer.show(kind, message === undefined ? {} : { message });
        tui.requestRender();
      },
    },
    setFooter: (component) => {
      core.footerContainer.clear();
      core.footerContainer.addChild(component);
      tui.requestRender();
    },
    getAllThemes: () => builtinThemeNames().map((name) => ({ name, path: name })),
    getTheme: (name: string) => (name === currentThemeName_() ? themeProxy : undefined),
    setTheme: (themeOrName: Theme | string) =>
      typeof themeOrName === 'string'
        ? setThemeByName(themeOrName)
        : { success: false, error: 'Theme objects are not selectable in this build' },
  });
  Object.assign(ctx, { extensionUi });
}

/** Wire the editor submit handler and the app keybindings manager. */
export function wireInput(shell: UiShell): void {
  const { ctx, editor } = shell;
  editor.onSubmit = (text: string) => {
    void handleSubmit(ctx, text);
  };
  setupKeybindings(ctx);
}
