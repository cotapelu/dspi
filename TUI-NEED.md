# TUI-NEED.md — Full TUI Specification for lazydsh

**Generated**: 2026-12-07  
**Scope**: Complete TUI layer specification based on full codebase analysis of `src/interactive-mode/` (98 files, flat structure with single `components/` subdirectory)  
**Assumption**: Runtime is fully wrapped per `RUNTIME-NEED.md` (45 services including 3 Critical + 8 High + 7 Medium)  
**Architecture**: `src/interactive-mode/` with pi-tui (`@earendil-works/pi-tui`)

> **Lưu ý về cấu trúc thư mục**: `src/interactive-mode/` là **flat** — 63 file `.ts` ở gốc + 1 thư mục `components/` chứa 35 file component. **KHÔNG có thư mục con** như `components/extension/`, `components/auth/`, v.v. Tất cả 35 component nằm ngang hàng trong `src/interactive-mode/components/`.

---

## Executive Summary

| Category                | Current `lazydsh`    | Target Parity                                                    | Gap         |
| ----------------------- | -------------------- | ---------------------------------------------------------------- | ----------- |
| Extension System        | ❌ None              | ✅ Full (dialogs, overlays, widgets, terminal input)             | 🔴 Critical |
| Crash Recovery          | ❌ Basic stop()      | ✅ Full (uncaughtCrash, terminalLost, OSC 7577/7501)             | 🔴 Critical |
| Startup UI              | ❌ Manual /changelog | ✅ Auto (notices, header, welcome, resources)                    | 🟠 High     |
| Auth Dialogs            | ⚠️ Basic LoginDialog | ✅ 7 dialogs (OAuth, API key, ambient, Radius MCP)               | 🟠 High     |
| Mode System             | ⚠️ plan-mode only    | ✅ plan/goal/vibe/loop                                           | 🟠 High     |
| HUD System              | ❌ None              | ✅ Todo + Subagent HUD                                           | 🟠 High     |
| Clipboard/Paste         | ⚠️ Copy only         | ✅ Files, images, text, right-click                              | 🟠 High     |
| Session Tree/Navigation | ⚠️ Basic picker      | ✅ Tree, clone, fork, trust, rename                              | 🟡 Medium   |
| Settings Selector       | 6 settings           | ✅ 50+ settings                                                  | 🟡 Medium   |
| Queue Management        | Basic queue          | ✅ Steering/followUp/compaction queues                           | 🟡 Medium   |
| Signal Handling         | Basic SIGINT/SIGTERM | ✅ Full (SIGTERM/SIGHUP/SIGBREAK/uncaughtException/terminalLost) | 🟡 Medium   |
| OSC Terminal            | ❌ None              | ✅ OSC 7501/7577                                                 | 🟢 Low      |
| Model Management UI     | Basic pickers        | ✅ Rich selectors, refresh, warnings                             | 🟡 Medium   |
| Commands                | ~25                  | ✅ ~35 (+compact, export, import, easter eggs)                   | 🟢 Low      |

**Estimated TUI Components to Add**: ~60 new components + 20 enhanced components  
**Estimated Effort**: 8-12 weeks (after runtime Phase 1-2 complete)

---

## Cấu trúc thư mục thực tế (Flat)

