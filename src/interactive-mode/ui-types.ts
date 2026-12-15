/**
 * Type definitions for UI state and context shared across extracted modules.
 * Replaces `ctx: any` with proper typing for compile-time safety.
 */

import type { Runtime } from '../runtime/runtime.ts';
import type { ModelSelection } from '@deepseek-ai/dsh-agent';
import type {
  Route,
  Callbacks,
  CredentialSource,
  SessionStats,
  AdmittedPromptContentPart,
} from '../runtime/contract.ts';
import type {
  Component,
  OverlayHandle,
  EditorTheme,
  TuiAltScreen,
  SelectItem,
} from '@earendil-works/pi-tui';
import type { UiSettings, MermaidMode } from './settings-store.ts';
import type { RuntimeOptions } from '../runtime/contract.ts';
import type { BashIntent } from './bash-mode.ts';
import type { ReasoningEffortId } from '@deepseek-ai/dsh-llm';

import { ToolLog } from './tools.ts';
import { AssistantMessageComponent } from './components/assistant-message.ts';
import { ToolRow } from './tools.ts';
import { BashExecutionComponent } from './bash-execution.ts';
import { CompactionSummaryMessageComponent } from './components/compaction-summary-message.ts';
import { BranchSummaryMessageComponent } from './components/branch-summary-message.ts';
import { HeaderComponent } from './components/header.ts';
import { Transcript } from './presentation.ts';
import { QueueView } from './presentation.ts';
import { QueuedMessage } from './presentation.ts';
import { PromptEditor } from './presentation.ts';
import { StatusIndicatorContainer } from './components/status-container.ts';
import { ProgramStatusReporter } from './program-status.ts';
import type { ProgramResumeReporter } from './program-resume.ts';
import { FooterDataProvider } from './footer-data-provider.ts';
import { FooterComponent } from './footer.ts';
import { Container } from '@earendil-works/pi-tui';
import { ScrollView } from '@earendil-works/pi-tui';
import { ThemeController } from './theme.ts';
import { ModelPickerHost } from './model-picker.ts';
import { AuthHost } from './auth-flow.ts';
import { KeybindingsManager } from './keybindings.ts';
import { createExtensionWidgetContainer } from './extensions.ts';
import type { SearchPicker } from './picker.ts';
import type { SlashCommand } from '@earendil-works/pi-tui';

/**
 * Footer session data shape used by FooterComponent.
 * Matches FooterOptions["session"] from footer.ts
 */
export interface FooterSessionData {
  sessionManager: {
    getCwd: () => string;
    getSessionId: () => string;
    getLeafId: () => string;
    getEntryCount: () => number;
    getSessionName: () => string | undefined;
    getEntries: () => FooterEntry[];
  };
  routedModel?: { model: ModelSelection; thinkingLevel?: ReasoningEffortId } | undefined;
  model?:
    | { provider: string; id: string; reasoning?: ReasoningEffortId; contextWindow?: number }
    | undefined;
  thinkingLevel?: string;
  autoCompactionEnabled?: boolean;
  getContextUsage: () => { percent: number | null; contextWindow?: number } | undefined;
  limits?: import('../utils/limits.ts').AccountLimits;
}

export interface FooterUsageEntry {
  type: 'usage';
  usage: {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
    cost?: number;
    reasoningTokens?: number;
  };
}

export interface FooterMessageEntry {
  type: 'message';
  message: {
    role: string;
    usage?: {
      input?: number;
      output?: number;
      cacheRead?: number;
      cacheWrite?: number;
      cost?: number;
      reasoningTokens?: number;
    };
  };
}

/** One row the footer may render: usage totals, per-message usage, or a summary block. */
export type FooterEntry =
  | FooterUsageEntry
  | FooterMessageEntry
  | {
      type: 'branch_summary' | 'compaction';
      usage: {
        input?: number;
        output?: number;
        cacheRead?: number;
        cacheWrite?: number;
        cost?: number;
        reasoningTokens?: number;
      };
    };

/**
 * Connect options shared between connect and switchModel.
 */
