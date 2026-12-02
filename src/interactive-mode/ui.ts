import { continuationCommand } from './history.ts';
import { preferencesPath, saveModel } from '../runtime/preferences.ts';
import { selectionTheme } from './picker.ts';
import {
  pickModel as pickModelFlow,
  pickProviderModel as pickProviderModelFlow,
  type ModelPickerHost,
} from './model-picker.ts';

import type { SessionStats } from '../utils/stats.ts';
import { Autocomplete } from './autocomplete.ts';
import { commandMenu } from './commands.ts';
import type { RuntimeOptions } from '../interfaces.ts';
import type { AdmittedPromptContentPart } from '@deepseek-ai/dsh-attachment';
import { ToolLog, ToolRow } from './tools.ts';
import { AssistantMessageComponent } from './components/assistant-message.ts';
import { CompactionSummaryMessageComponent } from './components/compaction-summary-message.ts';
import { BranchSummaryMessageComponent } from './components/branch-summary-message.ts';
import { editInExternalEditor, editorCommand } from './external-editor.ts';
import { BashExecutionComponent } from './bash-execution.ts';
import { createMermaidMarkdownTransformer } from './components/mermaid.ts';
import { UserMessageComponent } from './components/user-message.ts';
import { extensionWidgets, createExtensionWidgetContainer } from './extensions.ts';
import { ProgramStatusReporter } from './program-status.ts';
import { StatusIndicatorContainer } from './components/status-container.ts';
import { FooterComponent } from './footer.ts';
import { createFooterDataProvider } from './footer-data-provider.ts';
import { getAppKeybindings } from './keybindings.ts';

import {
  ScrollView,
  VStack,
  Container,
  type Component,
  type OverlayHandle,
  type EditorTheme,
} from '@earendil-works/pi-tui';
import { createInteractiveTui } from './tui-renderer.ts';
import type { TuiAltScreen } from '@earendil-works/pi-tui';

import { signIn as signInFlow, signOut as signOutFlow, type AuthHost } from './auth-flow.ts';
import type { Runtime } from '../runtime/runtime.ts';
import type { Route, Callbacks, CredentialSource } from '../interfaces.ts';

import type { BashIntent } from './bash-mode.ts';
import { captureConsole } from './tui-console.ts';
import { dshCachePath } from '@deepseek-ai/dsh-home-paths';

import {
  PromptEditor,
  QueuedMessage,
  QueueView,
  Notification,
  Transcript,
  editorBorder,
} from './presentation.ts';
import { HeaderComponent } from './components/header.ts';
import { ThemeController, readThemeSetting } from './theme.ts';
import {
  DEFAULT_UI_SETTINGS,
  readUiSettings,
  type MermaidMode,
  type UiSettings,
} from './settings-store.ts';
import { safeText, dim } from './theme.ts';
import { theme as themeProxy } from './theme.ts';
import { getMarkdownTheme } from './theme/theme.ts';

export const markdownTheme = getMarkdownTheme();

/**
 * Live Mermaid rendering mode. Read by the transformer on every render, so a
 * settings change applies without rebuilding the pipeline; seeded from the
 * persisted `UiSettings` when the UI starts.
 * Uses a shared mutable object so settings changes propagate to the transformer.
 */
const mermaidMode = { current: DEFAULT_UI_SETTINGS.mermaidMode } as { current: MermaidMode };

/** Mermaid diagram transformer for assistant/user messages. */
const mermaidTransformer = createMermaidMarkdownTransformer({
  getMode: () => mermaidMode.current,
  theme: themeProxy,
});