```
src/interactive-mode/
├── ui.ts                          # 986 lines - Orchestrator chính
├── ui_before_refactor.ts          # 2802 lines - Backup trước refactor
├── ui-panels.ts                   # 719 - Overlay stack, panel openers, pickers
├── ui-lifecycle.ts                # 423 - Bash, boot, exit, stop, suspend
├── ui-streaming.ts                # 429 - executeTurn + renderSessionEvent
├── ui-commands.ts                 # 557 - 35+ slash commands
├── auth-flow.ts                   # 208 - Login/logout flows
├── ui-keybindings.ts              # 120 - Input listener + keybindings
├── ui-connect.ts                  # 219 - connect/switchModel/replayHistory
├── ui-callbacks.ts                # 153 - DSH callbacks (onAuth, onApproval, onUserQuestion)
├── ui-helpers.ts                  # 130 - safeRead, answerNeedsNotice, canRunDuringTurn
├── ui-types.ts                    # 316 - UIState, UIContext, FooterSessionData, etc.
├── ui-context.ts                  # 95 - Context factory (aliased context)
├── ui-connect.ts                  # 219 - connect/switchModel/replayHistory
├── runtime-events.ts              # 162 - DSH event types + eventText parser
├── tui-renderer.ts                # 119 - TUI creation + proxy reference
├── tui-console.ts                 # 58 - Console capture to log file
├── theme.ts                       # 504 - Complete theme system
├── keybindings.ts                 # 339 - Full keybinding system
├── keybinding-hints.ts            # 58 - Dynamic key display formatting
├── settings-store.ts              # 79 - UiSettings persistence
├── model-cycle.ts                 # 21 - Provider cycling logic
├── interrupt.ts                   # 16 - Ctrl+C action logic
├── bash-mode.ts                   # 41 - `!cmd` / `!!cmd` parsing
├── bash-execution.ts              # 210 - Bash command streaming component
├── clipboard.ts                   # 41 - Cross-platform copy to clipboard
├── model-cycle.ts                 # 21 - Provider cycling logic
├── clipboard.ts                   # 41 - Cross-platform copy to clipboard
├── changelog.ts                   # 125 - Changelog display component
├── command-runner.ts              # 66 - CLI command execution
├── detail.ts                      # 210 - Tool detail rendering
├── external-editor.ts             # 131 - External editor integration
├── extensions.ts                  # 97 - Extension widget system
├── highlight.ts                   # 215 - Syntax highlighting
├── model-picker.ts                # 156 - Model selector flows
├── model-selector.ts              # 495 - Full model picker component
├── model-search.ts                # 48 - Model search utilities
├── model-catalog-refresh.ts       # 76 - Model catalog refresh coordinator
├── model-catalog-runtime.ts       # 36 - Static catalog adapter
├── picker.ts                      # 155 - SearchPicker component
├── autocomplete.ts                # 28 - @/path and /slash autocomplete
├── session-select.ts              # 164 - Standalone session picker (pre-TUI)
├── resume-directory.ts            # 35 - Resume directory picker
├── session-share.ts               # 21 - Session share link generation
├── session-selector.ts            # - Session picker component
├── session-share.ts               # 21 - Session share URL
├── bug-report.ts                  # 54 - GitHub issue generation
├── show-changelog.ts              # 14 - Changelog panel opener
├── cli-auth.ts                    # 265 - Terminal auth implementation
├── command-runner.ts              # 66 - CLI command execution
├── bug-report.ts                  # 54 - GitHub issue template
├── show-changelog.ts              # 14 - Changelog panel opener
├── changelog.ts                   # 125 - Changelog display component
├── bug-report.ts                  # 54 - GitHub issue template
├── command-runner.ts              # 66 - CLI command execution
├── session-share.ts               # 21 - Session share URL
├── cli-auth.ts                    # 265 - Terminal auth implementation
├── model-cycle.ts                 # 21 - Provider cycling logic
├── clipboard.ts                   # 41 - Cross-platform copy to clipboard
├── changelog.ts                   # 125 - Changelog display component
├── command-runner.ts              # 66 - CLI command execution
├── detail.ts                      # 210 - Tool detail rendering
├── external-editor.ts             # 131 - External editor integration
├── extensions.ts                  # 97 - Extension widget system
├── highlight.ts                   # 215 - Syntax highlighting
├── model-picker.ts                # 156 - Model selector flows
├── model-selector.ts              # 495 - Full model picker component
├── model-search.ts                # 48 - Model search utilities
├── model-catalog-refresh.ts       # 76 - Model catalog refresh coordinator
├── model-catalog-runtime.ts       # 36 - Static catalog adapter
├── picker.ts                      # 155 - SearchPicker component
├── autocomplete.ts                # 28 - @/path and /slash autocomplete
├── session-select.ts              # 164 - Standalone session picker (pre-TUI)
├── resume-directory.ts            # 35 - Resume directory picker
├── session-share.ts               # 21 - Session share URL generation
├── session-selector.ts            # - Session picker component
├── session-selector-search.ts     # 345 - Session search/filter/tree utilities
├── session-share.ts               # 21 - Session share URL generation
├── cli-auth.ts                    # 265 - Terminal auth implementation
├── ui-panels.ts                   # 719 - Overlay stack, panel openers, pickers
├── ui-lifecycle.ts                # 423 - Bash, boot, exit, stop, suspend
├── ui-streaming.ts                # 429 - executeTurn + renderSessionEvent
├── ui-commands.ts                 # 557 - 35+ slash commands
├── auth-flow.ts                   # 208 - Login/logout flows
├── ui-keybindings.ts              # 120 - Input listener + keybinding matching
├── ui-commands.ts                 # 557 - 35+ slash commands
├── commands.ts                    # 40 - SlashCommand list for autocomplete
├── ui-callbacks.ts                # 153 - DSH callbacks
├── ui-connect.ts                  # 219 - connect/switchModel/replayHistory
├── auth-flow.ts                   # 208 - Login/logout flows
├── ui-keybindings.ts              # 120 - Input listener + keybinding matching
├── ui-panels.ts                   # 719 - Overlay stack, panel openers, pickers
├── ui-lifecycle.ts                # 423 - Bash, boot, exit, stop, suspend
├── ui-streaming.ts                # 429 - executeTurn + renderSessionEvent
├── ui-commands.ts                 # 557 - 35+ slash commands
├── commands.ts                    # 40 - SlashCommand list
├── ui-types.ts                    # 316 - Type definitions
├── ui-context.ts                  # 95 - Context factory
├── ui-helpers.ts                  # 130 - Helpers
├── ui-before_refactor.ts          # 2802 - Legacy backup
├── ui.ts                          # 986 - Orchestrator

components/
├── assistant-message.ts           # 413 - Streaming assistant with BlockLedger
├── branch-summary-message.ts      # - Branch summary component
├── compaction-summary-message.ts  # - Compaction summary component
├── custom-editor.ts               # PromptEditor extending pi-tui CustomEditor
├── custom-entry.ts                # Custom session entry rendering
├── custom-message.ts              # Custom message rendering
├── dynamic-border.ts              # Expandable border component
├── earendil-announcement.ts       # Easter egg component
├── extension-editor.ts            # Extension editor dialog
├── extension-input.ts             # Extension input dialog
├── extension-selector.ts          # Extension command selector
├── footer.ts                      # 302 - Footer component
├── header.ts                      # Header with logo/version/key hints
├── login-dialog.ts                # OAuth/API key/secret login
├── markdown-transform.ts          # Markdown transforms
├── mermaid.ts                     # Mermaid diagram transformer
├── oauth-selector.ts              # Provider selector with auth type
├── pi-logo.ts                     # Logo rendering
├── provider-brand.ts              # Provider branding
├── radius-login-selector.ts       # Radius login selector
├── scoped-models-selector.ts      # Enable/disable models per provider
├── session-selector.ts            # Session picker with archive/pin
├── settings-selector.ts           # 396 - Settings UI (6 settings)
├── settings-submenu.ts            # Stepped submenu for advanced settings
├── show-images-selector.ts        # Image display toggle
├── skill-invocation-message.ts    # Skill invocation rendering
├── status-container.ts            # Status indicators container
├── status-indicator.ts            # Working/Retry/Compaction indicators
├── themed-text.ts                 # Themed text component
├── tool-execution.ts              # Tool execution component
├── tree-selector.ts               # 1000+ - Session tree navigation with folding
├── trust-selector.ts              # Project trust selector
├── user-message.ts                # 101 - User message markdown
├── user-message-selector.ts       # Fork session from user messages
├── visual-truncate.ts             # Visual truncation utility
├── trim-blanks.ts                 # Trim blanks utility
├── skill-invocation-message.ts    # Skill invocation rendering
├── session-selector-search.ts     # 345 - Session search/filter/tree utilities
```

---

## 1. Extension System (🔴 Critical — 8 Components + API)

> **Vị trí file mới**: `src/interactive-mode/components/extension-dialog-stack.ts`, `components/extension-selector.tsx`, `components/extension-confirm.tsx`, `components/extension-input.tsx`, `components/extension-editor.tsx`, `components/extension-custom.tsx`, `extension-dialog-stack.ts`, `extension-ui-context.ts`, `extension-terminal-input.ts`, `extension-widgets.ts`

### 1.1 Extension Dialog Stack

