# TODO.md — Comprehensive Task List for lazydsh

**Generated**: 2026-12-07  
**Source**: Consolidated from `RUNTIME-NEED.md` + `TUI-NEED.md`  
**Scope**: All runtime services + TUI components needed to match pi-coding-agent parity

---

## Phase 0: Setup & Infrastructure

- [ ] Create `TODO.md` tracking file (this file)
- [ ] Verify all 3 md docs are in sync: `AGENTS.md`, `ARCH.md`, `CAUTRUC.md`

---

## Phase 1: Runtime Core Services (Critical) 🔴

### 1.1 `dsh-user-approval` → `ctx.approval`

- [ ] Add `approval` to `RUNTIME_SERVICE_NAMES` in `deferred.ts`
- [ ] Add getter `get approval(): ApprovalService` in `Runtime` class
- [ ] Implement `requestApproval(req: ApprovalRequest): Promise<ApprovalOutcome>`
- [ ] Implement `setApprovalPolicy(policy: ApprovalPolicy): void`
- [ ] Add types: `ApprovalService`, `ApprovalRequest`, `ApprovalOutcome`, `ApprovalPolicy`
- [ ] Update `ui-callbacks.ts` to use direct API instead of callback-only

### 1.2 `dsh-compaction` → `ctx.compaction`

- [ ] Add `compaction` to `RUNTIME_SERVICE_NAMES` in `deferred.ts`
- [ ] Add getter `get compaction(): CompactionEngine` in `Runtime` class
- [ ] Implement `compactIfNeeded(trigger, signal): Promise<CompactionResult | null>`
- [ ] Implement `compactNow(signal, sourceCommandId?): Promise<CompactionResult | null>`
- [ ] Add types: `CompactionEngine`, `CompactionAgentContext`, `ManualCompactAgentContext`, `CompactionResult`, `CompactionTrigger`, `ManualCompactionError`
- [ ] Add `/compact` command in `ui-commands.ts`

### 1.3 `dsh-user-questions` → `ctx.userQuestions`

- [ ] Add `userQuestions` to `RUNTIME_SERVICE_NAMES` in `deferred.ts`
- [ ] Add getter `get userQuestions(): UserQuestionService` in `Runtime` class
- [ ] Implement `ask(request): Promise<AskUserQuestionAnswer>`
- [ ] Implement `answer(agent, callId, answer): boolean`
- [ ] Implement `attachWait(agent, callId, signal): AsyncIterable<{ remainingMs }>`
- [ ] Implement `askTimed(request, callId, timeoutMs): Promise<TimedUserQuestionResult>`
- [ ] Add types: `UserQuestionService`, `AskUserQuestionRequest`, `AskUserQuestionAnswer`, `TimedUserQuestionResult`, `UserQuestionError`
- [ ] Update `ui-callbacks.ts` to use direct API

---

## Phase 2: Runtime High Priority Services 🟠

### 2.1 `dsh-mcp-manager` → `ctx.mcpManager`

- [ ] Add `mcpManager` to `RUNTIME_SERVICE_NAMES`
- [ ] Add getter `get mcpManager(): McpServerManager`
- [ ] Implement: `list()`, `register()`, `watch()`, `restart()`, `probe()`, `probeFromClient()`
- [ ] Add types: `McpManagedServerEntry`, `McpManagedServerView`, `McpServerRegistration`, `McpProbeOptions`, `McpProbeResult`, `ReconnectConfig`

### 2.2 `dsh-session-reference` → `ctx.sessionReferenceResolver`

- [ ] Add `sessionReference` to `RUNTIME_SERVICE_NAMES`
- [ ] Add getter `get sessionReference(): SessionReferenceResolver`
- [ ] Implement: `listCandidates()`, `prepare()`, `remoteExportCandidates()`
- [ ] Add types: `SessionReferenceCandidate`, `SessionReferenceInput`, `PreparedReferencedMessage`, `SessionReferenceMentionCandidate`

### 2.3 `dsh-goal` → `ctx.goals`

- [ ] Add `goals` to `RUNTIME_SERVICE_NAMES`
- [ ] Add getter `get goals(): GoalService`
- [ ] Implement: `get()`, `disarm()`, `create()`, `edit()`, `pause()`, `resume()`, `complete()`, `block()`, `clear()`
- [ ] Add types: `GoalView`, `CreateGoalRequest`, `EditGoalRequest`, `GoalRef`, `GoalBlockReason`, `GoalProjection`, `GoalProjectionState`
- [ ] Add `/goal` command with subcommands

