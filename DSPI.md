# DSPI.md — Complete Development Reference

**Generated**: 2026-12-07  
**Scope**: Complete architecture, patterns, file map, and runtime API for dspi

---

## 1. Project Overview

**dspi** is a standalone TUI Interactive Mode Coding Agent for DeepSeek Harness, built with DSH, pi-coding-agent interactive mode, pi-tui, pi-ai for everyday vibe code. It is **not** a DSH plugin: it boots the DSH `@deepseek-ai/dsh-base` profile (~101 plugin rows) inside its own process and wraps the Agent in a `Runtime` class for the TUI.

| Aspect   | Detail                                                                                |
| -------- | ------------------------------------------------------------------------------------- |
| Runtime  | DSH via `@deepseek-ai/dsh-base` (+ extra services from `src/runtime/plugin-patch.ts`) |
| UI       | `@earendil-works/pi-tui` (React-like component system)                                |
| Language | TypeScript ESM, Node ≥ 24.9, bundled by `vite-plus`                                   |
| Suite    | 211/211 · `npm run check` (format + lint + types) · `npm run build`                   |

---

## 2. Architecture (3 Layers + Contracts)

```
src/
├── cli.ts, plugin.ts                    # wiring: CLI → boot → app plugin
├── runtime/contract.ts                 # CONTRACT: Route, Callbacks, RunResult, …
├── runtime-events.ts                   # CONTRACT: RuntimeEvent + helpers
├── runtime/                            # DSH bridge + boot (no pi-tui)
│   ├── runtime.ts                      #   Runtime class (DSH Agent → TUI API)
│   ├── contract.ts                     #   shared contract types + DSH value re-exports
│   ├── dsh-boot.ts, deferred.ts,       #   two-phase boot, deferred loading
│   │   plugin-patch.ts, telemetry-patch.ts
│   ├── catalog.ts, provider.ts         #   provider/model table
│   ├── native-commands.ts              #   DSH /export, /effort registration
│   ├── preferences.ts                  #   $DSH_HOME/dspi-model.json
│   ├── pending-runtime.ts, upgrade.ts
│   ├── provider-catalog.ts             #   shared provider catalog
│   ├── activities.ts, approvals.ts     #   ActivitySet, ApprovalGrants
│   └── custom-providers/               #   kilo, ofm-kilo, ofm-opencode, ofm-provider
├── interactive-mode/                   # the TUI (imports contracts, utils, runtime)
│   ├── ui.ts                           #   orchestration (~986 lines, down from 2802)
│   ├── ui-types.ts                     #   UIState + UIContext type definitions
│   ├── ui-helpers.ts                   #   pure helpers (safeRead, answerNeedsNotice, …)
│   ├── ui-callbacks.ts                 #   DSH callbacks (onAuth, onApproval, onUserQuestion)
│   ├── ui-keybindings.ts               #   input listener + keybinding matching
│   ├── ui-connect.ts                   #   connect, switchModel, replayHistory
│   ├── ui-panels.ts                    #   overlay stack, panel openers, pickers, dialogs
│   ├── ui-lifecycle.ts                 #   bash, boot, exit, stop, cancelTurn, external editor
│   ├── ui-streaming.ts                 #   handleSubmit + executeTurn (streaming loop)
│   ├── ui-commands.ts                  #   handleSlashCommand (35+ slash commands)
│   ├── auth-flow.ts                    #   login/logout flows extracted from ui.ts
│   ├── presentation.ts                 #   editor/status/transcript primitives
│   ├── tools.ts, detail.ts,            #   tool rows + the one render engine
│   │   approval.ts, question.ts
│   ├── bash-execution.ts               #   bash mode renderer (used for !cmd/!!cmd)
│   ├── model-*.ts, session-*.ts,       #   selectors + search
│   │   picker.ts, autocomplete.ts
│   ├── theme.ts, theme/                #   tokens, controller, JSON themes
│   ├── utils/ (5)                      #   TUI-only: ansi, format, models-are-equal, truncate, version
│   └── components/ (37)                #   header, dialogs, selectors, messages
└── utils/ (3)                          # shared pure: format (duration), limits, stats
```

**Dependency rule:** `interactive-mode/` may import contracts, `utils/`, `runtime/`; `runtime/` imports contracts (`runtime/contract.ts`) and `utils/` only; `utils/` and the contracts import nothing local. Root files may reference both layers.