```typescript
// src/interactive-mode/extension-dialog-stack.ts
interface ExtensionDialog {
  component: Component;
  blocked: boolean;
}

class ExtensionDialogStack {
  private dialogs: ExtensionDialog[] = [];
  push(component: Component, blocked: boolean): void;
  pop(component: Component): void;
  getTop(): Component | undefined;
  clear(): void;
}
```

### 1.2 Extension Selectors

```typescript
// src/interactive-mode/components/extension-selector.tsx
interface ExtensionSelectorProps {
  title: string;
  options: ExtensionSelectItem[];
  onSelect: (option: ExtensionSelectItem) => void;
  onCancel: () => void;
  onToggleToolsExpanded?: () => void;
  tui: TUI;
  timeout?: number;
}

interface ExtensionSelectItem {
  id: string;
  label: string;
  description?: string;
  action?: () => void;
}
```

### 1.3 Extension Confirm/Input/Editor

```typescript
// src/interactive-mode/components/extension-confirm.tsx
// src/interactive-mode/components/extension-input.tsx
// src/interactive-mode/components/extension-editor.tsx
```

### 1.4 Extension Custom Component (Overlay & Inline)

```typescript
// src/interactive-mode/components/extension-custom.tsx
interface ExtensionCustomProps {
  factory: (
    ui: TUI,
    theme: Theme,
    keybindings: Keybindings,
    close: (result: any) => void,
  ) => Component;
  options?: {
    overlay?: boolean;
    overlayOptions?: OverlayOptions | (() => OverlayOptions);
    blocked?: boolean;
    onHandle?: (handle: OverlayHandle) => void;
  };
}
```

### 1.5 Extension Widgets (Above/Below Editor)

```typescript
// src/interactive-mode/extension-widgets.tsx
interface ExtensionWidget {
  key: string;
  content: Component | string[];
  options?: { placement: 'aboveEditor' | 'belowEditor' };
}

// Methods:
// setExtensionWidget(key, content, options)
// clearExtensionWidgets()
```

### 1.6 Extension Terminal Input Listeners

```typescript
// src/interactive-mode/extension-terminal-input.ts
function addExtensionTerminalInputListener(handler: (data: string) => boolean): () => void;
function rebindExtensionTerminalInputListeners(): void;
function clearExtensionTerminalInputListeners(): void;
```

### 1.6 Extension UI Context (for extensions)

```typescript
// src/interactive-mode/extension-ui-context.ts
interface ExtensionUIContext {
  select: (title: string, options: ExtensionSelectItem[], opts?) => Promise<string | undefined>;
  confirm: (title: string, message: string, opts?) => Promise<boolean>;
  input: (title: string, placeholder: string, opts?) => Promise<string | undefined>;
  notify: (message: string, type?: 'info' | 'warning' | 'error') => void;
  onTerminalInput: (handler: (data: string) => boolean) => () => void;
  setStatus: (key: string, text: string) => void;
  setWorkingMessage: (message: string) => void;
  setWorkingVisible: (visible: boolean) => void;
  setWorkingIndicator: (options: WorkingIndicatorOptions) => void;
  setHiddenThinkingLabel: (label: string) => void;
  setWidget: (key: string, content: any, options?) => void;
  setFooter: (factory: FooterFactory) => void;
  setHeader: (factory: HeaderFactory) => void;
  setTitle: (title: string) => void;
  custom: (factory, options?) => Promise<any>;
  pasteToEditor: (text: string) => void;
  setEditorText: (text: string) => void;
  getEditorText: () => string;
  editor: (title: string, prefill: string) => Promise<string | undefined>;
  addAutocompleteProvider: (factory: AutocompleteProviderFactory) => void;
  setEditorComponent: (factory: EditorFactory) => void;
  getEditorComponent: () => EditorFactory | undefined;
  get theme() { return theme; }
  getAllThemes: () => ThemeWithPath[];
  getTheme: (name: string) => Theme | undefined;
  setTheme: (themeOrName: Theme | string) => ThemeResult;
  getToolsExpanded: () => boolean;
  setToolsExpanded: (expanded: boolean) => void;
}
```

---

## 2. Crash Recovery & Terminal Integration (🔴 Critical — 5 Components)

> **Vị trí file mới**: `crash-handler.ts`, `terminal-lost.ts`, `signal-handlers.ts`, `program-resume.ts`, `program-status.ts` (ngang hàng với `ui.ts`)

### 2.1 Uncaught Exception Handler

```typescript
// src/interactive-mode/crash-handler.ts
function setupUncaughtCrashHandler(ui: TUI, runtime: Runtime): void {
  process.prependListener('uncaughtException', (error) => {
    ui.stop(); // Restore terminal
    console.error('Uncaught exception:', error);
    runtime.recordCrash('uncaught_exception', error);
    process.exit(1);
  });
}
```

### 2.2 Terminal Lost Handler

```typescript
// src/interactive-mode/terminal-lost.ts
const DEAD_TERMINAL_ERROR_CODES = new Set(['EIO', 'EPIPE', 'ENOTCONN', 'ENOTTY']);
const TERMINAL_LOST_EXIT_TIMEOUT_MS = 5000;

function setupTerminalLostHandler(ui: TUI, runtime: Runtime): void {
  const handler = (error: Error) => {
    if (!isDeadTerminalError(error)) throw error;
    handleTerminalLost(ui, runtime, error);
  };

  for (const stream of [process.stdin, process.stdout, process.stderr]) {
    stream.on('error', handler);
  }
}

function handleTerminalLost(ui: TUI, runtime: Runtime, error: Error): void {
  // Record crash, kill children, dispose runtime, exit with 129
}
```

### 2.3 Signal Handlers (SIGTERM, SIGHUP, SIGBREAK, uncaughtException)

```typescript
// src/interactive-mode/signal-handlers.ts
function registerSignalHandlers(runtime: Runtime, ui: TUI): () => void {
  const signals = ['SIGTERM', 'SIGHUP'];
  if (process.platform === 'win32') signals.push('SIGBREAK');

  for (const signal of signals) {
    const handler = () => {
      runtime.shutdown({ fromSignal: true });
    };
    process.prependListener(signal, handler);
  }

  // Terminal error handlers on stdin/stdout/stderr
  // Uncaught exception handler
}
```

### 2.4 OSC 7577 Program Resume