### 2.4 `dsh-action-cards` → `ctx.actionCards`

- [ ] Add `actionCards` to `RUNTIME_SERVICE_NAMES`
- [ ] Add getter `get actionCards(): ActionCards`
- [ ] Implement: `register()`, `record()`, `view()`, `act()`
- [ ] Add types: `ActionCardKind`, `ActionCardDecision`, `ActionCardView`, `ActionCardResult`, `ActionCardProposal`, `ActionCardVerb`

### 2.5 `dsh-session-telemetry` → `ctx.sessionTelemetry`

- [ ] Add `sessionTelemetry` to `RUNTIME_SERVICE_NAMES`
- [ ] Add getter `get sessionTelemetry(): SessionTelemetryBackend`
- [ ] Implement: `emit()`, `flush()`, `shutdown()`
- [ ] Add types: `SessionTelemetryBackend`, `SessionTelemetryRecord`, `SessionTelemetrySeverity`, `SessionTelemetrySharingStatus`

### 2.6 `dsh-plugin-manager` → `ctx.pluginManager`

- [ ] Add `pluginManager` to `RUNTIME_SERVICE_NAMES`
- [ ] Add getter `get pluginManager(): PluginManager`
- [ ] Implement: `readBundleDetail()`, `listVersionExemptions()`, `setVersionExemption()`, `listPlugins()`, `listBundles()`, `inspect()`, `listVersions()`, `updateBundle()`, `installBundle()`, `waitForInstall()`, `cancelInstall()`, `removeBundle()`, `setPluginEnabled()`, `setBundleEnabled()`

### 2.7 `dsh-token-meter` → `ctx.tokenMeter`

- [ ] Add `tokenMeter` to `RUNTIME_SERVICE_NAMES`
- [ ] Add getter `get tokenMeter(): TokenMeter`
- [ ] Implement: `contextPressure()`, `measure()`, `estimateMessage()`
- [ ] Add types: `ContextPressureProjection`, `TokenMeasurement`, `TokenMeterConfig`

### 2.8 `dsh-fs` → `ctx.fs`

- [ ] Add `fs` to `RUNTIME_SERVICE_NAMES`
- [ ] Add getter `get fs(): FileSystem`
- [ ] Implement all 18 methods: `watch()`, `resolve()`, `processPath()`, `processPathFromHostPath()`, `fileUrl()`, `contains()`, `stat()`, `lstat()`, `readText()`, `streamText()`, `readBytes()`, `readByteRange()`, `listDir()`, `writeText()`, `editText()`, `patchText()`, `deleteFile()`, `moveFile()`
- [ ] Add event handlers: `fs/write-intent`, `fs/edit-intent`, `fs/delete-intent`, `fs/observed`

---

## Phase 3: Runtime Medium Priority Services 🟡

### 3.1 `dsh-lsp` → `ctx.lsp`

- [ ] Add `lsp` to `RUNTIME_SERVICE_NAMES`
- [ ] Add getter `get lsp(): Lsp`
- [ ] Implement: `registerProvider()`, `query()`

### 3.2 `dsh-schedule` → `ctx.schedule`

- [ ] Add `schedule` to `RUNTIME_SERVICE_NAMES`
- [ ] Add getter `get schedule(): ScheduleService`
- [ ] Implement all 14 methods: `deliveryLimits()`, `remoteCreate()`, `create()`, `list()`, `remoteList()`, `catalog()`, `view()`, `history()`, `remoteHistory()`, `run()`, `deleteInactive()`, `remoteEdit()`, `edit()`

### 3.3 `dsh-session-log-deepseek` → `ctx.sessionLogDeepSeek`

- [ ] Add `sessionLogDeepSeek` to `RUNTIME_SERVICE_NAMES`
- [ ] Add getter `get sessionLogDeepSeek(): SessionLogDeepSeekService`
- [ ] Implement: `registerExclusion()`

### 3.4 `dsh-computer-use` → `ctx.computerUse`