export interface ConnectOptions {
  sessionId?: string;
  notifyModel?: boolean;
  startup?: boolean;
  directory?: string;
  keepTranscript?: boolean;
}

/**
 * Shared mutable state owned by the orchestrator (ui.ts).
 * All extracted modules read/write through this object.
 */
export interface UIState {
  toolLog: ToolLog;
  route: { provider: string; model?: string };
  resume?: string;
  resumeDirectory?: string;
  commands: SlashCommand[];
  stats: SessionStats | undefined;
  pendingFiles: AdmittedPromptContentPart[];
  liveAssistant: AssistantMessageComponent | undefined;
  hideThinkingBlock: boolean;
  /**
   * How many transient operations (a command applying, a connect/switch, a
   * bash run) currently hold the submit gate. A plain boolean was shared by
   * three concurrent producers — `runBusy`, `connect`, `switchModel` — so the
   * first one to finish cleared the flag for operations still in flight; a
   * depth keeps the gate exact. Editor submission is refused while it is
   * non-zero (with a visible notice), never silently swallowed.
   */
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
  askQueue: {
    message: string;
    signal?: AbortSignal;
    resolve: (value: string | null) => void;
  }[];
  selecting: boolean;
  overlayHandles: OverlayHandle[];
  overlayPanels: Component[];
  bashContext: string;
  uiSettings: UiSettings;
  themeSetting: string | undefined;
  lastAssistant: string | undefined;
  /**
   * `/gndsp` auto-continue: after a completed turn, wait `gndspTimer` and
   * submit the GNDSP file as a user message — the same path as `/goaldsp`.
   * Per-session flag; never persisted, armed only while the agent is idle.
   */
  gndspOn: boolean;
  gndspTimer: ReturnType<typeof setTimeout> | undefined;
}

/**
 * Full context passed to extracted modules.
 * Extends UIState with UI components, runtime, hosts, and functions.
 */
export interface UIContext extends UIState {
  // UI components
  tui: TuiAltScreen;
  header: HeaderComponent;
  transcript: Transcript;
  queueView: QueueView;
  queue: { text: string; view: QueuedMessage }[];
  statusContainer: StatusIndicatorContainer;
  programStatus: ProgramStatusReporter;
  /** OSC 7577 reporter; present once the TUI is up. Optional for tests. */
  programResume?: ProgramResumeReporter;
  footerDataProvider: FooterDataProvider;
  footerContainer: Container;
  footer: FooterComponent | undefined;
  editor: PromptEditor;
  scroll: ScrollView;
  history: Container;
  widgetsAbove: ReturnType<typeof createExtensionWidgetContainer>;
  widgetsBelow: ReturnType<typeof createExtensionWidgetContainer>;
  editorTheme: EditorTheme;

  // Runtime & hosts
  runtime: Runtime;
  options: RuntimeOptions & { cwd: string };
  initial: {
    provider: string;
    model?: string;
    resume?: string;
    resumeDirectory?: string;
    resumeArgs?: string[];
  };
  callbacks: Callbacks;
  modelPickerHost: ModelPickerHost;
  authHost: AuthHost;
  keybindings: KeybindingsManager;