```typescript
// src/interactive-mode/program-resume.ts
class ProgramResumeReporter {
  constructor(
    private token: string,
    private getTerminal: () => Terminal,
    private getCommand: () => string | undefined,
  ) {}

  report(): void; // Send OSC 7577 with resume command
  reportAgain(): void; // After SIGCONT
  reportIfNone(): void; // If not yet reported
  clear(): void; // Clear on interactive quit
}
```

### 2.5 OSC 7501 Program Status

```typescript
// src/interactive-mode/program-status.ts
class ProgramStatusReporter {
  constructor(private tui: TUI) {}

  report(status: ProgramStatus): void;
  idle(message?: string): void;
  working(message?: string): void;
  blocked(kind: 'permission' | 'question' | 'auth', message: string): void;
  done(message?: string): void;
  error(message: string): void;
  clear(): void;
}
```

---

## 3. Startup UI & Notices (🟠 High — 6 Components)

> **Vị trí file mới**: `components/startup-notices.tsx`, `components/builtin-header.tsx`, `components/welcome.tsx`, `components/changelog.tsx`, `components/loaded-resources.tsx`, `startup-checks.ts`

### 3.1 Startup Notices

```typescript
// src/interactive-mode/components/startup-notices.tsx
interface StartupNoticesProps {
  changelogMarkdown?: string;
  extensionChangelogUpdates: ExtensionChangelogUpdate[];
  settings: Settings;
  version: string;
  onCollapseChangelog: () => void;
}
```

### 3.2 Built-in Header with Logo & Key Hints

```typescript
// src/interactive-mode/components/builtin-header.tsx
interface BuiltInHeaderProps {
  version: string;
  keyHints: string[];
  showLogo: boolean;
  onLogoClick: (column: number, row: number) => void;
  expansionState: boolean;
  onExpansionChange: (expanded: boolean) => void;
}
```

### 3.3 Welcome Component (First Run)

```typescript
// src/interactive-mode/components/welcome.tsx
interface WelcomeProps {
  version: string;
  modelName: string;
  providerName: string;
  recentSessions: RecentSession[];
  lspServers: LspServerInfo[];
  onIntroPlay: () => void;
}
```

### 3.4 Changelog Display

```typescript
// src/interactive-mode/components/changelog.tsx
interface ChangelogProps {
  markdown: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
}
```

### 3.5 Loaded Resources Display

```typescript
// src/interactive-mode/components/loaded-resources.tsx
interface LoadedResourcesProps {
  skills: SkillSummary[];
  prompts: PromptSummary[];
  themes: ThemeSummary[];
  extensions: ExtensionSummary[];
  contextFiles: string[];
  diagnostics: Diagnostic[];
  expansionState: boolean;
}
```

### 3.6 Startup Checks

```typescript
// src/interactive-mode/startup-checks.ts
async function checkForNewVersion(currentVersion: string): Promise<Release | undefined>;
async function checkForPackageUpdates(): Promise<string[]>;
async function checkTmuxKeyboardSetup(): Promise<string | undefined>;
async function ensureToolsAvailable(ui: TUI): Promise<void>; // fd, rg
```

---

## 4. Auth Dialogs (🟠 High — 7 Dialogs)

> **Vị trí file mới**: `components/login-auth-type-selector.tsx`, `components/login-provider-selector.tsx`, `components/oauth-selector.tsx`, `components/login-dialog.tsx`, `components/api-key-login-dialog.tsx`, `components/ambient-auth-dialog.tsx`, `components/radius-mcp-offer.tsx`

### 4.1 Login Auth Type Selector

```typescript
// components/login-auth-type-selector.tsx
interface LoginAuthTypeSelectorProps {
  providerOptions: LoginProviderOption[];
  onSelect: (authType: 'oauth' | 'api_key') => void;
  onCancel: () => void;
}
```

### 4.2 Login Provider Selector

```typescript
// components/login-provider-selector.tsx
interface LoginProviderSelectorProps {
  providers: LoginProviderOption[];
  initialSearchInput?: string;
  onSelect: (provider: LoginProviderOption) => void;
  onCancel: () => void;
  onBack?: () => void;
}
```

### 4.3 OAuth Selector

```typescript
// components/oauth-selector.tsx
interface OAuthSelectorProps {
  providers: LoginProviderOption[];
  initialSearchInput?: string;
  onSelect: (providerId: string) => void;
  onCancel: () => void;
  onBack?: () => void;
}
```

### 4.4 Login Dialog (OAuth)

```typescript
// components/login-dialog.tsx
interface LoginDialogProps {
  providerId: string;
  providerName: string;
  onBack?: () => void;
  onSuccess: () => void;
  onCancel: () => void;
}

// Methods:
showAuth(url: string, instructions?: string): void;
showDeviceCode(deviceCode: DeviceCode): void;
showWaiting(message: string): void;
showInfo(message: string, links: Link[]): void;
showProgress(message: string): void;
```

### 4.4 API Key Login Dialog

```typescript
// components/api-key-login-dialog.tsx
// Extends LoginDialog, adds API key input field
```

### 4.4 Ambient Auth Dialog

```typescript
// components/ambient-auth-dialog.tsx
interface AmbientAuthDialogProps {
  provider: LoginProviderOption;
  onBack?: () => void;
}
```

### 4.5 Radius MCP Server Offer

```typescript
// components/radius-mcp-offer.tsx
interface RadiusMCPOfferProps {
  providerName: string;
  onAccept: () => void;
  onDecline: () => void;
}
```

---

## 5. Mode System (🟠 High — 3 Modes + Components)

> **Vị trí file mới**: `goal-mode.ts`, `vibe-mode.ts`, `loop-mode.ts` (ngang hàng với `ui.ts`)

### 5.1 Goal Mode

```typescript
// goal-mode.ts
interface GoalModeState {
  enabled: boolean;
  paused: boolean;
  goal?: Goal;
  mode: 'active' | 'paused' | 'exiting';
}

// Commands: /goal set|show|pause|resume|drop|budget
// Auto-continuation after each turn
// #scheduleGoalContinuation(), #cancelGoalContinuation()
```

### 5.2 Vibe Mode

```typescript
// vibe-mode.ts
// vibeModeEnabled: boolean
// Activate/deactivate vibe tools
// VibeSessionRegistry for subagent management
```

### 5.3 Loop Mode

```typescript
// loop-mode.ts
interface LoopLimitRuntime {
  limit: LoopLimit;
  iteration: number;
}

// Commands: /loop [limit] [prompt]
// Actions: prompt | compact | reset
// Auto-submit after each turn
```