- [ ] Add `computerUse` to `RUNTIME_SERVICE_NAMES`
- [ ] Add getter `get computerUse(): ComputerUseRegistry`
- [ ] Implement: `get providerName()`, `register()`

### 3.5 `dsh-config-editor` → `ctx.configEditor`

- [ ] Add `configEditor` to `RUNTIME_SERVICE_NAMES`
- [ ] Add getter `get configEditor(): ConfigEditor`
- [ ] Implement: `get documentPath()`, `entries()`, `configuration()`, `edit()`

### 3.6 `dsh-plugin-market` → `ctx.pluginMarket`

- [ ] Add `pluginMarket` to `RUNTIME_SERVICE_NAMES`
- [ ] Add getter `get pluginMarket(): PluginMarket`
- [ ] Implement: `listIndexes()`, `setIndexes()`, `search()`, `entry()`, `readEntryDetail()`

### 3.7 `dsh-ptc-runtime` → `ctx.ptcRuntime`

- [ ] Add `ptcRuntime` to `RUNTIME_SERVICE_NAMES`
- [ ] Add getter `get ptcRuntime(): PtcRuntime`
- [ ] Implement: `resolve()`, `run()`, `release()`, getters for metadata

---

## Phase 4: Runtime Low/Optional Services 🟢

### 4.1 `dsh-mcp-resources` → `ctx.mcpResources`

- [ ] Add if MCP resource tools needed

### 4.2 `dsh-plugin-recommendations` → `ctx.pluginRecommendations`

- [ ] Add if recommendation cards needed

### 4.3 `dsh-deepseek-account` → `ctx.deepseekAccount`

- [ ] Add if account management UI needed

### 4.4 `dsh-office-kit` → `ctx.officeKit`

- [ ] Add if office file handling needed

---

## Phase 5: TUI Components — Extension System 🔴

### 5.1 Extension Dialog Stack

- [ ] Create `components/extension-dialog-stack.tsx`
- [ ] Implement `ExtensionDialogStack` class with push/pop/clear/getTop

### 5.2 Extension Selectors

- [ ] Create `components/extension-selector.tsx`
- [ ] Create `components/extension-confirm.tsx`
- [ ] Create `components/extension-input.tsx`
- [ ] Create `components/extension-editor.tsx`
- [ ] Create `components/extension-custom.tsx`

### 5.3 Extension Widgets

- [ ] Create `extension-widgets.tsx`
- [ ] Implement `ExtensionWidget` interface
- [ ] Implement `ExtensionWidgetRegistry` class
- [ ] Create `components/extension-widgets.tsx`
- [ ] Create `extension-terminal-input.ts`

### 5.4 Extension UI Context

- [ ] Create `extension-ui-context.ts`
- [ ] Implement full `ExtensionUIContext` interface with all 30+ methods

### 5.5 Extension Terminal Input

- [ ] Create `extension-terminal-input.ts`
- [ ] Implement: `addExtensionTerminalInputListener()`, `rebindExtensionTerminalInputListeners()`, `clearExtensionTerminalInputListeners()`

---

## Phase 6: TUI Components — Crash Recovery 🔴

### 6.1 Crash Handler

- [ ] Create `crash-handler.ts`
- [ ] Implement `setupUncaughtCrashHandler(ui, runtime)`

### 6.2 Terminal Lost Handler

- [ ] Create `terminal-lost.ts`
- [ ] Implement `setupTerminalLostHandler(ui, runtime)` and `handleTerminalLost()`

### 6.3 Signal Handlers

- [ ] Create `signal-handlers.ts`
- [ ] Implement `registerSignalHandlers(runtime, ui)` for SIGTERM/SIGHUP/SIGBREAK/uncaughtException
- [ ] Implement `handleCtrlZEnhanced(ui, runtime)` for SIGTSTP

### 6.4 OSC 7577 Program Resume

- [ ] Create `program-resume.ts`
- [ ] Implement `ProgramResumeReporter` class with `report()`, `reportAgain()`, `reportIfNone()`, `clear()`

### 6.5 OSC 7501 Program Status

- [ ] Extend `program-status.ts` (exists)
- [ ] Add `ProgramStatusReporter` with `idle()`, `working()`, `blocked()`, `done()`, `error()`, `clear()`

---

## Phase 7: TUI Components — Startup UI 🟠

### 7.1 Startup Notices