Enforced by `eslint.config.mjs` `no-restricted-imports` for `runtime/**` and `utils/**`; `interactive-mode/**` is the only layer allowed to import both.

---

## 3. Boot Sequence (Two Phases)

1. **`cli.ts`** parses args; writes a temp JSON patch (provider patch + app patch); calls `ensureProfile` + `runProfile`.
2. **`dsh-boot.ts`** composes the profile; for the interactive path it mounts **only the launcher plugin** (`fullDefer`), so the Loader never imports the other rows during boot. SIGINT/SIGTERM → graceful dispose.
3. First paint via `ui.ts` → `hooks.afterFirstPaint()`: refresh packages, `activateDeferredPlugins(rows)`, `waitForRuntimeServices(14 names)`, attach the real `Runtime` to the pending proxy.
4. Pending startup connection → session opens. A failed boot keeps the editor submittable so any prompt re-runs this step (known gap: the prompt text itself is dropped — see `AUDIT.md` B5).

Services the TUI needs eagerly (`runtime/deferred.ts`): `agents`, `workingDirectory`, `commands`, `attachments`, `sessionProjections`, `llm`, `authorization`, `credentials`, `userQuestions`, `sessionTitle`, `workspaceRegistry`, `jobs`, `fileReferences`, `skills`. Everything else (tools, sandboxes, web, telemetry, PTC, MCP, …) mounts after first paint, and every enabled row of the bundle eventually runs.

**Deferred entries:** 33 hardcoded in `DEFERRED_ENTRY_IDS` (`runtime/deferred.ts`); full profile activates ~50+ rows total.

---

## 4. Runtime API (used by the TUI)

```typescript
interface Runtime {
  open(route, callbacks): Promise<string>;
  run(text, onEvent?, attachments?, options?): Promise<RunResult>;
  cancel(): Promise<void>;  close(): Promise<void>;
  sessions(); forkSession(boundary); renameSession(id, title);
  manageSession(id, "archive" | "restore" | "pin" | "unpin");
  selection(); efforts(); authProviders(); credentialSource(provider);
  authenticate(signal, options); logout(provider);
  references(query, signal); attach(path); stats(connect?, onSnapshot?);
  job(id, stop?); choices(kind, value?); history(); sessionDirectory(id);
  shell(command, {timeoutMs?, signal?}); // local bash (`!` mode) via DSH's executor
  getToolDefinition(name); // + ctx accessors (sessionPersistence, sessionQuery, …)
}
```

Events (`runtime-events.ts`): `session.event` (DSH events, incl. `llm/retry`, `compaction/start|end` → status rows), `assistant.delta`, `assistant.reasoning`, `tool_execution_start|update|end`.

---

## 5. Key Contracts

### `runtime/contract.ts`

`Route`, `RuntimeOptions`, `Callbacks`, `RunResult`, `CredentialSource`, `ApprovalRequest`, `QuestionResult`, `ModelRuntime`, `AutocompleteItem`, plus `SelectionInfo`, `EffortsInfo`, `SessionSummary`, `ForkPoint`, `JobInfo`, `JobOutput`, `AuthProvider`, `AuthorizationFlow`, `ChoiceSet`, `SessionStats`, `ModelConnectionTestResult`, `ToolDefinition`. Also re-exports DSH values: `SessionId`, `SESSION_FORMAT_VERSION`, `AuthorizationDeclinedError`, `activeAtToken`, `dshCachePath`.

### `runtime-events.ts`

`RuntimeEvent` union; `eventText` projects DSH session events (incl. tool `meta` for diffs) into transcript rows; `reasoningText` for thinking rows.

### `detail.ts`

One renderer for arguments/diff/output — shared by the approval panel and expandable history rows (replay-safe).

### `ui-types.ts` + `ui-context.ts`

`UIState`/`UIContext` interfaces and the aliased-context factory — `ctx.*` reads/writes land on the single `st` object.

---

## 6. Data Flow (One Turn)

```
editor.onSubmit → handleSubmit (ui-streaming.ts) → add("You", text) → runtime.run(text, onEvent)
  → DSH Agent → LLM → tool plugins execute (bash/fs/web/subagent/…)
  → events: tool_execution_start/end/update, assistant.delta,
            assistant.reasoning, session.event (llm/retry, compaction/*)
  → ui-streaming.ts: ToolRow / AssistantMessageComponent / status rows / footer
```