---

## 6. HUD System (🟠 High — 2 HUDs)

> **Vị trí file mới**: `components/todo-hud.tsx`, `components/subagent-hud.tsx`, `todo-hud.ts`, `subagent-hud.ts`

### 6.1 Todo HUD

```typescript
// components/todo-hud.tsx
interface TodoHUDProps {
  phases: TodoPhase[];
  expanded: boolean;
  onToggleExpand: () => void;
  subagentDescriptions: string[]; // For matching
}

interface TodoPhase {
  name: string;
  tasks: TodoItem[];
}

interface TodoItem {
  id: string;
  content: string;
  status: 'pending' | 'in_progress' | 'completed' | 'abandoned';
  notes?: string[];
}
```

### 6.2 Subagent HUD

```typescript
// components/subagent-hud.tsx
interface SubagentHUDProps {
  sessions: ObservableSession[];
  columns: number;
}

interface ObservableSession {
  id: string;
  kind: 'subagent' | 'eval' | 'main';
  status: 'active' | 'completed' | 'failed';
  detached: boolean;
  description?: string;
  progress?: { description?: string; task?: string };
  label?: string;
}
```

---

## 7. Clipboard & Paste (🟠 High — 3 Features)

> **Vị trí file mới**: `clipboard.ts` (mở rộng), `clipboard.ts` (mở rộng)

### 7.1 Clipboard Paste Handler

```typescript
// clipboard.ts (mở rộng)
async function handleClipboardPaste(editor: Editor, ui: TUI): Promise<void> {
  // 1. Try readClipboardFilePaths() -> insert paths
  // 2. Try readClipboardImage() -> save temp, insert path
  // 3. Try readClipboardText() -> insert text
}

async function handleRightClickPaste(ui: TUI): Promise<void> {
  // Right-click paste for focused component
}
```

### 7.2 Copy Command Enhancement

```typescript
// commands/copy.ts
async function handleCopyCommand(options: {
  flashConfirmation: boolean;
  preferSelection: boolean;
}): Promise<void> {
  // If selection in TuiAltScreen -> copy selection
  // Else -> copy last assistant message
}
```

### 7.3 Paste to Editor (Extension API)

```typescript
// In ExtensionUIContext
pasteToEditor: (text: string) => void;
setEditorText: (text: string) => void;
getEditorText: () => string;
```

---

## 8. Session Tree & Navigation (🟡 Medium — 4 Components)

> **Vị trí**: `components/tree-selector.tsx` (đã có, mở rộng), `commands/clone.ts`, `components/trust-selector.tsx` (đã có), `session-navigator.ts`

### 8.1 Tree Selector (mở rộng `components/tree-selector.ts`)

```typescript
// components/tree-selector.tsx (mở rộng)
interface TreeSelectorProps {
  tree: SessionTreeNode[];
  realLeafId: string;
  terminalRows: number;
  onSelect: (entryId: string) => void;
  onCancel: () => void;
  onLabelChange: (entryId: string, label: string) => void;
  initialSelectedId?: string;
  initialFilterMode: TreeFilterMode;
  onCopy: (text: string) => Promise<void>;
}
```

### 8.2 Clone Command

```typescript
// commands/clone.ts
async function handleCloneCommand(): Promise<void> {
  // Fork from latest leaf
  // Switch to new session
}
```

### 8.3 Trust Selector (mở rộng `components/trust-selector.tsx`)

```typescript
// components/trust-selector.tsx (mở rộng)
interface TrustSelectorProps {
  cwd: string;
  trustOptions: TrustOption[];
  savedDecision: TrustDecision | null;
  projectTrusted: boolean;
  onSelect: (result: TrustResult) => void;
  onCancel: () => void;
}

interface TrustOption {
  label: string;
  trusted: boolean;
  updates: boolean;
  savedPath: string;
}
```

### 8.3 Fork Session (Enhanced)

```typescript
// commands/fork.ts
// Enhanced: switch to forked session, handle cwd mismatch
```

---

## 9. Settings Selector (🟡 Medium — 50+ Settings)

> **Vị trí**: `components/settings-selector.tsx` (mở rộng từ 396 lines)

### 9.1 Settings Selector Component

```typescript
// components/settings-selector.tsx (mở rộng từ 396 lines)
interface SettingsSelectorProps {
  // Model
  autoCompact: boolean;
  defaultModel: string;
  currentModel: Model;
  availableDefaultModels: Model[];
  // Images
  showImages: boolean;
  imageWidthCells: number;
  autoResizeImages: boolean;
  blockImages: boolean;
  // Skills
  enableSkillCommands: boolean;
  // Steering/FollowUp
  steeringMode: SteeringMode;
  followUpMode: FollowUpMode;
  // Transport
  transport: TransportMode;
  // Session Share
  sessionShareDestination: SessionShareDestination;
  // HTTP
  httpIdleTimeoutMs: number;
  // Cache Warming
  cacheWarmingMode: CacheWarmingMode;
  // Thinking
  thinkingLevel: ThinkingLevel;
  availableThinkingLevels: ThinkingLevel[];
  modelThinkingLevels: ModelThinkingLevel[];
  // Theme
  currentTheme: string;
  terminalTheme: TerminalTheme;
  availableThemes: ThemeWithPath[];
  hideThinkingBlock: boolean;
  mermaidRenderingMode: MermaidRenderingMode;
  // Changelog
  collapseChangelog: boolean;
  // Double Escape
  doubleEscapeAction: DoubleEscapeAction;
  // Tree Filter
  treeFilterMode: TreeFilterMode;
  // Hardware Cursor
  showHardwareCursor: boolean;
  // Project Trust
  defaultProjectTrust: DefaultProjectTrust;
  // Editor
  editorPaddingX: number;
  outputPad: number;
  autocompleteMaxVisible: number;
  // Quiet Startup
  quietStartup: boolean | 'header';
  // Clear on Shrink
  clearOnShrink: boolean;
  // Terminal Progress
  showTerminalProgress: boolean;
  // TUI Mode
  tuiMode: TuiMode;
  fullscreenExitOutput: FullscreenExitOutput;
  fullscreenScrollbar: ScrollbarMode;
  fullscreenCopyOnSelect: boolean;
  fullscreenWheelScrollLines: number;
  // Warnings/Notices
  warnings: WarningConfig;
  notices: NoticeConfig;
}
```