- [ ] Create `components/startup-notices.tsx`

### 7.2 Built-in Header

- [ ] Create `components/builtin-header.tsx`

### 7.3 Welcome Component

- [ ] Create `components/welcome.tsx`

### 7.4 Changelog Display

- [ ] Create `components/changelog.tsx` (extend existing `changelog.ts`)

### 7.5 Loaded Resources Display

- [ ] Create `components/loaded-resources.tsx`

### 7.6 Startup Checks

- [ ] Create `startup-checks.ts`
- [ ] Implement: `checkForNewVersion()`, `checkForPackageUpdates()`, `checkTmuxKeyboardSetup()`, `ensureToolsAvailable()`

---

## Phase 8: TUI Components — Auth Dialogs 🟠

### 8.1 Login Auth Type Selector

- [ ] Create `components/login-auth-type-selector.tsx`

### 8.2 Login Provider Selector

- [ ] Create `components/login-provider-selector.tsx`

### 8.2 OAuth Selector

- [ ] Extend `components/oauth-selector.tsx` (exists, extend)

### 8.3 Login Dialog (OAuth)

- [ ] Extend `components/login-dialog.tsx` (exists, extend)

### 8.4 API Key Login Dialog

- [ ] Create `components/api-key-login-dialog.tsx`

### 8.4 Ambient Auth Dialog

- [ ] Create `components/ambient-auth-dialog.tsx`

### 8.5 Radius MCP Server Offer

- [ ] Create `components/radius-mcp-offer.tsx`

---

## Phase 9: TUI Components — Mode System 🟠

### 9.1 Goal Mode

- [ ] Create `goal-mode.ts`
- [ ] Implement: `enabled`, `paused`, `create()`, `pause()`, `resume()`, `complete()`, `block()`, `clear()`
- [ ] Add `/goal` command with subcommands

### 9.2 Vibe Mode

- [ ] Create `vibe-mode.ts`
- [ ] Implement: `enabled`, vibe tools activation

### 9.3 Loop Mode

- [ ] Create `loop-mode.ts`
- [ ] Implement: `enabled`, `limit`, `prompt`, auto-submit logic

---

## Phase 10: TUI Components — HUD System 🟠

### 10.1 Todo HUD

- [ ] Create `components/todo-hud.tsx`
- [ ] Create `todo-hud.ts`
- [ ] Implement: `TodoPhase`, `TodoItem`, `renderTodoList()`, `matchSubagentDescriptions()`

### 10.2 Subagent HUD

- [ ] Create `components/subagent-hud.tsx`
- [ ] Create `subagent-hud.ts`
- [ ] Implement: `ObservableSession`, `renderSubagentHudLines()`, `syncRunningSubagentBadge()`

---

## Phase 11: TUI Components — Clipboard & Paste 🟠

### 11.1 Clipboard Paste

- [ ] Extend `clipboard.ts` (exists)
- [ ] Implement `handleClipboardPaste(editor, ui)` for files, images, text
- [ ] Implement `handleRightClickPaste(ui)`

### 11.2 Copy Command Enhancement

- [ ] Extend `copy` command in `ui-commands.ts`
- [ ] Add selection support via `TuiAltScreen.copyActiveSelectionToClipboard()`

---

## Phase 12: TUI Components — Session Tree & Navigation 🟡

### 12.1 Tree Selector

- [ ] Extend `components/tree-selector.tsx` (exists, extend)
- [ ] Add session tree navigation with folding/filtering

### 12.2 Clone Command

- [ ] Create `commands/clone.ts`
- [ ] Implement: fork from latest leaf, switch to new session

### 12.3 Trust Selector

- [ ] Extend `components/trust-selector.tsx` (exists, extend)
- [ ] Integrate with `ProjectTrustStore` (needs runtime support)

### 12.3 Fork Session Enhancement

- [ ] Extend `fork` command in `ui-commands.ts`
- [ ] Handle cwd mismatch with `switchToForkedSession()`

---

## Phase 13: TUI Components — Settings Selector 🟡

### 13.1 Settings Selector (50+ settings)