  // Functions
  update: () => void;
  refreshStats: () => Promise<void>;
  add: (
    label: string,
    text?: unknown,
    stop?: 'aborted' | 'length' | 'error',
    reasoning?: string,
  ) => void;
  runBusy: (action: () => Promise<unknown>, label?: string) => Promise<void>;
  ensureFooter: () => FooterComponent;
  enqueue: (text: string) => void;
  drainQueue: () => void;
  ask: (message: string, signal?: AbortSignal) => Promise<string | null>;
  drainAskQueue: () => void;
  clearQueue: () => number;
  persistSelection: () => Promise<void>;
  probeCredentialSource: (provider: string) => Promise<void>;
  announceCredentialSource: (provider: string, source: CredentialSource) => void;
  showPanel: (panel: Component) => void;
  dismissPanel: (clearAll?: boolean) => void;
  panelHeight: () => number;
  stop: () => Promise<void>;
  cancelTurn: () => void;
  requestExit: () => Promise<void>;
  suspendToBackground: () => void;
  cycleModel: (direction: 1 | -1) => Promise<void>;
  cycleThinking: () => Promise<void>;
  toggleThinkingBlockVisibility: () => Promise<void>;
  openExternalEditor: () => Promise<void>;
  copyLastMessage: () => Promise<void>;
  copyWithSelection: () => Promise<void>;
  renderToText: (component: Component) => string | undefined;
  runAfterFirstPaint: (hooks?: {
    afterFirstPaint?: () => Promise<void>;
    /** Register the extension UI context so custom plugins with `"ui": true` can reach it. */
    registerExtensionUi?: (ui: unknown) => void;
  }) => Promise<void>;
  openInitialSession: () => Promise<void>;
  pickModel: (sessionId?: string) => Promise<void>;
  pickProviderModel: (provider: string, sessionId?: string) => Promise<void>;
  openThemePicker: () => void;
  openThinkingSelector: () => Promise<void>;
  openSessionPicker: () => void;
  openSessionActionPicker: (action: 'archive' | 'restore' | 'pin' | 'unpin') => void;
  openTreeSelector: () => Promise<void>;
  openTodoPanel: () => Promise<void>;
  openSubagentPanel: () => Promise<void>;
  openTrustSelector: () => Promise<void>;
  openImportSession: () => Promise<void>;
  reloadResources: () => Promise<void>;
  openConfigSelector: () => Promise<void>;
  chooseResumeDirectory: (sessionId: string) => Promise<string | null | undefined>;
  applyResume: (value: string) => Promise<void>;
  startNewConversation: (clearScreen: boolean) => Promise<void>;
  dequeueToEditor: () => void;
  connect: (route: Route, connection?: ConnectOptions) => Promise<void>;
  switchModel: (route: Route, connection?: ConnectOptions) => Promise<void>;
  persistThemeSetting: (setting: string) => void;
  setAutocomplete: () => void;
  delegateToTopPanel: (data: string) => boolean;
  runBash: (intent: BashIntent) => Promise<void>;
  signIn: (provider?: string) => Promise<void>;
  signOut: (provider?: string) => Promise<void>;
  openSettingsSubmenu: () => Promise<void>;
  openShowImagesSelector: () => Promise<void>;
  openLoopPanel: () => Promise<void>;
  openScopedModelsPicker: () => Promise<void>;
  handleSlashCommand: (text: string) => Promise<{ handled: boolean; shouldReturn: boolean }>;
  executeTurn: (
    ctx: UIContext,
    text: string,
    fromQueue: boolean,
    draft: string | undefined,
  ) => Promise<void>;
  select: (
    items: SelectItem[],
    title: string,
    onSelect: (value: string) => void,
    selected?: string,
    searchable?: boolean,
  ) => SearchPicker;
  footerSession: () => FooterSessionData;
  themeController: ThemeController;
  mermaidMode: { current: MermaidMode };
  editorCommand: () => Promise<string | undefined>;
  editInExternalEditor: (options: {
    content: string;
    command: string;
  }) => Promise<{ status: string; content?: string; message?: string }>;
  finish: () => void;

  // Class components
  AssistantMessageComponent: typeof AssistantMessageComponent;
  ToolRow: typeof ToolRow;
  BashExecutionComponent: typeof BashExecutionComponent;
  CompactionSummaryMessageComponent: typeof CompactionSummaryMessageComponent;
  BranchSummaryMessageComponent: typeof BranchSummaryMessageComponent;

  // Shared state shortcut
  st: UIState;

  // Other
  mermaidTransformer: (
    markdown: string,
    context: { messageType?: string; isStreaming?: boolean; availableWidth: number },
  ) => string;
  markdownTheme: ReturnType<typeof import('./theme/theme.ts').getMarkdownTheme>;

  /** Extension UI context handed to custom plugins with `"ui": true`. */
  extensionUi?: unknown;
}

/**
 * Type guard to check if a value is a UIContext (for debugging).
 */
export function isUIContext(value: unknown): value is UIContext {
  return typeof value === 'object' && value !== null && 'runtime' in value && 'st' in value;
}