export {
  canRunDuringTurn,
  isSlashCommand,
  shouldQueueDuringTurn,
  answerNeedsNotice,
} from './ui-helpers.ts';
import { safeRead, safeSessionId, safeLeafId, displayDirectory } from './ui-helpers.ts';
import { createAliasedContext } from './ui-context.ts';
import type { UIContext } from './ui-types.ts';
import { setupKeybindings } from './ui-keybindings.ts';
import { createCallbacks } from './ui-callbacks.ts';
import { handleSubmit, executeTurn } from './ui-streaming.ts';
// Importing the hook's type augments cordis' `Events` with
// `goal-hook/continue`, which is what makes `ctx.on(...)` below type-safe.
import type {} from '@lazydsh/plugin-goal-hook';
import { handleSlashCommand as handleSlashCommandFlow } from './ui-commands.ts';
import {
  openThemePicker as openThemePickerPanel,
  openThinkingSelector as openThinkingSelectorPanel,
  openScopedModelsPicker as openScopedModelsPickerPanel,
  openConfigSelector as openConfigSelectorPanel,
  openTreeSelector as openTreeSelectorPanel,
  openTrustSelector as openTrustSelectorPanel,
  openImportSession as openImportSessionPanel,
  reloadResources as reloadResourcesPanel,
  openSettingsSubmenu as openSettingsSubmenuPanel,
  openShowImagesSelector as openShowImagesSelectorPanel,
  openSessionPicker as openSessionPickerPanel,
  openSessionActionPicker as openSessionActionPickerPanel,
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
} from './ui-lifecycle.ts';
import { connect as connectFlow, switchModel as switchModelFlow } from './ui-connect.ts';