- [ ] Extend `components/settings-selector.tsx` (exists, 396 lines → expand)
- [ ] Add all 50+ settings across categories:
  - Model (autoCompact, defaultModel, thinkingLevel, etc.)
  - Images (showImages, imageWidthCells, autoResizeImages, blockImages)
  - Skills (enableSkillCommands)
  - Steering/FollowUp (steeringMode, followUpMode)
  - Transport, Session Share, HTTP, Cache Warming
  - Thinking (thinkingLevel, modelThinkingLevels, hideThinkingBlock)
  - Theme (currentTheme, terminalTheme, availableThemes, mermaidRenderingMode)
  - Changelog, Double Escape, Tree Filter, Hardware Cursor, Project Trust
  - Editor (editorPaddingX, outputPad, autocompleteMaxVisible)
  - Quiet Startup, Clear on Shrink, Terminal Progress, TUI Mode
  - Fullscreen (exitOutput, scrollbar, copyOnSelect, wheelScrollLines)
  - Warnings, Notices

---

## Phase 14: TUI Components — Queue Management 🟡

### 14.1 Queue Manager

- [ ] Create `queue-manager.ts`
- [ ] Implement `QueueManager` class with:
  - `getAllQueuedMessages()`
  - `clearAllQueues()`
  - `queueCompactionMessage()`
  - `restoreQueuedMessagesToEditor()`
  - `flushCompactionQueue()`

---

## Phase 15: TUI Components — Signal Handling 🟡

### 15.1 Enhanced Signal Handlers

- [ ] Create `enhanced-signal-handlers.ts`
- [ ] Implement SIGTERM/SIGHUP/SIGBREAK → shutdown({fromSignal: true})
- [ ] Implement stdin/stdout/stderr error handlers → terminalLost
- [ ] Implement uncaughtException → uncaughtCrash

### 15.2 Ctrl+Z Suspend/Resume

- [ ] Implement `handleCtrlZEnhanced(ui, runtime)`
- [ ] Restore on SIGCONT with `programResume.reportAgain()`

---

## Phase 16: TUI Components — OSC Terminal 🟢

### 16.1 OSC 7501 Program Status

- [ ] Extend `program-status.ts` (exists)
- [ ] Implement `report()`, `reportAgain()`, `working()`, `done()`, `error()`, `setBlocked()`, `clear()`

### 16.2 OSC 7577 Program Resume

- [ ] Create `program-resume.ts` (new)
- [ ] Implement `report()`, `reportAgain()`, `reportIfNone()`, `clear()`

---

## Phase 17: TUI Components — Model Management UI 🟡

### 17.1 Model Selector

- [ ] Extend `components/model-selector.tsx` (exists, 495 lines)
- [ ] Add refresh catalogs, scoped models, default model badge

### 17.2 Scoped Models Selector

- [ ] Extend `components/scoped-models-selector.tsx` (exists)
- [ ] Add enable/disable per provider

### 17.3 Thinking Selector

- [ ] Extend `components/thinking-selector.tsx` (exists)
- [ ] Add default level selection

### 17.3 Provider Count & Anthropic Warning

- [ ] Create `model-warnings.ts`
- [ ] Implement `maybeWarnAboutAnthropicSubscriptionAuth()`
- [ ] Implement `updateAvailableProviderCount()`

---

## Phase 18: TUI Components — Commands 🟢

### 18.1 New Commands

- [ ] Create `commands/compact.ts` — `/compact [instructions]` → `runtime.compactNow()`
- [ ] Create `commands/export.ts` — `/export [path]` → `runtime.exportSession()`
- [ ] Create `commands/import.ts` — `/import <path>` → `runtime.importSession()`
- [ ] Create `commands/tree.ts` — `/tree` → session tree navigation
- [ ] Create `commands/trust.ts` — `/trust` → trust selector
- [ ] Create `commands/clone.ts` — `/clone` → fork from latest leaf

### 18.2 Easter Eggs

- [ ] Create `commands/arminsayshi.ts` — `/arminsayshi` → `playArmin3d()`
- [ ] Create `commands/dementedelves.ts` — `/dementedelves` → `EarendilAnnouncementComponent`

---

## Phase 19: Keybindings & Settings

### 19.1 Keybindings

- [ ] Update `keybindings.ts` with 16 new bindings:
  - `app.extension.select`, `app.goal.set`, `app.goal.pause`, `app.vibe.toggle`, `app.loop.toggle`
  - `app.hud.todo.toggle`, `app.hud.subagent.toggle`, `app.session.tree`, `app.session.clone`
  - `app.session.trust`, `app.clipboard.paste`, `app.compact`, `app.export`, `app.import`

