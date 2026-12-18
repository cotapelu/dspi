import { continuationCommand } from './history.ts';
import { preferencesPath, saveModel } from '../runtime/preferences.ts';
import { selectionTheme, type SearchPicker } from './picker.ts';
import {
  pickModel as pickModelFlow,
  pickProviderModel as pickProviderModelFlow,
  type ModelPickerHost,
} from './model-picker.ts';

import type { SessionStats } from '../utils/stats.ts';
import { Autocomplete } from './autocomplete.ts';
import { commandMenu } from './commands.ts';
import type { RuntimeOptions, AdmittedPromptContentPart } from '../runtime/contract.ts';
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
import { createProgramResumeReporter } from './program-resume.ts';
import { installCrashHandlers } from './crash-handler.ts';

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
  type SelectItem,
} from '@earendil-works/pi-tui';
import { createInteractiveTui } from './tui-renderer.ts';
import type { TuiAltScreen } from '@earendil-works/pi-tui';

import { signIn as signInFlow, signOut as signOutFlow, type AuthHost } from './auth-flow.ts';
import type { Runtime } from '../runtime/runtime.ts';
import type { Route, Callbacks, CredentialSource } from '../runtime/contract.ts';
import { dshCachePath } from '../runtime/contract.ts';

import type { BashIntent } from './bash-mode.ts';
import { captureConsole } from './tui-console.ts';

import { logger, health, metrics } from '../utils/index.js';
import { packageVersion } from './utils/version.ts';
import { formatLoopStatus } from '../runtime/loop-mode.ts';

import {
  PromptEditor,
  QueuedMessage,
  QueueView,
  Notification,
  Transcript,
  editorBorder,
} from './presentation.ts';
import { HeaderComponent } from './components/header.ts';
import { ThemeController, readThemeSetting, SYSTEM_THEME } from './theme.ts';
import {
  DEFAULT_UI_SETTINGS,
  readUiSettings,
  type MermaidMode,
  type UiSettings,
} from './settings-store.ts';
import { safeText, dim } from './theme.ts';
import { theme as themeProxy } from './theme.ts';
import { getMarkdownTheme, setThemeByName, currentThemeName_ } from './theme/theme.ts';

/**
 * The two palettes this build ships. The theme creator UI is still missing
 * (see AGENTS.md "Remaining"), so there is no user theme list to report —
 * an extension asking for `getAllThemes()` gets exactly these two rather than
 * a fabricated directory scan.
 */
function builtinThemeNames(): string[] {
  return ['default', 'light'];
}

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
import type { ConnectOptions, UIContext, FooterEntry } from './ui-types.ts';
import { setupKeybindings } from './ui-keybindings.ts';
import { createCallbacks } from './ui-callbacks.ts';
import { handleSubmit, executeTurn } from './ui-streaming.ts';