---

## 10. Queue Management (🟡 Medium — 3 Queues)

> **Vị trí file mới**: `queue-manager.ts` (ngang hàng `ui.ts`)

### 10.1 Queue Types

```typescript
// queue-manager.ts
interface QueuedMessage {
  text: string;
  mode: 'steer' | 'followUp';
  images?: ImageContent[];
  imageLinks?: (string | undefined)[];
  customType?: string;
  display?: boolean;
}

interface QueueState {
  steering: string[];
  followUp: string[];
}
```

### 10.2 Queue Operations

```typescript
class QueueManager {
  getAllQueuedMessages(): QueueState;
  clearAllQueues(): QueueState;
  queueCompactionMessage(text: string, mode: 'steer' | 'followUp'): void;
  restoreQueuedMessagesToEditor(options?: { abort?: boolean; currentText?: string }): number;
  flushCompactionQueue(options: { willRetry: boolean }): Promise<void>;
}
```

---

## 11. Signal Handling (🟡 Medium — 3 Handlers)

> **Vị trí file mới**: `enhanced-signal-handlers.ts` (ngang hàng `ui.ts`)

### 11.1 Enhanced Signal Handlers

```typescript
// enhanced-signal-handlers.ts
function setupEnhancedSignalHandlers(runtime: Runtime, ui: TUI): void {
  // SIGTERM, SIGHUP, SIGBREAK -> shutdown({ fromSignal: true })
  // stdin/stdout/stderr error handlers -> handleTerminalLost
  // uncaughtException -> uncaughtCrash
}
```

### 11.2 Ctrl+Z (Suspend) Enhancement

```typescript
function handleCtrlZEnhanced(ui: TUI, runtime: Runtime): void {
  // Keep event loop alive
  // Ignore SIGINT while suspended
  // Restore on SIGCONT with programResume.reportAgain()
}
```

### 11.3 Terminal Lost Handler

```typescript
function handleTerminalLost(ui: TUI, runtime: Runtime, error: Error): void {
  // Record crash, kill children, dispose runtime, exit 129
}
```

---

## 12. OSC Terminal Integration (🟢 Low — 2 Features)

> **Vị trí file**: `program-status.ts` (đã có), `program-resume.ts` (mới)

### 12.1 OSC 7501 Program Status

```typescript
// program-status.ts (đã có, mở rộng)
class ProgramStatusReporter {
  report(): void;
  reportAgain(): void;
  working(message?: string): void;
  done(): void;
  error(message: string): void;
  setBlocked(source: string, blocked: BlockedInfo | undefined): void;
}
```

### 12.2 OSC 7577 Program Resume

```typescript
// program-resume.ts (mới)
class ProgramResumeReporter {
  report(): void;
  reportAgain(): void;
  reportIfNone(): void;
  clear(): void;
}
```

---

## 13. Model Management UI (🟡 Medium — 4 Components)

> **Vị trí**: `components/model-selector.tsx` (đã có), `components/scoped-models-selector.tsx` (đã có), `components/thinking-selector.tsx` (đã có), `model-warnings.ts` (mới)

### 13.1 Model Selector

```typescript
// components/model-selector.tsx (đã có, mở rộng)
interface ModelSelectorProps {
  currentModel: Model | undefined;
  modelRuntime: ModelRuntime;
  scopedModels: ScopedModel[];
  onSelect: (model: Model, persist: boolean) => void;
  onCancel: () => void;
  initialSearchInput?: string;
  onPersist: (model: Model) => void;
  defaultModel?: Model;
}
```

### 13.2 Scoped Models Selector

```typescript
// components/scoped-models-selector.tsx (đã có, mở rộng)
interface ScopedModelsSelectorProps {
  allModels: Model[];
  enabledModelIds: string[] | null;
  refreshStatus: string;
  onChange: (enabledIds: string[] | null) => void;
  onPersist: (enabledIds: string[] | null) => void;
  onCancel: () => void;
}
```

### 13.2 Thinking Selector

```typescript
// components/thinking-selector.tsx (đã có, mở rộng)
interface ThinkingSelectorProps {
  currentLevel: ThinkingLevel;
  availableLevels: ThinkingLevel[];
  onSelect: (level: ThinkingLevel, persist: boolean) => void;
  onCancel: () => void;
  defaultLevel?: ThinkingLevel;
}
```

### 13.3 Provider Count & Anthropic Warning

```typescript
// model-warnings.ts (mới)
async function maybeWarnAboutAnthropicSubscriptionAuth(model?: Model): Promise<void>;
async function updateAvailableProviderCount(modelRuntime: ModelRuntime): Promise<void>;
```

---

## 14. Commands (🟢 Low — 6 New Commands)

> **Vị trí**: `commands/` (thư mục mới) hoặc ngang hàng `ui-commands.ts`

| Command                   | Description                 | Runtime Method                  |
| ------------------------- | --------------------------- | ------------------------------- |
| `/compact [instructions]` | Trigger compaction          | `runtime.compactNow()`          |
| `/export [path]`          | Export session (JSONL/HTML) | `runtime.exportSession()`       |
| `/import <path>`          | Import session from JSONL   | `runtime.importSession()`       |
| `/arminsayshi`            | Easter egg 3D animation     | `playArmin3d()`                 |
| `/dementedelves`          | Easter egg announcement     | `EarendilAnnouncementComponent` |
| `/tree`                   | Session tree navigation     | `runtime.showTreeSelector()`    |

---

## Cấu trúc file tổng kết (Flat)

