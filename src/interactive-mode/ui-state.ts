import type { TuiAltScreen } from "@earendil-works/pi-tui";
import type { Runtime } from "../runtime/runtime.ts";
import type { RuntimeOptions, Route } from "../interfaces.ts";
import type { AdmittedPromptContentPart } from "@deepseek-ai/dsh-attachment";
import type { SessionStats } from "../utils/stats.ts";
import type { UiSettings, MermaidMode } from "./settings-store.ts";

import type { Component, OverlayHandle, EditorTheme } from "@earendil-works/pi-tui";

/**
 * TUI State interface - holds all mutable state for the UI.
 * Extracted from runUI() in ui.ts to improve separation of concerns.
 */
export interface TUIState {
  // Layout refs
  tui: TuiAltScreen;
  header: any; // HeaderComponent
  transcript: any; // Transcript
  queueView: any; // QueueView
  queue: { text: string; view: any }[];
  statusContainer: any; // StatusIndicatorContainer
  programStatus: any; // ProgramStatusReporter
  footerDataProvider: any; // FooterDataProvider
  footerContainer: any; // Container
  footer: any; // FooterComponent | undefined
  editor: any; // PromptEditor
  scroll: any; // ScrollView
  history: any; // Container
  widgetsAbove: any; // Container
  widgetsBelow: any; // Container
  footerContainer2: any; // Container (duplicate in original)
  editorTheme: EditorTheme;

  // Runtime
  runtime: Runtime;
  options: RuntimeOptions & { cwd: string };
  initial: {
    provider: string;
    model?: string;
    resume?: string;
    resumeDirectory?: string;
    resumeArgs?: string[];
  };

  // State variables
  route: Route;
  resume: string | undefined;
  resumeDirectory: string | undefined;
  commands: any[]; // SlashCommand[]
  stats: SessionStats | undefined;
  pendingFiles: AdmittedPromptContentPart[];
  toolLog: any; // ToolLog
  liveAssistant: any; // AssistantMessageComponent | undefined
  hideThinkingBlock: boolean;
  busy: boolean;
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
  mermaidMode: MermaidMode;
  themeSetting: string | undefined;
  lastAssistant: string | undefined;
}

/**
 * Create a TUIState from layout and initial values.
 * This extracts state initialization from runUI() in ui.ts.
 */
export function createTUIState(
  layout: any,
  runtime: Runtime,
  options: RuntimeOptions & { cwd: string },
  initial: {
    provider: string;
    model?: string;
    resume?: string;
    resumeDirectory?: string;
    resumeArgs?: string[];
  },
): TUIState {
  // Read settings
  const { readUiSettings, DEFAULT_UI_SETTINGS } = require("./settings-store.ts");
  const uiSettings = readUiSettings();
  const mermaidMode = uiSettings.mermaidMode ?? DEFAULT_UI_SETTINGS.mermaidMode;
  const themeSetting = require("./theme.ts").readThemeSetting();

  // Create toolLog
  const { ToolLog } = require("./tools.ts");
  const toolLog = new ToolLog();
  toolLog.imageSettings = {
    showImages: uiSettings.showImages ?? true,
    blockImages: uiSettings.blockImages ?? false,
    autoResizeImages: uiSettings.autoResizeImages ?? true,
    imageWidthCells: uiSettings.imageWidthCells ?? 40,
  };

  const state: TUIState = {
    // Layout refs
    tui: layout.tui,
    header: layout.header,
    transcript: layout.transcript,
    queueView: layout.queueView,
    queue: layout.queue,
    statusContainer: layout.statusContainer,
    programStatus: layout.programStatus,
    footerDataProvider: layout.footerDataProvider,
    footerContainer: layout.footerContainer,
    footer: layout.footer,
    editor: layout.editor,
    scroll: layout.scroll,
    history: layout.history,
    widgetsAbove: layout.widgetsAbove,
    widgetsBelow: layout.widgetsBelow,
    footerContainer2: layout.footerContainer,
    editorTheme: layout.editorTheme,

    // Runtime
    runtime,
    options,
    initial,

    // State variables
    route: { provider: initial.provider, model: initial.model ?? "" },
    resume: initial.resume,
    resumeDirectory: initial.resumeDirectory,
    commands: require("./commands.ts").commandMenu(),
    stats: undefined,
    pendingFiles: [],
    toolLog,
    liveAssistant: undefined,
    hideThinkingBlock: false,
    busy: false,
    starting: false,
    startupFailed: false,
    checkingAuth: false,
    blockedPrompt: undefined,
    announcedAuth: new Set<string>(),
    running: false,
    closing: false,
    stopping: false,
    submittingQueued: false,
    continuationId: undefined,
    pendingStartupConnection: undefined,
    decision: undefined,
    askQueue: [],
    selecting: false,
    overlayHandles: [],
    overlayPanels: [],
    bashContext: "",
    uiSettings,
    mermaidMode,
    themeSetting,
    lastAssistant: undefined,
  };

  return state;
}