`tool_execution_update` streams partial tool-call arguments/results into the live row; `session.event` (`tool/call`, `tool/result`) is the single owner of transcript rows so the live and replayed paths render identically. Plain prompts are credential-probed in both `handleSlashCommand` and `handleSubmit` (duplicate probe — see `AUDIT.md` B4).

Session resume replays `historyRows()` from the JSONL log through the same components as the live path; histories longer than 500 rows are virtualized.

---

## 7. UI Composition

`ui.ts` builds: header → transcript (ScrollView) → queue view → status container → extension widgets (above) → editor → widgets (below) → footer.

Overlay stack (`showPanel`/`dismissPanel`) carries every picker and dialog; `panelHeight()` keeps question panels inside short terminals. The footer is built lazily (the runtime only reads safely after the deferred plugins attach) and reads through `safeRead`/`safe*` helpers.

Status states: working (spinner + message), retry (attempt/max + countdown, from `llm/retry`), compaction (spinner + label, from `compaction/start|end`), idle ("Ready · N queued").

---

## 8. Development Patterns

- **Provider-neutral tool UI**: tools declare render intent; the UI owns the pixels. `detail.ts` renders arguments/diffs/output for history rows and the approval panel — one engine, replay-safe.
- **Overlay panels**: `showPanel(panel)` pushes an overlay handle; `dismissPanel(false)` pops one, `dismissPanel(true)` clears all. Async pickers fill items only while `selecting` is true.
- **Theme tokens, never hardcoded ANSI**: `theme.fg("accent", …)`; `ThemedText` is unnecessary here because `TUI.invalidate()` cascades to every child.
- **Immutability**: components cache by width; mutate through setters and call `tui.requestRender()`.
- **Pure logic gets extracted and tested** (`interrupt.ts`, `model-cycle.ts`, `settings-store.ts`, `theme-settings.ts`, `*_test.ts` beside them).
- **Type-safe context**: `UIState` and `UIContext` interfaces replace `ctx: any` for compile-time safety across all extracted modules.

---

## 8.1 Extracted Modules (from 2802 → 986 lines)

| Module              | Purpose                                             |
| ------------------- | --------------------------------------------------- |
| `ui-commands.ts`    | `handleSlashCommand` (35+ slash commands)           |
| `ui-streaming.ts`   | `handleSubmit` + `executeTurn` (streaming loop)     |
| `ui-connect.ts`     | `connect`, `switchModel`, `replayHistory`           |
| `ui-panels.ts`      | overlay stack, panel openers, pickers, dialogs      |
| `ui-lifecycle.ts`   | bash, boot, exit, stop, cancelTurn, external editor |
| `ui-callbacks.ts`   | DSH callbacks (onAuth, onApproval, onUserQuestion)  |
| `ui-keybindings.ts` | input listener + keybinding matching                |
| `auth-flow.ts`      | login/logout flows                                  |

---

## 9. Testing

```bash
npm run check    # format + lint + types (must be warning-free)
npm test         # vitest — 217 tests, 58 files
npm run build    # vite-plus bundle → dist/
node dist/cli.mjs --version
```

Unit tests cover pure helpers and components (status container, selectors, theme, keybindings, detail, history, interruption, upgrade, CLI). Boot paths are covered by `test/runtime.test.ts` (real profile, temp home).

---

## 10. Configuration Files

| File                                | Purpose                                               |
| ----------------------------------- | ----------------------------------------------------- |
| `~/.config/dspi/keybindings.json`   | 40 actions, hot-reloaded                              |
| `~/.config/dspi/theme.json`         | Selected theme (`{"theme":"dark"}` or `"light/dark"`) |
| `~/.config/dspi/themes/<name>.json` | User themes (documented, not implemented)             |
| `~/.config/dspi/settings.json`      | UI prefs (`confirmExit`, mermaid, images)             |
| `$DSH_HOME/dspi-model.json`         | Last provider/model/effort                            |
| `$DSH_HOME/cache/dspi/tui.log`      | Captured console output                               |

---

## 10.1 DSH Configuration

DSH's own configuration (credentials, permission presets, sandbox policy) belongs to the profile: `$DSH_HOME` storage, `settings`, env vars.

---

## 11. Performance Targets