```
src/interactive-mode/
├── ui.ts                          # 986 - Orchestrator
├── ui_before_refactor.ts          # 2802 - Backup
├── ui-panels.ts                   # 719 - Overlay stack
├── ui-lifecycle.ts                # 423 - Bash, boot, exit
├── ui-streaming.ts                # 429 - Streaming loop
├── ui-commands.ts                 # 557 - Slash commands
├── auth-flow.ts                   # 208 - Login/logout
├── ui-keybindings.ts              # 120 - Keybindings
├── ui-connect.ts                  # 219 - connect/switchModel
├── ui-callbacks.ts                # 153 - DSH callbacks
├── ui-helpers.ts                  # 130 - Helpers
├── ui-types.ts                    # 316 - Types
├── ui-context.ts                  # 95 - Context factory
├── runtime-events.ts              # 162 - Event types
├── tui-renderer.ts                # 119 - TUI creation
├── tui-console.ts                 # 58 - Console capture
├── theme.ts                       # 504 - Theme system
├── keybindings.ts                 # 339 - Keybindings
├── keybinding-hints.ts            # 58 - Key hints
├── settings-store.ts              # 79 - UiSettings
├── model-cycle.ts                 # 21 - Model cycling
├── interrupt.ts                   # 16 - Ctrl+C
├── bash-mode.ts                   # 41 - Bash parsing
├── bash-execution.ts              # 210 - Bash component
├── clipboard.ts                   # 41 - Clipboard
├── changelog.ts                   # 125 - Changelog
├── command-runner.ts              # 66 - CLI runner
├── detail.ts                      # 210 - Tool detail
├── external-editor.ts             # 131 - External editor
├── extensions.ts                  # 97 - Extension widgets
├── highlight.ts                   # 215 - Syntax highlight
├── model-picker.ts                # 156 - Model picker
├── model-selector.ts              # 495 - Model selector
├── model-search.ts                # 48 - Model search
├── model-catalog-refresh.ts       # 76 - Catalog refresh
├── model-catalog-runtime.ts       # 36 - Catalog runtime
├── picker.ts                      # 155 - SearchPicker
├── autocomplete.ts                # 28 - Autocomplete
├── session-select.ts              # 164 - Session picker
├── resume-directory.ts            # 35 - Resume dir
├── session-share.ts               # 21 - Share link
├── session-selector.ts            # - Session picker
├── session-selector-search.ts     # 345 - Session search
├── cli-auth.ts                    # 265 - Terminal auth
├── command-runner.ts              # 66 - CLI runner
├── bug-report.ts                  # 54 - Bug report
├── show-changelog.ts              # 14 - Changelog
├── changelog.ts                   # 125 - Changelog
├── bug-report.ts                  # 54 - Bug report
├── command-runner.ts              # 66 - CLI runner
├── session-share.ts               # 21 - Share link
├── cli-auth.ts                    # 265 - Terminal auth
├── model-cycle.ts                 # 21 - Model cycling
├── clipboard.ts                   # 41 - Clipboard
├── changelog.ts                   # 125 - Changelog
├── command-runner.ts              # 66 - CLI runner
├── detail.ts                      # 210 - Tool detail
├── external-editor.ts             # 131 - External editor
├── extensions.ts                  # 97 - Extensions
├── highlight.ts                   # 215 - Highlight
├── model-picker.ts                # 156 - Model picker
├── model-selector.ts              # 495 - Model selector
├── model-search.ts                # 48 - Model search
├── model-catalog-refresh.ts       # 76 - Catalog refresh
├── model-catalog-runtime.ts       # 36 - Catalog runtime
├── picker.ts                      # 155 - SearchPicker
├── autocomplete.ts                # 28 - Autocomplete
├── session-select.ts              # 164 - Session picker
├── resume-directory.ts            # 35 - Resume dir
├── session-share.ts               # 21 - Share link
├── session-selector.ts            # - Session picker
├── session-selector-search.ts     # 345 - Session search
├── cli-auth.ts                    # 265 - Terminal auth
├── ui-panels.ts                   # 719 - Panels
├── ui-lifecycle.ts                # 423 - Lifecycle
├── ui-streaming.ts                # 429 - Streaming
├── ui-commands.ts                 # 557 - Commands
├── auth-flow.ts                   # 208 - Auth
├── ui-keybindings.ts              # 120 - Keybindings
├── ui-commands.ts                 # 557 - Commands
├── commands.ts                    # 40 - Commands list
├── ui-callbacks.ts                # 153 - Callbacks
├── ui-connect.ts                  # 219 - Connect
├── auth-flow.ts                   # 208 - Auth flow
├── ui-keybindings.ts              # 120 - Keybindings
├── ui-panels.ts                   # 719 - Panels
├── ui-lifecycle.ts                # 423 - Lifecycle
├── ui-streaming.ts                # 429 - Streaming
├── ui-commands.ts                 # 557 - Commands
├── commands.ts                    # 40 - Commands
├── ui-types.ts                    # 316 - Types
├── ui-context.ts                  # 95 - Context
├── ui-helpers.ts                  # 130 - Helpers
├── ui_before_refactor.ts          # 2802 - Backup
├── ui.ts                          # 986 - Main

# NEW FILES TO ADD:
├── crash-handler.ts               # NEW - Uncaught exception
├── terminal-lost.ts               # NEW - Terminal lost
├── signal-handlers.ts             # NEW - Signal handlers
├── program-resume.ts              # NEW - OSC 7577
├── program-status.ts              # EXISTING - OSC 7501
├── goal-mode.ts                   # NEW - Goal mode
├── vibe-mode.ts                   # NEW - Vibe mode
├── loop-mode.ts                   # NEW - Loop mode
├── queue-manager.ts               # NEW - Queue management
├── enhanced-signal-handlers.ts    # NEW - Signal handlers
├── startup-checks.ts              # NEW - Startup checks
├── model-warnings.ts              # NEW - Model warnings
├── crash-handler.ts               # NEW - Crash handler
├── terminal-lost.ts               # NEW - Terminal lost
├── signal-handlers.ts             # NEW - Signal handlers
├── program-resume.ts              # NEW - Program resume
├── model-warnings.ts              # NEW - Model warnings
├── queue-manager.ts               # NEW - Queue manager
├── enhanced-signal-handlers.ts    # NEW - Enhanced signals
├── startup-checks.ts              # NEW - Startup checks
├── model-warnings.ts              # NEW - Model warnings

# NEW COMPONENTS (in components/):
├── extension-dialog-stack.ts      # NEW - Extension dialog stack
├── extension-selector.tsx         # NEW - Extension selector
├── extension-confirm.tsx          # NEW - Extension confirm
├── extension-input.tsx            # NEW - Extension input
├── extension-editor.tsx           # NEW - Extension editor
├── extension-custom.tsx           # NEW - Extension custom
├── extension-dialog-stack.tsx     # NEW - Extension dialog stack
├── extension-ui-context.ts        # NEW - Extension UI context
├── extension-terminal-input.ts    # NEW - Extension terminal input
├── extension-widgets.tsx          # NEW - Extension widgets
├── login-auth-type-selector.tsx   # NEW - Login auth type
├── login-provider-selector.tsx    # NEW - Login provider selector
├── api-key-login-dialog.tsx       # NEW - API key login
├── ambient-auth-dialog.tsx        # NEW - Ambient auth
├── radius-mcp-offer.tsx           # NEW - Radius MCP
├── builtin-header.tsx             # NEW - Builtin header
├── welcome.tsx                    # NEW - Welcome
├── startup-notices.tsx            # NEW - Startup notices
├── loaded-resources.tsx           # NEW - Loaded resources
├── todo-hud.tsx                   # NEW - Todo HUD
├── subagent-hud.tsx               # NEW - Subagent HUD
├── todo-hud.ts                    # NEW - Todo HUD logic
├── subagent-hud.ts                # NEW - Subagent HUD logic
├── extension-dialog-stack.ts      # NEW - Extension dialog stack
├── extension-selector.tsx         # NEW - Extension selector
├── extension-confirm.tsx          # NEW - Extension confirm
├── extension-input.tsx            # NEW - Extension input
├── extension-editor.tsx           # NEW - Extension editor
├── extension-custom.tsx           # NEW - Extension custom
├── extension-dialog-stack.ts      # NEW - Extension dialog stack
├── extension-ui-context.ts        # NEW - Extension UI context
├── extension-terminal-input.ts    # NEW - Extension terminal input
├── extension-widgets.tsx          # NEW - Extension widgets
├── login-auth-type-selector.tsx   # NEW - Login auth type
├── login-provider-selector.tsx    # NEW - Login provider selector
├── api-key-login-dialog.tsx       # NEW - API key login
├── ambient-auth-dialog.tsx        # NEW - Ambient auth
├── radius-mcp-offer.tsx           # NEW - Radius MCP
├── builtin-header.tsx             # NEW - Builtin header
├── welcome.tsx                    # NEW - Welcome
├── startup-notices.tsx            # NEW - Startup notices
├── loaded-resources.tsx           # NEW - Loaded resources
├── todo-hud.tsx                   # NEW - Todo HUD
├── subagent-hud.tsx               # NEW - Subagent HUD
├── todo-hud.ts                    # NEW - Todo HUD logic
├── subagent-hud.ts                # NEW - Subagent HUD logic
├── crash-handler.ts               # NEW - Crash handler
├── terminal-lost.ts               # NEW - Terminal lost
├── signal-handlers.ts             # NEW - Signal handlers
├── program-resume.ts              # NEW - Program resume
├── startup-checks.ts              # NEW - Startup checks
├── model-warnings.ts              # NEW - Model warnings
├── queue-manager.ts               # NEW - Queue manager
├── enhanced-signal-handlers.ts    # NEW - Enhanced signals
├── startup-checks.ts              # NEW - Startup checks
├── model-warnings.ts              # NEW - Model warnings

components/ (EXISTING - 35 files):
├── assistant-message.ts
├── branch-summary-message.ts
├── compaction-summary-message.ts
├── custom-editor.ts
├── custom-entry.ts
├── custom-message.ts
├── dynamic-border.ts
├── earendil-announcement.ts
├── extension-editor.ts
├── extension-input.ts
├── extension-selector.ts
├── footer.ts
├── header.ts
├── login-dialog.ts
├── markdown-transform.ts
├── mermaid.ts
├── oauth-selector.ts
├── pi-logo.ts
├── provider-brand.ts
├── radius-login-selector.ts
├── scoped-models-selector.ts
├── session-selector.ts
├── settings-selector.ts
├── settings-submenu.ts
├── show-images-selector.ts
├── skill-invocation-message.ts
├── status-container.ts
├── status-indicator.ts
├── themed-text.ts
├── tool-execution.ts
├── tree-selector.ts
├── trust-selector.ts
├── user-message.ts
├── user-message-selector.ts
├── visual-truncate.ts
├── trim-blanks.ts
├── skill-invocation-message.ts
├── session-selector-search.ts
```