import { handleSlashCommand as handleSlashCommandFlow } from './ui-commands.ts';
import { createExtensionUIContext } from './extension-ui-context.ts';
import type { Theme } from './theme/theme.ts';
import {
  openThemePicker as openThemePickerPanel,
  openThinkingSelector as openThinkingSelectorPanel,
  openScopedModelsPicker as openScopedModelsPickerPanel,
  openConfigSelector as openConfigSelectorPanel,
  openTreeSelector as openTreeSelectorPanel,
  openTodoPanel as openTodoPanelPanel,
  openSubagentPanel as openSubagentPanelPanel,
  openTrustSelector as openTrustSelectorPanel,
  openImportSession as openImportSessionPanel,
  reloadResources as reloadResourcesPanel,
  openSettingsSubmenu as openSettingsSubmenuPanel,
  openShowImagesSelector as openShowImagesSelectorPanel,
  openLoopPanel as openLoopPanelPanel,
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
import type { Panel } from './ui-panels.ts';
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

// ===== Module-level helpers extracted from runUI =====

function createTui(uiSettings: UiSettings): { tui: TuiAltScreen; pasteFromClipboard: () => void } {
  let pasteFromClipboard: () => void = () => {};
  const tui = createInteractiveTui({
    tuiMode: 'fullscreen',
    mouse: true,
    onRightClickPaste: () => pasteFromClipboard(),
    showHardwareCursor: uiSettings.showHardwareCursor,
    fullscreenCopyOnSelect: uiSettings.fullscreenCopyOnSelect,
    fullscreenWheelScrollLines: uiSettings.fullscreenWheelScrollLines,
  }) as TuiAltScreen;
  return { tui, pasteFromClipboard };
}

function createCoreComponents(
  tui: TuiAltScreen,
  options: RuntimeOptions & { cwd: string },
): {
  header: HeaderComponent;
  transcript: Transcript;
  queueView: QueueView;
  queue: { text: string; view: QueuedMessage }[];
  statusContainer: StatusIndicatorContainer;
  programStatus: ProgramStatusReporter;
  programResume: ReturnType<typeof createProgramResumeReporter>;
  footerDataProvider: ReturnType<typeof createFooterDataProvider>;
  footerContainer: Container;
} {
  const header = new HeaderComponent();
  const transcript = new Transcript();
  const queueView = new QueueView();
  const queue: { text: string; view: QueuedMessage }[] = [];
  const statusContainer = new StatusIndicatorContainer(tui);
  const programStatus = new ProgramStatusReporter(tui);
  const programResume = createProgramResumeReporter(tui);
  const footerDataProvider = createFooterDataProvider(options.cwd);
  footerDataProvider.onBranchChange(() => tui.requestRender());
  const footerContainer = new Container();
  return {
    header,
    transcript,
    queueView,
    queue,
    statusContainer,
    programStatus,
    programResume,
    footerDataProvider,
    footerContainer,
  };
}

function createEditor(
  tui: TuiAltScreen,
  uiSettings: UiSettings,
  pasteFromClipboard: () => void,
): { editor: PromptEditor; editorTheme: EditorTheme } {
  const editorTheme: EditorTheme = {
    borderColor: editorBorder,
    selectList: { ...selectionTheme, noMatch: dim },
  };
  const editor = new PromptEditor(tui, editorTheme, {
    autocompleteMaxVisible: uiSettings.autocompleteMaxVisible ?? 12,
    ...(uiSettings.editorPaddingX === undefined ? {} : { paddingX: uiSettings.editorPaddingX }),
  });
  editor.onPasteImage = pasteFromClipboard;
  return { editor, editorTheme };
}

function createThemeControllerInstance(
  tui: TuiAltScreen,
  uiSettings: UiSettings,
  themeSetting: string | undefined,
): ThemeController {
  mermaidMode.current = uiSettings.mermaidMode;
  const themeController = new ThemeController(tui, {
    getSettingsManager: () => ({ getThemeSetting: () => themeSetting }),
    showError: (_msg: string) => {
      /* add('Error', _msg) */
    },
    onChanged: () => tui.requestRender(),
    initialThemeSetting: themeSetting,
  });
  if (themeSetting === SYSTEM_THEME) {
    void themeController.applyTerminalScheme();
    tui.setTerminalColorSchemeNotifications(true);
    tui.onTerminalColorSchemeChange(() => {
      if (readThemeSetting() === SYSTEM_THEME) void themeController.applyTerminalScheme();
    });
  }
  return themeController;
}

function createToolLogInstance(uiSettings: UiSettings): ToolLog {
  const toolLog = new ToolLog();
  toolLog.imageSettings = {
    showImages: uiSettings.showImages ?? true,
    blockImages: uiSettings.blockImages ?? false,
    autoResizeImages: uiSettings.autoResizeImages ?? true,
    imageWidthCells: uiSettings.imageWidthCells ?? 40,
  };
  return toolLog;
}

function createFooterSessionHelper(
  options: RuntimeOptions & { cwd: string },
  runtime: Runtime,
  st: { stats: SessionStats | undefined },
) {
  const footerUsageEntries = (): FooterEntry[] => {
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
  return () => ({
    sessionManager: {
      getCwd: () => options.cwd,
      getSessionId: () => safeSessionId(runtime),
      getLeafId: () => safeLeafId(runtime),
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
}

function createLayout(
  tui: TuiAltScreen,
  header: HeaderComponent,
  transcript: Transcript,
  queueView: QueueView,
  statusContainer: StatusIndicatorContainer,
  editor: PromptEditor,
  footerContainer: Container,
): { scroll: ScrollView; history: Container; widgetsAbove: Component; widgetsBelow: Component } {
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
  return { scroll, history, widgetsAbove, widgetsBelow };
}

// ===== Additional helpers extracted from runUI =====

function createInitialState(
  initial: {
    provider: string;
    model?: string;
    resume?: string;
    resumeDirectory?: string;
    resumeArgs?: string[];
  },
  uiSettings: UiSettings,
  toolLog: ToolLog,
): {
  toolLog: ToolLog;
  route: { provider: string; model?: string };
  resume: string | undefined;
  resumeDirectory: string | undefined;
  commands: ReturnType<typeof commandMenu>;
  stats: SessionStats | undefined;
  pendingFiles: AdmittedPromptContentPart[];
  liveAssistant: AssistantMessageComponent | undefined;
  hideThinkingBlock: boolean;
  busyDepth: number;
  starting: boolean;
  startupFailed: boolean;
  checkingAuth: boolean;
  blockedPrompt: string | undefined;
  announcedAuth: Set<string>;
  running: boolean;
  closing: boolean;
  stopping: boolean;
  submittingQueued: boolean;
  continuationId: string | undefined;
  pendingStartupConnection: { route: Route; sessionId?: string } | undefined;
  decision: ((value: string | null) => void) | undefined;
  askQueue: { message: string; signal?: AbortSignal; resolve: (value: string | null) => void }[];
  selecting: boolean;
  overlayHandles: OverlayHandle[];
  overlayPanels: Component[];
  bashContext: string;
  uiSettings: UiSettings;
  themeSetting: string | undefined;
  lastAssistant: string | undefined;
  gndspOn: boolean;
  gndspTimer: ReturnType<typeof setTimeout> | undefined;
} {
  return {
    toolLog,
    route: initial as { provider: string; model?: string },
    resume: initial.resume as string | undefined,
    resumeDirectory: initial.resumeDirectory as string | undefined,
    commands: commandMenu(),
    stats: undefined as SessionStats | undefined,
    pendingFiles: [] as AdmittedPromptContentPart[],
    liveAssistant: undefined as AssistantMessageComponent | undefined,
    hideThinkingBlock: uiSettings.hideThinkingBlock ?? false,
    busyDepth: 0,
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
    themeSetting: readThemeSetting(),
    lastAssistant: undefined as string | undefined,
    gndspOn: false,
    gndspTimer: undefined as ReturnType<typeof setTimeout> | undefined,
  };
}

// ===== End helpers =====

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
  hooks: {
    afterFirstPaint?: () => Promise<void>;
    /** Register the extension UI context so custom plugins with `"ui": true` can receive it. */
    registerExtensionUi?: (ui: unknown) => void;
  } = {},
) {
  // TUI-side preferences (~/.config/dspi/settings.json) — read early: the
  // TUI options and editor are configured from them.
  const uiSettings: UiSettings = readUiSettings();
  const themeSetting: string | undefined = readThemeSetting();

  // Use extracted helpers for component creation
  const { tui, pasteFromClipboard } = createTui(uiSettings);
  const {
    header,
    transcript,
    queueView,
    queue,
    statusContainer,
    programStatus,
    programResume,
    footerDataProvider,
    footerContainer,
  } = createCoreComponents(tui, options);
  const { editor, editorTheme } = createEditor(tui, uiSettings, pasteFromClipboard);
  const themeController = createThemeControllerInstance(tui, uiSettings, themeSetting);
  const toolLog = createToolLogInstance(uiSettings);

  /**
   * Shared mutable state. Extracted modules (ui-commands, ui-streaming,
   * ui-keybindings) receive this object as `ctx` and read/write `ctx.*`,
   * replacing the closure variables `runUI` used to own.
   */
  const st = createInitialState(initial, uiSettings, toolLog);

  const footerSession = createFooterSessionHelper(options, runtime, st);
  let footer: FooterComponent | undefined;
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

  const { scroll, history, widgetsAbove, widgetsBelow } = createLayout(
    tui,
    header,
    transcript,
    queueView,
    statusContainer,
    editor,
    footerContainer,
  );

  // Aliased, not spread: `{ ...st }` snapshotted the primitive fields, so
  // `ctx.stats = …` from an extracted module never reached `st.stats`.
  const ctx = createAliasedContext(st) as unknown as UIContext;
  const { promise: done, resolve: finish } = Promise.withResolvers<void>();
  // Exposed on ctx so the extracted shutdown path can resolve the promise.
  Object.assign(ctx, { donePromise: done, finish });

  tui.setFocus(editor);
  setAutocomplete();

  function setAutocomplete() {
    editor.setAutocompleteProvider(
      new Autocomplete(st.commands, options.cwd, (query, signal) =>
        runtime.session ? runtime.references(query, signal) : Promise.resolve([]),
      ),
    );
  }

  async function refreshSkillCommands(): Promise<void> {
    if (!runtime.session) return;
    try {
      const items = await runtime.references('skill:', new AbortController().signal);
      const skillCommands = items
        .filter(
          (item): item is { value: string; label: string; description?: string } =>
            item.value.startsWith('/') && item.label.startsWith('@skill:'),
        )
        .map((item) => ({
          name: 'skill:' + item.value.slice(1),
          description: item.description ?? '',
          argumentHint: undefined,
        }));
      if (skillCommands.length > 0) {
        const existingNames = new Set(st.commands.map((c) => c.name));
        const newCommands = skillCommands.filter((c) => !existingNames.has(c.name));
        if (newCommands.length > 0) {
          st.commands = [...st.commands, ...newCommands].sort((a, b) =>
            a.name.localeCompare(b.name),
          );
          setAutocomplete();
        }
      }
    } catch {
      // Ignore errors - skills are optional
    }
  }

  async function runBusy(action: () => Promise<unknown>, label = 'Error') {
    st.busyDepth += 1;
    update();
    try {
      await action();
    } catch (error) {
      add(label, error instanceof Error ? error.message : String(error));
    } finally {
      // Depth, not a boolean: a command that finishes while another holds the
      // gate must not reopen submission underneath it.
      st.busyDepth = Math.max(0, st.busyDepth - 1);
      update();
    }
  }

  function update() {
    const directory = st.stats?.session?.directory ?? options.cwd;
    // Same shortening the footer and session list use (see `ui-helpers.ts`).
    const shownDirectory = displayDirectory(directory);
    const queued = queue.length ? ` · ${queue.length} queued` : '';
    const routeLine = `${st.route.provider}/${st.route.model ?? 'no model'} · ${shownDirectory}${queued}`;
    // A streaming turn owns the status row and the program status: `update()`
    // runs from every `runBusy`/`connect`/`enqueue` boundary, so writing the
    // idle form unconditionally used to flip a live stream to "Ready" and the
    // program status to idle — the assistant kept typing while the chrome
    // claimed it had finished. The streaming loop already sets the precise row
    // (working / thinking / retry / compaction), so while a turn runs this only
    // restores the program status and never stamps over it.
    if (st.running) {
      programStatus.working();
    } else if (queued) {
      // The route/context line lives in the footer; the queue count rides the status area.
      statusContainer.show('idle', {
        message: `Ready · ${queue.length} queued`,
      });
      programStatus.idle(routeLine);
    } else {
      programStatus.idle(routeLine);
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
    // Loop mode's footer row. The driver owns the state; this only asks for the
    // one-line rendering and adds or removes the row, so the loop read of the
    // status never depends on the footer being mounted.
    const loopLine = safeRead(ctx.runtime, () => formatLoopStatus(ctx.runtime.loopStatus()));
    if (loopLine === undefined || loopLine.trim() === '')
      footerDataProvider.removeExtensionStatus('dspi.loop');
    else footerDataProvider.setExtensionStatus('dspi.loop', loopLine);
    const vibe = safeRead(ctx.runtime, () => {
      const status = ctx.runtime.vibeStatus();
      return status.enabled ? `🌈 Vibe (${status.level})` : undefined;
    });
    if (vibe === undefined || vibe.trim() === '')
      footerDataProvider.removeExtensionStatus('dspi.vibe');
    else footerDataProvider.setExtensionStatus('dspi.vibe', vibe);
    // Submission gates live in `handleSubmit`, which reports why it refused (a
    // transient operation is applying, the boot is still starting). Locking the
    // editor itself on `busy` made Enter a no-op with zero feedback mid-stream,
    // so only lifecycle gates belong here.
    editor.disableSubmit = (st.starting || st.startupFailed || st.stopping) && !st.decision;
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

  /**
   * Hold `text` until the running turn finishes, then drain it (one queued
   * item per completed turn, from `executeTurn`'s finally). Queued lines are
   * the single landing zone for everything submitted mid-turn: plain prompts,
   * bash mode, slash commands and native dsh commands alike — the alternative
   * (applying them against a live agent) is what corrupted turns before.
   */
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
   * prompts/attachments. Used by `/model` when the session is idle — mid-turn
   * submissions queue first (see `canRunDuringTurn`), so a model change never
   * races a streaming turn.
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
  function showPanel(panel: Panel) {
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
    items: SelectItem[],
    title: string,
    onSelect: (value: string) => void,
    selected?: string,
    searchable = true,
  ): SearchPicker {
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

  /** Copy with selection support - tries selection first, then falls back to last message. */
  async function copyWithSelection() {
    await copyWithSelectionFlow(ctx);
  }

  function renderToText(component: {
    render(width: number): readonly string[];
  }): string | undefined {
    return renderToTextFlow(component);
  }

  /** Ctrl+Tab: cycle the model's reasoning effort. */
  async function cycleThinking() {
    await cycleThinkingFlow(ctx);
  }

  /** Ctrl+T: show or hide every reasoning block in the transcript (pi-style). */
  async function toggleThinkingBlockVisibility() {
    await toggleThinkingBlockVisibilityFlow(ctx);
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
    programResume,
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
  // Panel openers come from ui-panels.ts. They take `ctx` as their first
  // parameter, so each must be wrapped in a closure that passes it — a bare
  // reference assigned here would be called with zero arguments and crash on
  // `ctx.runtime` (the panel functions never see `this`).
  Object.assign(ctx, {
    openScopedModelsPicker: () => openScopedModelsPickerPanel(ctx),
    openConfigSelector: () => openConfigSelectorPanel(ctx),
    openTreeSelector: () => openTreeSelectorPanel(ctx),
    openTodoPanel: () => openTodoPanelPanel(ctx),
    openSubagentPanel: () => openSubagentPanelPanel(ctx),
    openTrustSelector: () => openTrustSelectorPanel(ctx),
    openImportSession: () => openImportSessionPanel(ctx),
    reloadResources: () => reloadResourcesPanel(ctx),
    openSettingsSubmenu: () => openSettingsSubmenuPanel(ctx),
    openShowImagesSelector: () => openShowImagesSelectorPanel(ctx),
    openLoopPanel: () => openLoopPanelPanel(ctx),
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
    copyWithSelection,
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
    // `executeTurn` takes ctx as its first parameter (like the panel openers),
    // so it must be wrapped too — a bare reference would shift `text` into the
    // ctx slot the moment any caller reaches for ctx.executeTurn.
    executeTurn: (...args: Parameters<typeof executeTurn>) =>
      executeTurn(ctx, ...(args.slice(1) as [string, boolean, string | undefined])),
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

  // The extension UI context: the API a UI-extension receives. Built after the
  // keybindings so factories can resolve keys; handed to a plugin through
  // `ctx.extensionUi`, which is the seam `custom-plugins.json` extensions talk
  // to the TUI through.
  const extensionUi = createExtensionUIContext({
    tui,
    theme: themeController,
    // pi-tui types `matches` on the manager as (string, Keybinding); the
    // extension host only needs (string, string). Adapt at the boundary.
    keybindings: {
      matches: (data: string, key: string) =>
        keybindings.matches(data, key as import('@earendil-works/pi-tui').Keybinding),
    },
    showPanel: (panel) => ctx.showPanel(panel),
    showPanelTracked: (panel) => {
      ctx.showPanel(panel);
      return ctx.overlayHandles[ctx.overlayHandles.length - 1] as OverlayHandle;
    },
    dismissPanel: (clearAll?: boolean) => ctx.dismissPanel(clearAll),
    panelHeight: () => ctx.panelHeight(),
    add: (label, text, stop, reasoning) => ctx.add(label, text, stop, reasoning),
    runBusy: (action, label) => ctx.runBusy(action, label),
    editor,
    footerData: footerDataProvider,
    status: {
      show: (kind, message) => {
        if (kind === 'idle') statusContainer.show('idle');
        else statusContainer.show(kind, message === undefined ? {} : { message });
        tui.requestRender();
      },
    },
    setFooter: (component) => {
      footerContainer.clear();
      footerContainer.addChild(component);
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
  }

  /** Open the first session after a successful (or recovered) boot. */
  async function openInitialSession(): Promise<void> {
    await openInitialSessionFlow(ctx);
  }

  const uninstallCrashHandlers = installCrashHandlers({ tui });
  options.signal?.addEventListener('abort', signalHandler, { once: true });
  process.on('SIGINT', signalHandler);
  process.on('SIGTERM', signalHandler);
  process.on('SIGHUP', signalHandler);
  let restoreConsole: (() => void) | undefined;
  try {
    // DSH provider plugins write diagnostics with console.warn/error. The TUI
    // owns the terminal, so capture those lines in a log instead of letting
    // them corrupt the chat area.
    restoreConsole = captureConsole(dshCachePath({ dshHome: options.dshHome }, 'dspi', 'tui.log'));

    // Initialize structured logger with correlation ID
    const correlationId = `tui-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    logger.info('TUI startup initiated', {
      correlationId,
      cwd: options.cwd,
      provider: initial.provider,
      model: initial.model,
    });

    // Initialize health check endpoints
    health.init();
    health.setVersion(packageVersion());
    health.setRuntime(runtime);

    // Initialize metrics
    metrics.init();

    tui.start();
    programResume.report();
    update();
    // Initialize theme controller: applies theme, queries terminal colors (DA1)
    themeController.applyFromSettings();
    await runAfterFirstPaint();
    // Wait for terminal colors to be reported (DA1) before connecting
    // Do not block first paint on the terminal color query (DA1): apply the
    // theme immediately and let colors arrive asynchronously.
    void themeController.waitForTerminalColors();

    logger.info('TUI startup complete', { correlationId, startupFailed: st.startupFailed });

    if (!st.startupFailed) {
      await openInitialSession();
      // Skills are now loaded; add them to the slash command menu.
      await refreshSkillCommands();
    }
    await done;
  } finally {
    options.signal?.removeEventListener('abort', signalHandler);
    st.decision?.(null);
    keybindings.dispose();
    themeController.dispose();
    footerDataProvider.dispose();
    themeController.disableAutoSync();
    programResume.clear();
    tui.stop({ preserveScreen: true });
    try {
      await runtime.close();
    } finally {
      restoreConsole?.();
    }
    // Shutdown metrics (clears intervals)
    metrics.shutdown();
    uninstallCrashHandlers();
    process.off('SIGINT', signalHandler);
    process.off('SIGTERM', signalHandler);
    process.off('SIGHUP', signalHandler);
    if (st.continuationId)
      process.stdout.write(`${continuationCommand(st.continuationId, initial.resumeArgs)}\n`);
  }
}