| Metric              | Target   | Measured |
| ------------------- | -------- | -------- |
| Time to first frame | < 500 ms | ~122 ms  |
| Idle frame          | < 16 ms  | ~2 ms    |
| Streaming frame     | < 33 ms  | ~5 ms    |
| Memory (idle)       | < 100 MB | ~80 MB   |

---

## 11.1 Performance Techniques

- Two-phase boot (< 500 ms to first frame, measured ~122 ms)
- Per-component render caching
- Visual truncation for large outputs
- Frozen Markdown blocks + incremental highlighting for streaming answers (`BlockLedger` in `assistant-message.ts`)
- Deferred plugin activation with 5 s per-plugin timeout
- Bounded-concurrency session listing (`mapWithConcurrency`, 8 at a time)

---

## 12. Security Boundaries

The TUI never holds credentials: `authorization`/`credentials` services resolve keys per request. Tool execution stays inside DSH's sandbox + approval policy ("always allow" is enforced by the launcher as a session-scoped grant, since DSH's approval seam has no persistent grant); the launcher only adds UI. Proxy: `installProxyFromEnvironment`.

---

## 12.1 Extension Points

- **Widgets**: `extensionWidgets.register({ id, name, component, position, priority, status?, handleShortcut? })` — `status()` feeds the footer row; `handleShortcut(data)` gets first look at input.
- **Slash commands**: handled in `ui-commands.ts` `handleSlashCommand`; unknown `/x` falls through to DSH's native command registry (profile patches may add more); `/dsh <cmd>` forces the native path.
- **Keybindings**: edit `~/.config/dspi/keybindings.json`; hot reload; legacy names migrate automatically.
- **Themes**: two built-in palettes (`default`, `light`); user themes (`~/.config/dspi/themes/*.json`) are documented but not implemented.

---

## 13. Custom Providers

### 13.1 `kilo` — paid Kilo Gateway route (OpenAI-completions, `KILO_API_KEY`)

### 13.2 `ofm-kilo` / `ofm-opencode` — keyless free lanes

- Rosters are generated (`scripts/generate-kilo-models.mjs`)
- Routes declared as `llm-pi-ai` configuration
- OpenCode requests carry the CLI fingerprint headers and may ride a Bun worker TLS tunnel (`bun-fetch.ts`)
- `runtime.ts` hosts a fetch wrapper (`wrapFetchForLanes`) and a `llm-pi-ai/request-headers` hook for the lanes (both currently URL-scoped — see `AUDIT.md` B1/M13)

---

## 14. Extension Points

- **Widgets**: `extensionWidgets.register({ id, name, component, position, priority, status?, handleShortcut? })` — `status()` feeds the footer row; `handleShortcut(data)` gets first look at input.
- **Slash commands**: handled in `ui-commands.ts` `handleSlashCommand`; unknown `/x` falls through to DSH's native command registry (profile patches may add more); `/dsh <cmd>` forces the native path.
- **Keybindings**: edit `~/.config/dspi/keybindings.json`; hot reload; legacy names migrate automatically.
- **Themes**: two built-in palettes (`default`, `light`); user themes (`~/.config/dspi/themes/*.json`) are documented but not implemented.

---

## 15. Known Gaps

See `AUDIT.md` (v3, §2/§3) for the verified list. Highlights:

- Tree/scoped-model panels resolve keybindings through pi-tui's manager instead of the app manager → all `app.*` keys dead there (`AUDIT.md` B2).
- `sessions()` reports `createdAt` in `modified`; session age display divides by the wrong unit (`AUDIT.md` M5/B3).
- Session selector advertises `re:`/phrase search but only does substring matching (`AUDIT.md` M3).
- `wrapFetchForLanes` strips Authorization for every `api.kilo.ai` request, including the paid route (`AUDIT.md` B1).

---

## 16. Common Pitfalls

1. No hardcoded colors — theme tokens only.
2. Don't block the event loop; the deferred bridge returns promises.
3. Don't mutate components in place — setters + `requestRender()`.
4. Panels: push/pop the overlay stack symmetrically; dismiss in `finally` for promise-driven dialogs.
5. Clean up timers (`picker.dispose()`, theme file watchers) on close.
6. The runtime is a throwing proxy until the deferred plugins attach — use the `safeRead`/`safe*` helpers during first paint.
7. Extracted modules must wrap standalone functions when assigning to `ctx` so `ctx` is passed correctly (e.g., `handleSlashCommand: (text) => handleSlashCommandFlow(ctx, text)`).