---

## 17. Integration Points with Runtime

Each TUI component must use the new runtime getters:

```typescript
// In ui.ts or component hooks
const {
  approval, // dsh-user-approval
  compaction, // dsh-compaction
  userQuestions, // dsh-user-questions
  mcpManager, // dsh-mcp-manager
  sessionReference, // dsh-session-reference
  goals, // dsh-goal
  actionCards, // dsh-action-cards
  sessionTelemetry, // dsh-session-telemetry
  pluginManager, // dsh-plugin-manager
  tokenMeter, // dsh-token-meter
  fs, // dsh-fs
  lsp, // dsh-lsp
  schedule, // dsh-schedule
  sessionLogDeepSeek, // dsh-session-log-deepseek
  computerUse, // dsh-computer-use
  configEditor, // dsh-config-editor
  pluginMarket, // dsh-plugin-market
  ptcRuntime, // dsh-ptc-runtime
} = runtime;
```

---

## 18. Testing Checklist

- [ ] Extension dialog stack push/pop/close
- [ ] Crash recovery on uncaughtException
- [ ] Terminal lost handling (EIO, EPIPE, ENOTTY)
- [ ] SIGTERM/SIGHUP/SIGBREAK graceful shutdown
- [ ] OSC 7577 resume command on exit
- [ ] OSC 7501 status reporting
- [ ] Startup notices display correctly
- [ ] OAuth/API key/ambient auth flows
- [ ] Goal mode create/pause/resume/complete/block
- [ ] Vibe mode activate/deactivate
- [ ] Loop mode with limits
- [ ] Todo HUD render/match subagents
- [ ] Subagent HUD render
- [ ] Clipboard paste (files, images, text)
- [ ] Right-click paste
- [ ] Session tree navigation with summarize
- [ ] Clone/fork into different cwd
- [ ] Trust selector with ProjectTrustStore
- [ ] 50+ settings persist correctly
- [ ] Queue steering/followUp/compaction
- [ ] Ctrl+Z suspend/resume
- [ ] Model selector with refresh
- [ ] Scoped models selector
- [ ] Thinking selector
- [ ] Anthropic subscription warning
- [ ] Commands: compact, export, import, tree, trust, clone

---

_End of TUI-NEED.md_  
_This document specifies the complete TUI layer to match pi-coding-agent interactive-mode.js, assuming full runtime per RUNTIME-NEED.md. All file paths reflect the actual flat structure of `src/interactive-mode/`._