export async function runUI(
  options: RuntimeOptions & { cwd: string },
  initial: {
    provider: string;
    model?: string;
    resume?: string;
    resumeDirectory?: string;
    resumeArgs?: string[];
  },
  runtime: Runtime,
  hooks: { afterFirstPaint?: () => Promise<void> } = {},
) {
  // The launcher always runs fullscreen; the alt-screen surface (search,
  // selection, URL support) is what the cast below exposes.
  const tui = createInteractiveTui({
    tuiMode: 'fullscreen',
    mouse: true,
  }) as TuiAltScreen;
  const header = new HeaderComponent();
  const transcript = new Transcript();
  // Prompts typed during a running turn wait below the transcript; drainQueue sends
  // them one at a time as each turn finishes.
  const queueView = new QueueView();
  const queue: { text: string; view: QueuedMessage }[] = [];
  const statusContainer = new StatusIndicatorContainer(tui);
  const programStatus = new ProgramStatusReporter(tui);

  // Context footer: pwd/git branch • session name, then tokens, cache hit
  // rate, cost, context %, model and thinking level. Data comes from the
  // provider (git/cwd) and from the session manager + projections.
  const footerDataProvider = createFooterDataProvider(options.cwd);
  footerDataProvider.onBranchChange(() => tui.requestRender());
  const footerContainer = new Container();

  /**
   * Build the footer on first use. Reading the runtime is only safe once the
   * deferred plugins have attached, so the component is created lazily and the
   * session adapter reads through safe accessors on every render.
   */
  let footer: FooterComponent | undefined;
  /**
   * The footer's usage counters are cumulative session totals, but this fork's
   * runtime exposes them through `stats()` rather than session entries, so the
   * footer sees one synthetic usage entry carrying the latest totals.
   */
  const footerUsageEntries = () => {
    const totals = st.stats?.totals;
    if (totals === undefined) return [];
    return [
      {
        type: 'usage',
        usage: {
          input: totals.uncachedInputTokens,
          output: totals.outputTokens,
          cacheRead: totals.cacheReadTokens,
          cacheWrite: totals.cacheWriteTokens,
        },
      },
    ];
  };
  const footerSession = () => ({
    sessionManager: {
      getCwd: () => options.cwd,
      getSessionId: () => safeSessionId(runtime),
      getLeafId: () => safeLeafId(runtime),
      // One entry while totals exist: the footer re-derives its counters
      // whenever the snapshot changes instead of caching stale zeros.
      getEntryCount: () => (st.stats?.totals === undefined ? 0 : 1),
      getSessionName: () => undefined,
      getEntries: () => footerUsageEntries(),
    },
    routedModel: safeRead(runtime, () => runtime.routedModel),
    model: safeRead(runtime, () => {
      const selection = runtime.selection();
      return selection === undefined
        ? undefined
        : {
            provider: selection.provider,
            id: selection.model,
            contextWindow: runtime.contextUsage?.contextWindow,
          };
    }),
    thinkingLevel: safeRead(runtime, () => runtime.thinkingLevel),
    autoCompactionEnabled: true,
    getContextUsage: () => safeRead(runtime, () => runtime.contextUsage),
    limits: st.stats?.limits,
  });
  function ensureFooter(): FooterComponent {
    if (footer === undefined) {
      footer = new FooterComponent({
        session: footerSession(),
        footerData: footerDataProvider,
      });
      footerContainer.addChild(footer);
    }
    return footer;
  }
  // Build EditorTheme from theme tokens for the pi-tui Editor.
  const editorTheme: EditorTheme = {
    borderColor: editorBorder,
    selectList: { ...selectionTheme, noMatch: dim },
  };
  const editor = new PromptEditor(tui, editorTheme, {
    autocompleteMaxVisible: 12,
  });

  // Theme controller: applies theme, queries terminal colors (DA1), auto-syncs with terminal light/dark mode.
  // The persisted setting (name or "<light>/<dark>" pair) comes from
  // ~/.config/lazydsh/theme.json so a choice survives a restart.
  const themeSetting: string | undefined = readThemeSetting();
  // TUI-side preferences (~/.config/lazydsh/settings.json).
  const uiSettings: UiSettings = readUiSettings();
  mermaidMode.current = uiSettings.mermaidMode;
  const themeController = new ThemeController(tui, {
    getSettingsManager: () => ({ getThemeSetting: () => themeSetting }),
    showError: (msg: string) => add('Error', msg),
    onChanged: () => tui.requestRender(),
    initialThemeSetting: themeSetting,
  });

  /**
   * Shared mutable state. Extracted modules (ui-commands, ui-streaming,
   * ui-keybindings) receive this object as `ctx` and read/write `ctx.*`,
   * replacing the closure variables `runUI` used to own.
   */
  const toolLog = new ToolLog();
  toolLog.imageSettings = {
    showImages: uiSettings.showImages ?? true,
    blockImages: uiSettings.blockImages ?? false,
    autoResizeImages: uiSettings.autoResizeImages ?? true,
    imageWidthCells: uiSettings.imageWidthCells ?? 40,
  };
  const st = {
    toolLog,
    route: initial as { provider: string; model?: string },
    resume: initial.resume as string | undefined,
    resumeDirectory: initial.resumeDirectory as string | undefined,
    commands: commandMenu(),
    stats: undefined as SessionStats | undefined,
    pendingFiles: [] as AdmittedPromptContentPart[],
    liveAssistant: undefined as AssistantMessageComponent | undefined,
    hideThinkingBlock: false,
    busy: false,
    starting: false,
    startupFailed: false,
    checkingAuth: false,
    blockedPrompt: undefined as string | undefined,
    announcedAuth: new Set<string>(),
    running: false,
    closing: false,
    stopping: false,
    submittingQueued: false,
    continuationId: undefined as string | undefined,
    pendingStartupConnection: undefined as { route: Route; sessionId?: string } | undefined,
    decision: undefined as ((value: string | null) => void) | undefined,
    askQueue: [] as {
      message: string;
      signal?: AbortSignal;
      resolve: (value: string | null) => void;
    }[],
    selecting: false,
    overlayHandles: [] as OverlayHandle[],
    overlayPanels: [] as Component[],
    bashContext: '',
    uiSettings,
    themeSetting,
    lastAssistant: undefined as string | undefined,
    goalHookEnabled: false,
  };

  /** Options for {@link connect} — keeps the signature to a single route argument. */
  interface ConnectOptions {
    /** Resume an existing session instead of starting a new one. */
    sessionId?: string;
    /** Announce the model in the transcript after connecting. */
    notifyModel?: boolean;
    /** Connecting during startup — an auth failure defers the retry. */
    startup?: boolean;
    /** Directory to switch to when resuming. */
    directory?: string;
    /** Keep the current transcript instead of clearing it. */
    keepTranscript?: boolean;
  }
  // Aliased, not spread: `{ ...st }` snapshotted the primitive fields, so
  // `ctx.stats = …` from an extracted module never reached `st.stats`.
  const ctx = createAliasedContext(st) as unknown as UIContext;
  const { promise: done, resolve: finish } = Promise.withResolvers<void>();
  // Exposed on ctx so the extracted shutdown path can resolve the promise.
  Object.assign(ctx, { donePromise: done, finish });

  const history = new Container();
  history.addChild(header);
  history.addChild(transcript);
  history.addChild(queueView);
  const scroll = new ScrollView(history, {
    primary: true,
    follow: 'end',
    scrollbar: 'auto',
  });
  const widgetsAbove = createExtensionWidgetContainer(extensionWidgets, 'above');
  const widgetsBelow = createExtensionWidgetContainer(extensionWidgets, 'below');
  tui.setLayoutRoot(
    new VStack([
      { component: scroll, basis: 0, grow: 1, minSize: 1 },
      { component: statusContainer, shrink: 0 },
      { component: widgetsAbove, shrink: 0 },
      { component: editor, shrink: 0 },
      { component: widgetsBelow, shrink: 0 },
      { component: footerContainer, shrink: 0 },
    ]),
  );
  tui.setFocus(editor);
  setAutocomplete();

  function setAutocomplete() {
    editor.setAutocompleteProvider(
      new Autocomplete(st.commands, options.cwd, (query, signal) =>
        runtime.session ? runtime.references(query, signal) : Promise.resolve([]),
      ),
    );
  }

  async function runBusy(action: () => Promise<unknown>, label = 'Error') {
    st.busy = true;
    update();
    try {
      await action();
    } catch (error) {
      add(label, error instanceof Error ? error.message : String(error));
    } finally {
      st.busy = false;
      update();
    }
  }

  function update() {
    const directory = st.stats?.session?.directory ?? options.cwd;
    // Same shortening the footer and session list use (see `ui-helpers.ts`).
    const shownDirectory = displayDirectory(directory);
    const queued = queue.length ? ` · ${queue.length} queued` : '';
    // The route/context line lives in the footer; the queue count rides the status area.
    if (queued) {
      statusContainer.show('idle', {
        message: `Ready · ${queue.length} queued`,
      });
      programStatus.idle(
        `${st.route.provider}/${st.route.model ?? 'no model'} · ${shownDirectory}${queued}`,
      );
    } else {
      programStatus.idle(
        `${st.route.provider}/${st.route.model ?? 'no model'} · ${shownDirectory}`,
      );
    }
    // Extension widgets may contribute a one-line footer status; a widget
    // without one (or one that stopped reporting) drops out of the row.
    for (const widget of extensionWidgets.getAll()) {
      let text: string | undefined;
      try {
        text = widget.status?.();
      } catch {
        text = undefined;
      }
      if (text === undefined || text.trim() === '')
        footerDataProvider.removeExtensionStatus(widget.id);
      else footerDataProvider.setExtensionStatus(widget.id, text);
    }
    editor.disableSubmit =
      (st.busy || st.starting || st.startupFailed || st.stopping) && !st.decision;
    tui.requestRender();
  }

  async function refreshStats() {
    const sessionId = runtime.session?.id;
    try {
      const next = await runtime.stats();
      if (runtime.session?.id === sessionId && !st.closing) {
        st.stats = next;
        footerDataProvider.setCwd(options.cwd);
        const footer = ensureFooter();
        footer.setSession(footerSession());
        footer.invalidate();
        update();
      }
    } catch {
      if (runtime.session?.id === sessionId && !st.closing) {
        st.stats = undefined;
        update();
      }
    }
  }

  function add(
    label: string,
    text: unknown = '',
    stop?: 'aborted' | 'length' | 'error',
    reasoning?: string,
  ) {
    if (label === 'You') {
      transcript.addChild(
        new UserMessageComponent(String(text), markdownTheme, 1, [mermaidTransformer]),
      );
      tui.requestRender();
      return;
    }
    if (label === 'assistant') {
      // Final answers render as one assistant message: markdown text, OSC133
      // zone markers, the model's reasoning folded in above (hidden by
      // default, expanded with Ctrl+T), and the stop reason.
      transcript.addChild(
        new AssistantMessageComponent(
          {
            content: [
              ...(reasoning?.trim() ? [{ type: 'thinking' as const, thinking: reasoning }] : []),
              { type: 'text' as const, text: safeText(text) },
            ],
            ...(stop === undefined ? {} : { stopReason: stop }),
          },
          st.hideThinkingBlock,
          markdownTheme,
          '✻ Thought',
          1,
          [mermaidTransformer],
        ),
      );
      tui.requestRender();
      return;
    }
    transcript.addChild(new Notification(label, text));
    tui.requestRender();
  }

  function clearQueue() {
    const count = queue.length;
    for (const item of queue) queueView.removeChild(item.view);
    queue.length = 0;
    if (count && !st.closing) update();
    return count;
  }

  /**
   * Bash mode: `!cmd` runs locally through DSH's shell (the profile's sandbox
   * policy applies) and its output joins the next prompt; `!!cmd` runs without
   * touching the conversation. The card streams nothing until completion —
   * the shell executor returns the captured result in one shot.
   */
  async function runBash(intent: BashIntent) {
    await runBashFlow(ctx, intent);
  }

  /** Bash output waiting to be prepended to the next prompt (`!!` runs are skipped). */
  function enqueue(text: string) {
    editor.addToHistory(text);
    editor.setText('');
    const view = new QueuedMessage(text);
    queue.push({ text, view });
    queueView.addChild(view);
    scroll.scrollToEnd();
    update();
  }

  function drainQueue() {
    if (st.closing || st.running || st.stopping || st.decision || !queue.length) return;
    const next = queue.shift()!;
    queueView.removeChild(next.view);
    st.submittingQueued = true;
    try {
      editor.onSubmit?.(next.text);
    } finally {
      st.submittingQueued = false;
    }
    update();
  }

  /**
   * Prompt the user for one line of text. Prompts are serialized: a question
   * that arrives while another is open waits for it to settle instead of
   * failing, so racing commands cannot reject their callers.
   */
  function ask(message: string, signal?: AbortSignal): Promise<string | null> {
    if (st.closing || signal?.aborted) return Promise.resolve(null);
    return new Promise<string | null>((resolve) => {
      st.askQueue.push({ message, signal, resolve });
      drainAskQueue();
    });
  }

  /** Opens the next queued question once the active one has settled. */
  function drainAskQueue(): void {
    if (st.decision !== undefined || st.askQueue.length === 0) return;
    if (st.closing) {
      for (const pending of st.askQueue.splice(0)) pending.resolve(null);
      return;
    }
    const pending = st.askQueue.shift()!;
    if (pending.signal?.aborted) {
      pending.resolve(null);
      drainAskQueue();
      return;
    }
    add('Input', pending.message);
    editor.setText('');
    let settled = false;
    const settle = (value: string | null) => {
      if (settled) return;
      settled = true;
      pending.signal?.removeEventListener('abort', abort);
      st.decision = undefined;
      editor.setText('');
      update();
      pending.resolve(value);
      drainAskQueue();
    };
    const abort = () => settle(null);
    st.decision = settle;
    pending.signal?.addEventListener('abort', abort, { once: true });
    update();
  }

  // The DSH-facing callbacks (auth prompts, approvals, user questions) live in
  // ui-callbacks.ts; they read the shared context the same way the other
  // extracted modules do.
  const callbacks: Callbacks = createCallbacks(ctx);

  async function persistSelection() {
    const selection = runtime.selection();
    if (selection) await saveModel(preferencesPath(options.dshHome), selection);
  }

  async function connect(nextRoute: Route, connection: ConnectOptions = {}) {
    await connectFlow(ctx, nextRoute, connection);
  }

  /**
   * Switch model/provider without rebuilding the transcript or dropping queued
   * prompts/attachments. Used by `/model` so a model change applies at the
   * next LLM step instead of wiping the live turn.
   */
  async function switchModel(nextRoute: Route, connection: ConnectOptions = {}) {
    await switchModelFlow(ctx, nextRoute, connection);
  }

  async function handleSlashCommand(text: string) {
    return handleSlashCommandFlow(ctx, text);
  }

  function dismissPanel(clearAll = false) {
    dismissPanelFlow(ctx, clearAll);
  }

  function delegateToTopPanel(data: string): boolean {
    return delegateToTopPanelFlow(ctx, data);
  }

  /** Show a panel (picker, dialog) as an overlay above the editor. */
  function showPanel(panel: Component) {
    showPanelFlow(ctx, panel);
  }

  function panelHeight() {
    return panelHeightFlow(ctx);
  }

  /** Apply + persist the theme setting (name or "<light>/<dark>" pair). */
  function persistThemeSetting(setting: string) {
    persistThemeSettingFlow(ctx, setting);
  }

  function openThemePicker() {
    openThemePickerPanel(ctx);
  }
  function openThinkingSelector() {
    return openThinkingSelectorPanel(ctx);
  }

  function select(
    items: any[],
    title: string,
    onSelect: (value: string) => void,
    selected?: string,
    searchable = true,
  ) {
    return selectFlow(ctx, items, title, onSelect, selected, searchable);
  }

  async function chooseResumeDirectory(sessionId: string) {
    return chooseResumeDirectoryFlow(ctx, sessionId);
  }

  /** Host services for the extracted model-picker flows. */
  const modelPickerHost: ModelPickerHost = {
    runtime,
    dshHome: options.dshHome,
    tui,
    add,
    showPanel,
    dismissPanel,
    hasOverlays: () => st.overlayHandles.length > 0,
    connect: (route, options) => connect(route, options),
    switchModel: (route, options) => switchModel(route, options),
    select,
  };

  function pickModel(sessionId = runtime.session?.id ?? st.resume) {
    return pickModelFlow(modelPickerHost, sessionId);
  }

  function pickProviderModel(provider: string, sessionId?: string) {
    return pickProviderModelFlow(modelPickerHost, provider, sessionId);
  }

  // Codex-compatible chat lifecycle: both commands start a new session, but
  // /new keeps the previous transcript visible while /clear wipes it first.
  async function startNewConversation(clearScreen: boolean) {
    await startNewConversationFlow(ctx, clearScreen);
  }

  function announceCredentialSource(provider: string, source: CredentialSource) {
    if (source.kind !== 'environment') {
      st.announcedAuth.delete(provider);
      return;
    }
    if (st.announcedAuth.has(provider)) return;
    st.announcedAuth.add(provider);
    add('Credentials', `Using ${source.label} for ${provider}. Unset it to switch.`);
  }

  async function probeCredentialSource(provider: string) {
    try {
      announceCredentialSource(provider, await runtime.credentialSource(provider));
    } catch {
      // An auth-source probe must never interrupt the UI.
    }
  }

  /** Show the OAuth selector for login, with auth type selection per provider. */
  /**
   * Host services for the extracted `/login` and `/logout` flows. Built once
   * so `auth-flow.ts` stays free of orchestrator state.
   */
  const authHost: AuthHost = {
    runtime,
    callbacks,
    signal: options.signal,
    tui,
    add,
    runBusy,
    showPanel,
    dismissPanel,
    isClosing: () => st.closing,
    editor,
    forgetAnnounced: (provider) => st.announcedAuth.delete(provider),
    takeBlockedPrompt: () => {
      const prompt = st.blockedPrompt;
      st.blockedPrompt = undefined;
      return prompt;
    },
    requestRender: () => update(),
    refreshStats,
  };

  async function signIn(provider?: string) {
    await signInFlow(authHost, provider);
  }

  async function signOut(provider?: string) {
    await signOutFlow(authHost, provider);
  }

  /**
   * A key-driven exit (Ctrl+D, idle Ctrl+C). Honours the Confirm-on-exit
   * preference; explicit `/quit` and force-exits call `stop()` directly.
   */
  async function requestExit() {
    await requestExitFlow(ctx);
  }

  async function stop() {
    await stopFlow(ctx);
  }

  /** Stop the live turn but keep the chat open (Esc / Ctrl+C). */
  function cancelTurn() {
    cancelTurnFlow(ctx);
  }

  editor.onSubmit = async (text: string) => {
    await handleSubmit(ctx, text);
  };

  const keybindings = getAppKeybindings();
  // Config edits land without a restart (AGENTS.md: configurable + hot-reload).
  keybindings.startWatching();

  /** Ctrl+G: hand the draft to $EDITOR and read it back. */
  async function openExternalEditor() {
    await openExternalEditorFlow(ctx);
  }

  /** Ctrl+X: copy the last assistant message, or the whole transcript. */
  async function copyLastMessage() {
    await copyLastMessageFlow(ctx);
  }

  function renderToText(component: Component): string | undefined {
    return renderToTextFlow(component);
  }

  /** Ctrl+Tab: cycle the model's reasoning effort. */
  async function cycleThinking() {
    await cycleThinkingFlow(ctx);
  }

  /** Ctrl+T: show or hide every reasoning block in the transcript (pi-style). */
  function toggleThinkingBlockVisibility() {
    toggleThinkingBlockVisibilityFlow(ctx);
  }

  /** Open the DSH-native session picker (shared by /resume and its keybinding). */
  function openSessionPicker() {
    openSessionPickerPanel(ctx);
  }

  /** Resume the chosen session (kept beside the picker it belongs to). */
  async function applyResume(value: string) {
    if (!st.route.model) throw new Error('Select a model first with /model.');
    const directory = await chooseResumeDirectory(value);
    if (directory === null) return;
    await connect(
      { provider: st.route.provider, model: st.route.model },
      { sessionId: value, directory },
    );
  }

  function suspendToBackground() {
    suspendToBackgroundFlow(ctx);
  }

  async function cycleModel(direction: 1 | -1) {
    await cycleModelFlow(ctx, direction);
  }

  /** Session management picker (archive/restore/pin/unpin), shared by the slash commands and Ctrl+Backspace. */
  function openSessionActionPicker(sessionAction: 'archive' | 'restore' | 'pin' | 'unpin'): void {
    openSessionActionPickerPanel(ctx, sessionAction);
  }

  /** Alt+Up: pull the oldest queued message back into the editor. */
  function dequeueToEditor() {
    dequeueToEditorFlow(ctx);
  }

  // Context object for extracted modules. The shared state object `st` is
  // spread in, so the modules can read/write it directly (ctx.route,
  // ctx.stats, ...) while ui.ts keeps using st.* itself -- both point at
  // the same object.
  Object.assign(ctx, {
    tui,
    header,
    transcript,
    queueView,
    queue,
    statusContainer,
    programStatus,
    footerDataProvider,
    footerContainer,
    footer,
    editor,
    scroll,
    history,
    widgetsAbove,
    widgetsBelow,
    editorTheme,
  });
  Object.assign(ctx, { runtime, options, initial });
  // Auto-continue hook bridge. A plugin proposes the next turn through
  // `goal-hook/continue`; this UI is what actually runs it, submitted exactly
  // like a prompt the user typed. Submitting through `handleSubmit` means the
  // continuation reuses the whole streaming path — assistant deltas, tool
  // rows, status transitions — instead of a second renderer that would draw
  // the same event twice. It only stands aside while a human is doing
  // something else: see the guard inside.
  //
  // Installed from `runAfterFirstPaint`, not here: on a deferred boot `runtime`
  // is still the throwing pending-runtime proxy at this point, and reading
  // `runtime.context` off it fails before the real instance exists.
  let stopHookBridge: (() => void) | undefined;
  const startHookBridge = () => {
    if (stopHookBridge !== undefined) return;
    stopHookBridge = runtime.context.on('goal-hook/continue', (payload) => {
      if (!ctx.goalHookEnabled) return;
      if (st.closing) return;
      const wantsTurn = payload.mode !== 'ui-only';
      const wantsNotice = payload.mode !== 'llm-only';
      // A proposal only ever follows a turn that just ended, so `st.running` is
      // still true when it arrives — the submit driving that turn has not
      // unwound yet. Guarding on it drops every proposal a hook makes, which is
      // how this bridge once looked completely inert. What must still win is a
      // human doing something else right now: stopping, answering an overlay,
      // or still booting.
      if (wantsTurn && (st.stopping || st.decision || st.starting)) return;
      if (wantsNotice) ctx.add('goal-hook', payload.uiText);
      if (wantsTurn) void handleSubmit(ctx, payload.llmText, { silent: true });
    });
  };
  // Panel openers come straight from ui-panels.ts -- no local wrappers.
  Object.assign(ctx, {
    openScopedModelsPicker: openScopedModelsPickerPanel,
    openConfigSelector: openConfigSelectorPanel,
    openTreeSelector: openTreeSelectorPanel,
    openTrustSelector: openTrustSelectorPanel,
    openImportSession: openImportSessionPanel,
    reloadResources: reloadResourcesPanel,
    openSettingsSubmenu: openSettingsSubmenuPanel,
    openShowImagesSelector: openShowImagesSelectorPanel,
  });
  Object.assign(ctx, {
    update,
    refreshStats,
    add,
    runBusy,
    ensureFooter,
    enqueue,
    drainQueue,
    ask,
    drainAskQueue,
    clearQueue,
    persistSelection,
    probeCredentialSource,
    announceCredentialSource,
    showPanel,
    dismissPanel,
    panelHeight,
    stop,
    cancelTurn,
    requestExit,
    suspendToBackground,
    cycleModel,
    cycleThinking,
    toggleThinkingBlockVisibility,
    openExternalEditor,
    copyLastMessage,
    renderToText,
    runAfterFirstPaint,
    openInitialSession,
    pickModel,
    pickProviderModel,
    openThemePicker,
    openThinkingSelector,
    openSessionPicker,
    openSessionActionPicker,
    chooseResumeDirectory,
    applyResume,
    startNewConversation,
    dequeueToEditor,
    connect,
    switchModel,
    persistThemeSetting,
    setAutocomplete,
    delegateToTopPanel,
    runBash,
    signIn,
    signOut,
    // State shortcut: extracted modules read `ctx.st` for the shared mutable state.
    st,
    mermaidTransformer,
    markdownTheme,
  });
  Object.assign(ctx, { authHost, modelPickerHost, keybindings, callbacks });
  // Everything the extracted modules reach for that is not plain state: the
  // module functions they call back into, the class references they use for
  // `instanceof`, and the theme/editor helpers wired here in the orchestrator.
  Object.assign(ctx, {
    handleSlashCommand,
    executeTurn,
    select,
    footerSession,
    themeController,
    mermaidMode,
    AssistantMessageComponent,
    ToolRow,
    BashExecutionComponent,
    CompactionSummaryMessageComponent,
    BranchSummaryMessageComponent,
    markdownTheme,
    mermaidTransformer,
    editorCommand,
    editInExternalEditor,
  });

  // Use extracted keybindings module
  setupKeybindings(ctx);
  const signalHandler = () => {
    void stop();
  };
  /**
   * Activate the deferred plugins, then open (or defer) the first session.
   *
   * A failure here used to be a dead end: `startupFailed` kept the editor
   * permanently non-submittable with no session, no retry, and no way out
   * short of quitting. The editor stays submittable instead, and any prompt
   * typed after a failure re-runs this step — a transient plugin timeout (5 s
   * per row) or a flaky package refresh then recovers without a restart.
   */
  async function runAfterFirstPaint(): Promise<void> {
    await runAfterFirstPaintFlow(ctx, hooks);
    // The real Runtime is attached by now, so plugin events can be bridged.
    startHookBridge();
  }

  /** Open the first session after a successful (or recovered) boot. */
  async function openInitialSession(): Promise<void> {
    await openInitialSessionFlow(ctx);
  }

  options.signal?.addEventListener('abort', signalHandler, { once: true });
  process.on('SIGINT', signalHandler);
  process.on('SIGTERM', signalHandler);
  let restoreConsole: (() => void) | undefined;
  try {
    // DSH provider plugins write diagnostics with console.warn/error. The TUI
    // owns the terminal, so capture those lines in a log instead of letting
    // them corrupt the chat area.
    restoreConsole = captureConsole(
      dshCachePath({ dshHome: options.dshHome }, 'lazydsh', 'tui.log'),
    );
    tui.start();
    update();
    // Initialize theme controller: applies theme, queries terminal colors (DA1)
    themeController.applyFromSettings();
    await runAfterFirstPaint();
    // Wait for terminal colors to be reported (DA1) before connecting
    // Do not block first paint on the terminal color query (DA1): apply the
    // theme immediately and let colors arrive asynchronously.
    void themeController.waitForTerminalColors();

    if (!st.startupFailed) await openInitialSession();
    await done;
  } finally {
    options.signal?.removeEventListener('abort', signalHandler);
    process.off('SIGINT', signalHandler);
    process.off('SIGTERM', signalHandler);
    st.decision?.(null);
    keybindings.dispose();
    themeController.dispose();
    footerDataProvider.dispose();
    stopHookBridge?.();
    themeController.disableAutoSync();
    tui.stop({ preserveScreen: true });
    try {
      await runtime.close();
    } finally {
      restoreConsole?.();
    }
    if (st.continuationId) console.log(continuationCommand(st.continuationId, initial.resumeArgs));
  }
}