---

## 17. File Map (Verified 2026-12-05)

### Root (4 files)

| File                  | Role                                                                                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cli.ts`              | arg parsing, temp patch file, `ensureProfile` + `runProfile`, `ask/resume/login/logout/upgrade` commands, `--version`, `--list`                               |
| `plugin.ts`           | app plugin: creates `Runtime` (or pending proxy), runs the TUI or the command runners, `afterFirstPaint` hook, deferred-plan hand-off                         |
| `runtime/contract.ts` | contract: `Route`, `RuntimeOptions`, `Callbacks`, `RunResult`, `CredentialSource`, `ApprovalRequest`, `QuestionResult`, `ModelRuntime`, `AutocompleteItem`, … |
| `runtime-events.ts`   | contract: `RuntimeEvent` union, `eventText`, `reasoningText`, `contentText`, `isAuthFailure`                                                                  |

(`types.ts` was removed — the contract lives in `runtime/contract.ts`.)

---

## 18. Runtime Layer (60 files)

### Base (14)

| File                  | Role                                                                                                  |
| --------------------- | ----------------------------------------------------------------------------------------------------- |
| `runtime.ts`          | `Runtime` class: sessions, models, auth, tools, stats, events (~1,656 lines)                          |
| `contract.ts`         | shared contract types + re-exports DSH values (`SessionId`, `dshCachePath`, …)                        |
| `dsh-boot.ts`         | profile composition, two-phase mount, shutdown/interrupt                                              |
| `deferred.ts`         | `RUNTIME_SERVICE_NAMES` (14 eager services), deferred row selection (33 ids), activation              |
| `plugin-patch.ts`     | extra services beyond dsh-base (connection, upload, workspace, schedule, present, file references, …) |
| `telemetry-patch.ts`  | OTel opt-out                                                                                          |
| `catalog.ts`          | providers + models table, route validation, provider patch                                            |
| `provider.ts`         | provider id normalization                                                                             |
| `native-commands.ts`  | registers DSH-native commands (`/export`, `/effort`)                                                  |
| `preferences.ts`      | `$DSH_HOME/dspi-model.json`                                                                           |
| `pending-runtime.ts`  | throwing proxy before the deferred plugins attach                                                     |
| `upgrade.ts`          | self-upgrade (npm/pnpm/yarn/bun/vp)                                                                   |
| `provider-catalog.ts` | shared re-export: `builtinProviders`, `getBuiltinModels`, `getBuiltinProviders`                       |
| `activities.ts`       | `ActivitySet` — one AbortController per unit of cancellable work                                      |
| `approvals.ts`        | `ApprovalGrants` + `resolveApprovalOutcome` — session-scoped "always allow"                           |

### Custom Providers (11)

| File                                      | Status   |
| ----------------------------------------- | -------- |
| `types.ts` (`PiAiProviderProfile`)        | live     |
| `kilo-config.ts`                          | live     |
| `kilo-models.ts` (generated, ~200 models) | live     |
| `kilo-row-to-model.ts`                    | **dead** |
| `merge-rosters.ts`                        | **dead** |
| `index.ts`                                | live     |
| `ofm-kilo-config.ts`                      | live     |
| `ofm-kilo-models.ts`                      | live     |
| `ofm-opencode-config.ts`                  | live     |
| `ofm-opencode-models.ts`                  | live     |
| `ofm-opencode-sdk-models.ts`              | **dead** |

### OFM Provider (`custom-providers/ofm-provider/` — ~35 files)

| File                                                                                                                                                                        | Lines  | Status                                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ----------------------------------------------------------------------------- |
| `bun-fetch.ts`                                                                                                                                                              | 277    | ✅ live — Bun-worker TLS tunnel for the OpenCode lane                         |
| `fingerprint.ts`                                                                                                                                                            | 402    | ✅ live in part (`gatewayHeaders`, `sessionFor`); `applyFingerprint` **dead** |
| `opencode-o2a.ts`                                                                                                                                                           | 891    | ✅ live via `bun-fetch.ts` — **`@ts-nocheck`** (`AUDIT.md` C1)                |
| `index.ts` · `catalog.ts` · `chains.ts` · `chain-store.ts` · `lane.ts` · `transport.ts` · `kilo.ts` · `opencode.ts` · `disclaimer.ts` · `saver-store.ts` · `saver-stats.ts` | ~2.400 | ❌ **dead** — the pi-extension entry is never mounted (`AUDIT.md` B6)         |
| `opencode-sdk.ts` · `opencode-bridge.ts`                                                                                                                                    | 780    | ❌ **dead** — legacy local-service path                                       |
| `token-saver/**` (19)                                                                                                                                                       | ~2.000 | ❌ **dead** — RTK compaction port                                             |
| `README.md` · `README.vi.md`                                                                                                                                                | —      | port documentation (Vietnamese included)                                      |

---

## 19. Interactive Mode (~101 files)

### Orchestration (`ui.ts` + extracted modules)

| File                | Role                                                                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ui.ts`             | orchestration: layout, commands, overlays, streaming, queue, keybindings (~986 lines, down from 2,802)                                                       |
| `ui-types.ts`       | `UIState` + `UIContext` type definitions                                                                                                                     |
| `ui-context.ts`     | `createAliasedContext()` — accessor aliases into `st` (fixes the spread-snapshot bug)                                                                        |
| `ui-helpers.ts`     | pure helpers: `safeRead`, `safeSessionId`, `safeLeafId`, `answerNeedsNotice`, `canRunDuringTurn`, `shouldQueueDuringTurn`, `shortenHome`, `displayDirectory` |
| `ui-callbacks.ts`   | DSH callbacks: `createCallbacks` (onAuth, onApproval, onUserQuestion)                                                                                        |
| `ui-keybindings.ts` | input listener + keybinding matching (`setupKeybindings`)                                                                                                    |
| `ui-connect.ts`     | `connect`, `switchModel`, `replayHistory` (virtualized > 500 rows)                                                                                           |
| `ui-panels.ts`      | overlay stack, panel openers, pickers, dialogs (20+ functions)                                                                                               |
| `ui-lifecycle.ts`   | bash, boot, exit, stop, cancelTurn, external editor, thinking cycle (15 functions)                                                                           |
| `ui-streaming.ts`   | `handleSubmit` + `executeTurn` (streaming loop)                                                                                                              |
| `ui-commands.ts`    | `handleSlashCommand` (35+ slash commands)                                                                                                                    |

### Other Top-Level Modules

| File                                                                                       | Role                                                                                                               |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `auth-flow.ts`                                                                             | login/logout flows (`AuthHost` interface, shared by the CLI)                                                       |
| `presentation.ts`                                                                          | editor gutter, status panel, queue view, transcript, notifications; `StartupBanner`/`SecretInput` **dead**         |
| `tui-renderer.ts`                                                                          | `createInteractiveTui` (search styling, URL open, select-to-copy, mouse); `createInteractiveTuiReference` **dead** |
| `tools.ts`, `detail.ts`                                                                    | tool rows + the one render engine (diff/args/output)                                                               |
| `diff.ts`                                                                                  | **dead** — word-level diff renderer (157 lines, no importer)                                                       |
| `bash-execution.ts`, `bash-mode.ts`                                                        | bash card (`!`/`!!`) + pure parsing/context folding                                                                |
| `history.ts`                                                                               | session-log replay into rows + `treeEntries` (for `/tree`)                                                         |
| `approval.ts`, `question.ts`, `interrupt.ts`                                               | approval/question panels, Ctrl+C state machine                                                                     |
| `highlight.ts`, `stream-highlight.ts`                                                      | highlight.js grammar loader + incremental streaming highlighter                                                    |
| `model-*.ts` (6)                                                                           | selector, catalog adapter + refresh coordinator, cycle, search, picker flows                                       |
| `session-select.ts`, `session-selector.ts`, `session-selector-search.ts`                   | pre-TUI picker; live selector (search tiering parser exists but unused — `AUDIT.md` M3)                            |
| `picker.ts`, `autocomplete.ts`                                                             | search picker, `@file` / `/command` completion                                                                     |
| `footer.ts`, `footer-data-provider.ts`                                                     | footer + git/provider/extension-status data                                                                        |
| `keybindings.ts`, `keybinding-hints.ts`                                                    | config (40 actions + legacy migration) + hint text                                                                 |
| `theme.ts`, `theme/theme.ts`                                                               | facade + tokens, controller, palettes, notification formatting                                                     |
| `settings-selector.ts`, `settings-store.ts`                                                | settings panel + persisted prefs                                                                                   |
| `changelog.ts`, `show-changelog.ts`, `bug-report.ts`, `session-share.ts`                   | panels (session-share returns a placeholder URL — `AUDIT.md` M16)                                                  |
| `clipboard.ts`, `external-editor.ts`, `open-url.ts`, `program-status.ts`, `tui-console.ts` | OS integration (OSC 7501, console capture)                                                                         |
| `cli-auth.ts`, `command-runner.ts`                                                         | CLI auth (terminal `AuthHost`) + ask/login/logout runners                                                          |
| `extensions.ts`                                                                            | widget registry + shortcut dispatch                                                                                |
| `ui_before_refactor.ts`                                                                    | **dead** — 2,802-line pre-refactor backup (`@ts-nocheck`, self-documented)                                         |

### Components (37)

```
header · assistant-message · user-message · login-dialog · oauth-selector ·
auth-url · provider-brand · status-indicator · status-container · dynamic-border ·
bordered-loader **(dead)** · visual-truncate (`VisualLinePreview` dead) ·
countdown-timer · trim-blanks **(dead)** · model-selector · session-selector ·
session-selector-search · thinking-selector · config-selector **(dead, 996 lines)** ·
custom-editor (live via `PromptEditor`; `embedWorkingStatus` path unused) ·
skill-invocation-message **(dead)** · tree-selector · theme-selector ·
settings-submenu · show-images-selector · trust-selector · user-message-selector ·
custom-entry **(dead)** · custom-message **(dead)** · extension-editor **(dead)** ·
extension-input **(dead)** · extension-selector **(dead)** · first-time-setup ·
branch-summary-message · compaction-summary-message · index (barrel **(dead)**)
```

### Theme (1)

`theme/theme.ts` — consolidated (~498 lines): `THEME_TOKENS` registry, `Theme` class + proxy, `ThemeController`, palettes (`default`, `light`), notification formatting.

### Interactive Utils (5)

`ansi.ts` (stripAnsi) · `format.ts` (`formatTokens` re-export) · `models-are-equal.ts` (modelsAreEqual) · `truncate.ts` (truncateTail) · `version.ts` (`packageVersion`).

---

## 20. Shared Utils (3)

`format.ts` (formatDuration, formatTokens) · `limits.ts` (AccountLimits, parseLimits) · `stats.ts` (SessionStats, latestRequestStats).

---

## 20.1 Resolutions vs Original Plan

| Plan said                                                    | Resolution                                                                      |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `plugin.ts` in root **and** `runtime/`                       | Root (wiring entry)                                                             |
| `runtime-events.ts` in root **and** `runtime/`               | Root (contract)                                                                 |
| `history.ts` in both layers                                  | `interactive-mode/` (renders rows)                                              |
| `stats.ts`/`limits.ts` in FE while BE imports them           | `utils/`                                                                        |
| theme files flat in `interactive-mode/`                      | `interactive-mode/theme/` (name clash with `theme.ts`)                          |
| `dsh-boot`/`deferred`/`plugin-patch`/`telemetry-patch` in FE | `runtime/` (no pi-tui; boot plane)                                              |
| `command-runner.ts` in `runtime/`                            | `interactive-mode/` (drives TUI auth for CLI commands)                          |
| `@/` alias imports                                           | relative imports (tsconfig NodeNext + the test resolve hook work with them)     |
| merge the two `session-selector-search.ts`                   | **open** — the ported tiered-search parser is still unused by the live selector |

---

## 21. Debugging

```bash
DEBUG=dspi:* npm start   # plugin logs
node dist/cli.mjs --list    # providers/models without a session
# Runtime diagnostics: ~/.dsh/cache/dspi/tui.log (console capture)
```

---

## 22. Verification Commands

```bash
find src -name '*.ts' | wc -l        # ~169
ls src/runtime/*.ts                   # 14 base files
ls src/interactive-mode/components    # 37
ls test/*.test.ts                     # 52
```

---

## 23. Known Corrections vs Earlier Docs

- `ui.ts` is ~986 lines (not 953); `runtime.ts` is ~1,656 lines (not 1,622).
- `keybindings.json` carries 40 app actions (not 25).
- `types.ts` was removed; the contract lives in `runtime/contract.ts`.
- `theme-settings.ts` does not exist — persisted settings live in `settings-store.ts`; theme setting in `theme/theme.ts`.

---

_End of DSPI.md_