### 19.2 Settings Persistence

- [ ] Extend `settings-store.ts` with 50+ settings
- [ ] Update `settings-selector.tsx` with all new settings

---

## Phase 20: Integration & Testing

### 20.1 Runtime Integration

- [ ] Update `RUNTIME_SERVICE_NAMES` in `deferred.ts` (+23 services)
- [ ] Add all 23 getters to `Runtime` class
- [ ] Add all wrapper methods to `Runtime` class
- [ ] Add all type imports to `runtime.ts`

### 20.2 TUI Integration

- [ ] Wire all new components in `ui.ts`
- [ ] Register new keybindings in `ui-keybindings.ts`
- [ ] Add new slash commands in `ui-commands.ts`
- [ ] Register new panels in `ui-panels.ts`

### 20.3 Testing

- [ ] Add unit tests for each new runtime service
- [ ] Add component tests for new TUI components
- [ ] Add integration tests for runtime ↔ TUI flows
- [ ] Run `npm run check` (format + lint + types)
- [ ] Run `npm test` (217 tests pass)
- [ ] Run `npm run build`

---

## Progress Tracking

| Phase | Category             | Tasks        | Status         |
| ----- | -------------------- | ------------ | -------------- |
| 1     | Runtime Critical     | 3 services   | ⬜ Not started |
| 2     | Runtime High         | 8 services   | ⬜ Not started |
| 3     | Runtime Medium       | 7 services   | ⬜ Not started |
| 4     | Runtime Low          | 5 services   | ⬜ Not started |
| 5     | TUI Extension System | 5 components | ⬜ Not started |
| 6     | TUI Crash Recovery   | 5 components | ⬜ Not started |
| 7     | TUI Startup UI       | 6 components | ⬜ Not started |
| 8     | TUI Auth Dialogs     | 7 dialogs    | ⬜ Not started |
| 9     | TUI Mode System      | 3 modes      | ⬜ Not started |
| 10    | TUI HUD System       | 2 HUDs       | ⬜ Not started |
| 11    | TUI Clipboard/Paste  | 2 features   | ⬜ Not started |
| 12    | TUI Session Tree     | 4 components | ⬜ Not started |
| 13    | TUI Settings         | 50+ settings | ⬜ Not started |
| 14    | TUI Queue            | 1 manager    | ⬜ Not started |
| 15    | TUI Signals          | 3 handlers   | ⬜ Not started |
| 16    | TUI OSC Terminal     | 2 features   | ⬜ Not started |
| 17    | TUI Model UI         | 4 components | ⬜ Not started |
| 18    | TUI Commands         | 6 commands   | ⬜ Not started |
| 19    | Keybindings/Settings | 16+50 items  | ⬜ Not started |
| 20    | Integration/Testing  | 5 tasks      | ⬜ Not started |

**Total**: ~180 tasks across 20 phases

---

## Priority Order (Suggested)

1. **Week 1-2**: Phase 1 (Runtime Critical) — unblocks TUI approval/compaction/question flows
2. **Week 2-4**: Phase 2 (Runtime High) — enables MCP, session refs, goals, action cards, telemetry, plugin mgr, token meter, fs
3. **Week 4-5**: Phase 3 (Runtime Medium) — LSP, schedule, session log, computer use, config editor, plugin market, PTC
4. **Week 5-7**: Phase 5 (TUI Extension) — core extensibility foundation
5. **Week 7-8**: Phase 6 (Crash Recovery) — production readiness
6. **Week 8-9**: Phase 7-8 (Startup + Auth) — UX polish
7. **Week 9-10**: Phase 9-10 (Modes + HUD) — advanced features
8. **Week 10-11**: Phase 11-14 (Clipboard, Session Tree, Settings, Queue) — UX completeness
9. **Week 12**: Phase 15-16 (Signals + OSC) — terminal integration
10. **Week 12-13**: Phase 17-18 (Model UI + Commands) — feature parity
11. **Week 13-14**: Phase 19-20 (Keybindings + Integration + Testing) — final polish

---

**Estimated Total**: 14-16 weeks for full parity with pi-coding-agent interactive mode.

---

_End of TODO.md_
