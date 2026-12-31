# ARCH.md — dspi Architecture (current, verified against tree)

**Status: CURRENT** — rewritten after a full read of `src/` (288 `.ts` files, no `.tsx`), all root `.md`, and `vite.config.ts`. Supersedes all previous ARCH.md versions.

---

## 1. Project Overview

**dspi** is a standalone TUI Interactive Mode Coding Agent for DeepSeek Harness, built with DSH, pi-coding-agent interactive mode, pi-tui, pi-ai. It is **not** a DSH plugin: it boots the DSH `@deepseek-ai/dsh-base` profile (~101 plugin rows) inside its own process and wraps the Agent in a `Runtime` class for the TUI.

| Aspect   | Detail                                                                                |
| -------- | ------------------------------------------------------------------------------------- |
| Runtime  | DSH via `@deepseek-ai/dsh-base` (+ extra services from `src/runtime/plugin-patch.ts`) |
| UI       | `@earendil-works/pi-tui` (React-like component system)                                |
| Language | TypeScript ESM, Node ≥ 24.9, bundled by `vite-plus`                                   |
| Suite    | `npm run check` (format + lint + types) · `npm test` (vitest) · `npm run build`       |

---

## 2. Architecture (3 Layers + Contracts)

```
src/
├── cli.ts, plugin.ts                    # wiring: CLI → boot → app plugin
├── runtime/contract.ts                  # CONTRACT: Route, Callbacks, RunResult, …
├── runtime/contract-ui.ts               # CONTRACT: TuiHost, CatalogModel, SelectionInfo, …
├── runtime-events.ts                    # CONTRACT: RuntimeEvent + helpers
├── runtime/                             # DSH bridge + boot (no pi-tui imports)
│   ├── runtime.ts                       #   Runtime class (~1685 lines, God Object — see §15)
│   ├── runtime-*.ts                     #   one module per domain (approval, auth, compaction, fs, …)
│   ├── dsh-boot.ts, deferred.ts         #   two-phase boot, deferred row selection/activation
│   ├── plugin-patch.ts, telemetry-patch.ts
│   ├── hook-host.ts, hook-manifest.ts   #   HookHost: one facade over DSH's extension surface
│   ├── loop-mode.ts, vibe-mode.ts       #   event-driven continuation + vibe profile
│   ├── catalog.ts, provider.ts          #   provider/model table
│   ├── native-commands.ts               #   DSH /export, /effort registration
│   ├── preferences.ts                   #   $DSH_HOME/dspi-model.json
│   ├── pending-runtime.ts, upgrade.ts
│   ├── provider-catalog.ts, activities.ts, approvals.ts
│   ├── custom-providers/                #   kilo, ofm-kilo, ofm-opencode, ofm-provider
│   └── runtime-hooks.ts, runtime-services.ts, runtime-utils.ts, loop-mode.ts, vibe-mode.ts, …
├── interactive-mode/                    # the TUI (imports contracts, utils, runtime)
│   ├── ui.ts                            #   ~61 lines: runUI → buildShell → runBootAndShutdown
│   ├── ui-types.ts                      #   UIState + UIContext (+ aliased-context factory)
│   ├── ui-context.ts                    #   createAliasedContext() — ctx.* lands on single `st`
│   ├── ui-boot.ts                       #   runBootSequence / runShutdownSequence
│   ├── ui-shell.ts                      #   createShellParts / buildShell (TUI assembly)
│   ├── ui-runtime.ts                    #   wireShellContext / wireServices / wireFlowFunctions / …
│   ├── ui-runtime-services.ts           #   runtime services for the TUI shell
│   ├── ui-factories.ts, ui-initial-state.ts
│   ├── ui-callbacks.ts                  #   DSH callbacks (onAuth, onApproval, onUserQuestion)
│   ├── ui-keybindings.ts                #   input listener + keybinding matching
│   ├── ui-commands.ts                   #   handleSlashCommand (slash commands)
│   ├── ui-connect.ts                    #   connect, switchModel, replayHistory
│   ├── ui-panels.ts                     #   overlay stack, panel openers, pickers, dialogs
│   ├── ui-lifecycle.ts, ui-lifecycle-bash.ts
│   ├── ui-streaming.ts, ui-submission.ts
│   ├── ui-markdown.ts, ui-event-rows.ts, ui-gndsp.ts, ui-helpers.ts
│   ├── auth-flow.ts                     #   login/logout flows (AuthHost, shared by CLI)
│   ├── presentation.ts                  #   editor/status/transcript primitives
│   ├── tools.ts, detail.ts, approval.ts, question.ts, interrupt.ts
│   ├── bash-execution.ts, bash-mode.ts
│   ├── history.ts                       #   session-log replay + treeEntries
│   ├── highlight.ts, stream-highlight.ts, block-ledger.ts
│   ├── model-*.ts (7)                   #   cycle, catalog-refresh, catalog-runtime, search,
│   │   selector, selector-render, picker
│   ├── session-*.ts                     #   selectors + search
│   ├── picker.ts, autocomplete.ts
│   ├── theme.ts, theme/theme.ts, theme/theme-colors.ts
│   ├── settings-*.ts, settings-store.ts, settings-types.ts
│   ├── extensions.ts, extension-*.ts (ui-context, dialog-stack, terminal-input, widgets)
│   ├── components/ (37)                 #   header, dialogs, selectors, messages, …
│   ├── crash-handler.ts, terminal-lost.ts, program-resume.ts, program-status.ts
│   ├── clipboard.ts, external-editor.ts, open-url.ts, tui-console.ts
│   └── utils/ (5)                       #   ansi, format, models-are-equal, truncate, version
└── utils/                               # shared pure: cache, constants, format, health,
                                         #   limits, logger, metrics, resilience, stats (10 files)
```

### Layers (enforced by ESLint `no-restricted-imports` in `vite.config.ts` → `lint.overrides`)

- `interactive-mode/` (TUI) ← may import `runtime/contract.ts`, `runtime-events.ts`, `utils/*`, `runtime/*`
- `runtime/` (DSH bridge, boot, `Runtime`) ← imports `runtime/contract.ts`, `runtime-events.ts`, `utils/*` **only** — never `interactive-mode/`
- `utils/` and contracts ← import nothing local
- Root files (`cli.ts`, `plugin.ts`, contracts) ← may reference both layers

---

## 3. Boot Sequence (Two Phases)

1. **`cli.ts`** parses args (`ask` / `resume` / `login` / `logout` / `upgrade`, `--version`, `--list`, `--patch`), writes a temp JSON patch (provider patch + app plugin patch), calls `ensureProfile("dspi", ["@deepseek-ai/dsh-base"])` then `runProfile`.
2. **`dsh-boot.ts`** composes the profile; for the interactive path it mounts **only the launcher plugin** (`fullDefer`), so the Loader never imports the other rows during boot — first paint < 500 ms. SIGINT/SIGTERM → graceful dispose via `createProcessShutdown`.
3. First paint via `ui.ts` → `runBootSequence` (ui-boot.ts): capture console, start TUI, apply theme, run `afterFirstPaint` hook → `activateDeferredPlugins(rows)` → `waitForRuntimeServices(16 names)` → attach the real `Runtime` to the pending proxy.
4. Pending startup connection → session opens (`openInitialSession`). A failed boot keeps the editor submittable; any prompt typed after a failure re-runs the step (transient plugin timeout / flaky package refresh recovers without restart).

### Runtime service tiers

| Tier                  | Mechanism                                                                 | Where                                   | What                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------- | ------------------------------------------------------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Eager**             | `RUNTIME_SERVICE_NAMES`, awaited before first session                     | `runtime/deferred.ts`                   | **16** boot-critical services: `agents`, `workingDirectory`, `commands`, `attachments`, `sessionProjections`, `llm`, `authorization`, `credentials`, `userQuestions`, `approval`, `compaction`, `sessionTitle`, `workspaceRegistry`, `jobs`, `fileReferences`, `skills`                                                                                                                                                       |
| **Lazy getters**      | `ctx.get(key)` inside `Runtime` getters; throws a precise error if absent | `runtime/runtime.ts` (+ `runtime-*.ts`) | everything else: `mcpManager`, `sessionReferenceResolver`, `goals`, `actionCards`, `sessionTelemetry`, `pluginManager`, `tokenMeter`, `fs`, `schedule`, `sessionLogDeepSeek`, `computerUse`, `configEditor`, `pluginMarket`, `ptcRuntime`, `mcpResources`, `pluginRecommendations`, `deepseekAccount`, `officeKit`, `mcp`, `compaction`, `shell`, `run`, `sessions`, `stats`, `userQuestions`, `approval`, `commands`, `auth` |
| **plugin-patch rows** | extra profile rows the base profile lacks                                 | `runtime/plugin-patch.ts`               | `mcp-manager`, `session-reference`, `action-cards`, `computer-use`, `plugin-market`, `plugin-recommendations`, `office-kit`                                                                                                                                                                                                                                                                                                   |

The eager list is deliberately minimal — every eager entry delays first paint. New services are added as lazy getters, never to `RUNTIME_SERVICE_NAMES` unless the session genuinely cannot start without them.

### Deferred entries

`DEFERRED_ENTRY_IDS` in `runtime/deferred.ts` lists rows mounted after first paint (plugin-manager, otel, skills, typert/remote-access, web/tools, mcp-resources, ptc, action-cards, plugin-market, plugin-recommendations, …). **38** hardcoded entries. `activateDeferredPlugins` imports & mounts each with a 5 s per-plugin timeout; failures are logged but don't take down the TUI.

### Custom (user) plugins

`runtime/custom-deferred.ts` (Phase 3 of boot): reads `~/.config/dspi/custom-plugins.json` (or `LAZYDSH_CUSTOM_PLUGINS` env), mounts each enabled plugin on the root cordis context after DSH core deferred plugins. Entries may declare `"ui": true` (receives `extensionUi`) and `"hooks": true` (receives the `HookHost`). Failures are reported but never block the session.

---

## 4. Hook System (extension surface)

`runtime/hook-host.ts` + `runtime/hook-manifest.ts` — one facade (`HookHost`) over DSH's entire extension surface:

- A plugin declares a `HookManifest` (grouped by mechanism: `on` listeners, `tools`, `sections`/`contexts`/`variables` system-prompt, `projections`, `providers` subagents, `commands`, `cards`, `records`, `services`, plus raw `ctx` escape hatch).
- `grant(id, manifest)` wires every field, returns a `HookGrant` with `dispose()`, and appends to an audit trail (`auditTrail()`). Grants are revoked atomically on failure; two plugins with the same id cannot coexist.
- Built-in loop mode holds its grant here; custom plugins with `"hooks": true` receive the host via `custom-deferred.ts`.
- `hook-manifest.ts` derives types from DSH's own `Events` / cordis `Context` / `*Map` universes via load-bearing type-only imports, so a DSH signature change breaks at build time, not mid-turn.

---

## 5. Loop & Vibe Modes

- `runtime/loop-mode.ts` (`LoopMode`) — event-driven automatic continuation; declared as a hook manifest, wired through `HookHost`, holds no turn authority of its own.
- `runtime/vibe-mode.ts` (`VibeMode`) — system-prompt context granting the agent delegation latitude, installed only while armed (`systemPrompt` is a Phase 2 service, not injected at construct time).
- Both live under `runtime/`.

---

## 6. Runtime API (used by the TUI)

`runtime/runtime.ts` exports `class Runtime` (facet over 25 `runtime-*.ts` domain modules). Public surface includes:

```
open(route, callbacks): Promise<string>
run(text, onEvent?, attachments?, options?): Promise<RunResult>
cancel(): Promise<void>;  close(): Promise<void>
sessions(); forkSession(boundary); renameSession(id, title);
manageSession(id, "archive" | "restore" | "pin" | "unpin");
selection(); efforts(); authProviders(); credentialSource(provider);
authenticate(signal, options); logout(provider);
references(query, signal); attach(path); stats(connect?, onSnapshot?);
job(id, stop?); choices(kind, value?); history(); sessionDirectory(id);
shell(command, {timeoutMs?, signal?});  // local bash (`!` mode)
getToolDefinition(name);  // + ctx accessors (sessionPersistence, sessionQuery, …)
readonly hooks: HookHost;  // public so plugin loaders can hand it to custom plugins
readonly authFailed: boolean;
```

**God Object note:** `runtime.ts` is ~1685 lines with >40 public methods/getters (~105 public members counted 2026-12-31: 72 methods + 30 getters + 3 readonly fields). The class is still being split by domain (proposed order: MCP → session reference → token meter → fs → plugin manager → telemetry → action cards → goals/loop/vibe/hooks → approval/compaction/questions). The public Runtime API must stay byte-identical (the TUI + 101 test files call it).

Events (`runtime-events.ts` — `RuntimeEvent` union): `session.event`, `assistant.delta`, `assistant.reasoning`, `tool_execution_start|update|end`. Helpers: `eventText` (projects DSH session events incl. tool `meta` for diffs into transcript rows), `reasoningText` (thinking rows), `contentText`, `isAuthFailure`.

### Key contracts

- `runtime/contract.ts`: `Route`, `RuntimeOptions`, `Callbacks`, `RunResult`, `RunOptions`, `CredentialSource`, `ApprovalRequest`, `ApprovalOutcome`, `QuestionResult`, `SessionTitleService`, `SessionStat`, plus re-exports of DSH values/types (`SessionId`, `SESSION_FORMAT_VERSION`, `SessionEvent`, `AuthorizationDeclinedError`, `activeAtToken`, `dshCachePath`, and all DSH service types across phases 1–4).
- `runtime/contract-ui.ts`: narrow TUI surface — `TuiHost`, `CatalogModel`, `ModelRuntime`, `SessionIdLike`, `SelectionInfo`, `EffortsInfo`, `SessionSummary`, `ForkPoint`, `JobInfo`, `SubagentInfo`, `JobOutput`, `AuthProvider`, `AuthorizationFlow`, `ChoiceSet`, `ModelConnectionTestResult`, `ToolDefinition`.
- `runtime-events.ts`: `RuntimeEvent` union + `eventText`/`reasoningText`/`contentText`/`isAuthFailure`.
- `interactive-mode/ui-types.ts`: `UIState` / `UIContext` — shared mutable state owned by the orchestrator; `ctx.*` reads/writes land on the single `st` object via the aliased-context factory (`ui-context.ts`).

---

## 7. Data Flow (One Turn)

```
editor.onSubmit → handleSubmit (ui-streaming.ts) → add("You", text)
  → runtime.run(text, onEvent) → DSH Agent → LLM → tool plugins execute
  → events: tool_execution_start/end/update, assistant.delta,
            assistant.reasoning, session.event (llm/retry, compaction/*)
  → ui-streaming.ts: ToolRow / AssistantMessageComponent / status rows / footer
```

- `tool_execution_update` streams partial tool-call arguments/results into the live row.
- `session.event` (`tool/call`, `tool/result`) is the **single owner** of transcript rows, so the live and replayed paths render identically (`detail.ts` is the one render engine for arguments/diff/output — replay-safe).
- Session resume replays `historyRows()` from the JSONL log through the same components as the live path; histories longer than 500 rows are virtualized.
- Plain prompts are credential-probed exactly once (in `ui-streaming.ts`; the earlier duplicate probe in `ui-commands.ts` was removed).

---

## 8. UI Composition

`ui.ts` (`runUI`) builds `buildShell` → `createShellParts` (TUI, core components, editor, theme controller, tool log, state, layout) → wires context/services/flow functions/hosts/extension UI/input → `runBootAndShutdown` (`runBootSequence` … `runShutdownSequence`).

Layout order: **header → transcript (ScrollView) → queue view → status container → extension widgets (above) → editor → widgets (below) → footer**.

Overlay stack (`showPanel`/`dismissPanel`) carries every picker and dialog; `panelHeight()` keeps question panels inside short terminals. The footer is built lazily and reads through `safeRead`/`safe*` helpers.

Status states: working (spinner + message), retry (attempt/max + countdown, from `llm/retry`), compaction (spinner + label, from `compaction/start|end`), idle ("Ready · N queued").

OSC 7501 program status (`program-status.ts`: idle/working/done/blocked) and OSC 7577 program resume (`program-resume.ts`: `report()` on start, `reportAgain()` on SIGCONT, `clear()` on clean quit) are wired.

---

## 9. Development Patterns (enforced by lint + types)

| Rule                                                        | Purpose                                       | Where                                              |
| ----------------------------------------------------------- | --------------------------------------------- | -------------------------------------------------- |
| `eslint/no-restricted-imports` (layering)                   | Enforce 3-layer architecture                  | `vite.config.ts` → `lint.overrides`                |
| `typescript/no-explicit-any`                                | Ban unsafe `any` (except ofm-provider, tests) | `vite.config.ts` → `lint.rules` + `lint.overrides` |
| `eslint/no-console` (allow warn/error)                      | No stray console writes in library code       | `vite.config.ts` → `lint.rules`                    |
| `eslint/no-sync` (built-in oxlint)                          | Prevent sync I/O in async contexts            | `vite.config.ts` → `lint.rules` + overrides        |
| `max-lines` (500)                                           | God Object size cap                           | `vite.config.ts` → `lint.rules`                    |
| `max-lines-per-function` (30 runtime / 50 interactive-mode) | Function size cap                             | `vite.config.ts` → `lint.overrides`                |
| `complexity` (15)                                           | Cyclomatic complexity cap                     | `vite.config.ts` → `lint.rules`                    |
| `max-depth` (4)                                             | Nesting depth cap                             | `vite.config.ts` → `lint.rules`                    |
| `max-statements` (30)                                       | Statement count cap                           | `vite.config.ts` → `lint.rules`                    |

**Important correction:** The three `dspi/*` JS-plugin rules (`dspi/no-sync-io-in-async`, `dspi/panel-dismiss-in-finally`, `dspi/ctx-function-wrapper`) described in older docs **do not exist** in this tree. `eslint-plugin-dspi` is not installed, `vite.config.ts` has no `jsPlugins`, and sync-I/O enforcement is the built-in oxlint `no-sync` rule. Do not reference `dspi/*` rules as live enforcement.

Additional patterns:

- **Provider-neutral tool UI**: tools declare render intent; the UI owns the pixels. `detail.ts` is the one render engine.
- **Overlay panels**: push/pop symmetrically; dismiss in `finally` for promise-driven dialogs (convention, not enforced by a `dspi/*` rule).
- **Theme tokens, never hardcoded ANSI**: `theme.fg("accent", …)`; `TUI.invalidate()` cascades to every child.
- **Immutability**: components cache by width; mutate through setters and call `tui.requestRender()`.
- **Pure logic gets extracted and tested** (`interrupt.ts`, `model-cycle.ts`, `settings-store.ts`, `*_test.ts` beside them).
- **Type-safe context**: `UIState` and `UIContext` interfaces replace `ctx: any` for compile-time safety across all extracted modules.
- **No sync I/O in async contexts**: enforced by built-in `no-sync`.
- **Wrap standalone functions for `ctx` assignment**: convention (e.g. `handleSlashCommand: (text) => handleSlashCommandFlow(ctx, text)`).

---

## 10. Custom Providers

- **`kilo`** — paid Kilo Gateway route (OpenAI-completions, `KILO_API_KEY` env resolved per request).
- **`ofm-kilo` / `ofm-opencode`** — keyless free lanes: rosters generated (`scripts/generate-kilo-models.mjs`), routes declared as `llm-pi-ai` configuration; OpenCode requests carry CLI fingerprint headers and may ride a Bun worker TLS tunnel (`bun-fetch.ts`).
- `runtime.ts` hosts `wrapFetchForLanes()` and a `llm-pi-ai/request-headers` hook for the lanes.
- `runtime/custom-providers/ofm-provider/` (~35 files): `bun-fetch.ts` (live, Bun-worker TLS tunnel), `fingerprint.ts` (live in part), `opencode-o2a.ts` (live via bun-fetch, `@ts-nocheck`); the rest of `ofm-provider/` (`index.ts`, `catalog.ts`, `chains.ts`, `chain-store.ts`, `lane.ts`, `transport.ts`, `kilo.ts`, `opencode.ts`, `disclaimer.ts`, `saver-store.ts`, `saver-stats.ts`, `opencode-sdk.ts`, `opencode-bridge.ts`, `token-saver/**`) is **dead** — the pi-extension entry is never mounted.
- `runtime/custom-providers/` top-level: `kilo-config.ts`, `kilo-models.generated.ts` (generated, ~200 models), `nvidia-extra.generated.ts` (generated by `gen:nvidia-extra`), `ofm-kilo-config.ts`, `ofm-kilo-models.generated.ts`, `ofm-opencode-config.ts`, `ofm-opencode-models.ts` are live; `kilo-row-to-model.ts`, `merge-rosters.ts`, `ofm-opencode-sdk-models.ts` are dead.

---

## 11. Extension Points

- **Widgets**: `extensionWidgets.register({ id, name, component, position, priority, status?, handleShortcut? })` — `status()` feeds the footer row; `handleShortcut(data)` gets first look at input (`extensions.ts`, `extension-widgets.ts`).
- **Extension UI context**: `createExtensionUIContext()` (`extension-ui-context.ts`) — 30+ methods (select/confirm/input/editor/notify/widgets/theme…), attached as `ctx.extensionUi` for `"ui": true` custom plugins. Currently **written and wired, zero consumers** (no plugin loads it).
- **Slash commands**: `handleSlashCommand` in `ui-commands.ts`; unknown `/x` falls through to DSH's native command registry; `/dsh <cmd>` forces the native path.
- **Keybindings**: `~/.config/dspi/keybindings.json` (38 `app.*` actions in `APP_KEYBINDINGS`, plus pi-tui's own bindings), hot reload, legacy names migrate automatically (`keybindings.ts`).
- **Themes**: two built-in palettes (`default`, `light`); `'system'` follows the terminal via OSC 11 background luminance (`theme/theme.ts`); user themes (`~/.config/dspi/themes/*.json`) documented but not implemented.

---

## 12. Configuration Files

| File                                 | Purpose                                                         |
| ------------------------------------ | --------------------------------------------------------------- |
| `~/.config/dspi/keybindings.json`    | 38 `app.*` actions + pi-tui bindings, hot-reloaded              |
| `~/.config/dspi/theme.json`          | Selected theme (`{"theme":"dark"}` / `"light"` / `"system"`)    |
| `~/.config/dspi/settings.json`       | UI prefs (`confirmExit`, mermaid, images, hideThinkingBlock, …) |
| `~/.config/dspi/custom-plugins.json` | Custom (user) plugin entries (Phase 3 of boot)                  |
| `$DSH_HOME/dspi-model.json`          | Last provider/model/effort (`runtime/preferences.ts`)           |
| `$DSH_HOME/cache/dspi/tui.log`       | Captured console output (`tui-console.ts`)                      |

DSH's own configuration (credentials, permission presets, sandbox policy) belongs to the profile: `$DSH_HOME` storage, `settings`, env vars.

---

## 13. Performance Targets

| Metric             | Target   | Measured                     |
| ------------------ | -------- | ---------------------------- |
| CLI cold start     | < 500 ms | ~147 ms (`npm run bench:ci`) |
| Idle frame         | < 16 ms  | target only                  |
| Streaming frame    | < 33 ms  | target only                  |
| Memory (idle/peak) | < 100 MB | ~60–64 MB                    |

Performance techniques: two-phase boot (< 500 ms first frame), per-component render caching, visual truncation (`visual-truncate.ts`), frozen Markdown blocks + incremental highlighting (`block-ledger.ts`, `stream-highlight.ts`), deferred plugin activation (5 s per-plugin timeout), bounded-concurrency session listing (`mapWithConcurrency`, 8 at a time), memoized message counts.

---

## 14. Security Boundaries

- The TUI never holds credentials: `authorization`/`credentials` services resolve keys per request.
- Tool execution stays inside DSH's sandbox + approval policy ("always allow" enforced by the launcher as a session-scoped grant; DSH's approval seam has no persistent grant).
- Proxy: `installProxyFromEnvironment` (dsh-boot.ts).
- No `eval`, `new Function`, or `exec(` in the tree (security scan clean).

---

## 15. Known Gaps / Open Work

- `QueueManager` with steer/followUp + compaction flush — **blocked upstream** (DSH hasn't exposed mid-turn injection; `Alt+Enter`/`Alt+Up` queue drains between turns only).
- LSP — **blocked** (profile ships no `dsh-lsp-stdio` row; getter throws a precise error).
- Extension trust model: `"ui": true` opt-in exists but no plugin consumes `extensionUi`; needs a product decision + one real example plugin.
- Trust selector writes `workspaceRegistry` directly — no validation layer yet.
- `/share` returns a placeholder URL (`session-share.ts`) — either implement upload or make it refuse.
- `/config` is a namespace directory browser, not an editor.
- `/tree` is display-only (jump-to-entry / fork-from-entry need DSH session-branch API).
- Theme creator UI missing; user-theme directory documented, not implemented.
- Settings: ~12 of ~40 persisted keys have live readers; the rest are honest `info` rows ("Stored only — …").
- `runtime.ts` God Object — multi-sitting refactor needed (see §6).
- `ui-commands.ts` (~431 lines) and `ui-streaming.ts` (~430 lines) — approaching function/file size limits.
- `ui.ts` (61 lines) — fine, well under limits.
- Keybindings for not-yet-existing features (`app.goal.*`, `app.hud.*`, `app.session.clone/trust`, `app.compact`, `app.export/import`, `app.extension.select`) — add only with their commands.

---

## 16. File Map (verified against tree)

**Root (7 files)**

| File                     | Role                                                                                                                              |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `cli.ts`                 | arg parsing, temp patch file, `ensureProfile` + `runProfile`, `ask/resume/login/logout/upgrade` commands, `--version`, `--list`   |
| `plugin.ts`              | app plugin: creates `Runtime` (or pending proxy), runs the TUI or command runners, `afterFirstPaint` hook, deferred-plan hand-off |
| `runtime/contract.ts`    | contract types that cross the FE/BE boundary (types only by design)                                                               |
| `runtime/contract-ui.ts` | narrow TUI surface types (picker/catalog/job/auth shapes)                                                                         |
| `runtime-events.ts`      | `RuntimeEvent` union + `eventText`/`reasoningText`/`contentText`/`isAuthFailure`                                                  |
| `vite.config.ts`         | lint rules/overrides + coverage thresholds + pack entry                                                                           |
| `cli-help.ts`            | CLI help text                                                                                                                     |

**`runtime/` (~109 files)**

Base (20+): `runtime.ts`, `contract.ts`, `contract-ui.ts`, `dsh-boot.ts`, `deferred.ts`, `plugin-patch.ts`, `telemetry-patch.ts`, `catalog.ts`, `provider.ts`, `native-commands.ts`, `preferences.ts`, `pending-runtime.ts`, `upgrade.ts`, `provider-catalog.ts`, `activities.ts`, `approvals.ts`, `runtime-hooks.ts`, `hook-host.ts`, `hook-manifest.ts`, `custom-deferred.ts`, `loop-mode-core.ts`, `loop-mode-driver.ts`, `loop-mode-manifest.ts`.

Domain modules: `runtime-auth.ts`, `runtime-auth-credentials.ts`, `runtime-auth-probe.ts`, `runtime-compaction.ts`, `runtime-commands.ts`, `runtime-fs.ts`, `runtime-fs-validation.ts`, `runtime-goals.ts`, `runtime-hooks.ts`, `runtime-mcp.ts`, `runtime-plugin-manager.ts`, `runtime-run.ts`, `runtime-run-types.ts`, `runtime-session.ts`, `runtime-sessions.ts`, `runtime-session-ref.ts`, `runtime-shell.ts`, `runtime-stats.ts`, `runtime-telemetry.ts`, `runtime-token-meter.ts`, `runtime-utils.ts`, `runtime-validation.ts`, `runtime-action-cards.ts`, `runtime-exports.ts`, `runtime-fetch-lanes.ts` (one module per DSH service) + `runtime-services.ts` (14 consolidated wrapper classes: approval, userQuestions, deepSeekAccount, officeKit, mcpResources, configEditor, pluginRecommendations, sessionLogDeepSeek, schedule, computerUse, pluginMarket, ptc, loop, vibe).

Custom providers: `custom-providers/` (kilo, ofm-kilo, ofm-opencode, ofm-provider) — see §10.

**`interactive-mode/` (~115 top-level + 43 components)**

Orchestration: `ui.ts`, `ui-types.ts`, `ui-context.ts`, `ui-boot.ts`, `ui-shell.ts`, `ui-runtime.ts`, `ui-runtime-services.ts`, `ui-factories.ts`, `ui-initial-state.ts`, `ui-callbacks.ts`, `ui-keybindings.ts`, `ui-commands.ts`, `ui-connect.ts`, `ui-panels.ts`, `ui-lifecycle.ts`, `ui-lifecycle-bash.ts`, `ui-streaming.ts`, `ui-submission.ts`, `ui-markdown.ts`, `ui-event-rows.ts`, `ui-gndsp.ts`, `ui-helpers.ts`.

Other top-level: `auth-flow.ts`, `presentation.ts`, `tui-renderer.ts`, `tools.ts`, `detail.ts`, `bash-execution.ts`, `bash-mode.ts`, `history.ts`, `approval.ts`, `question.ts`, `interrupt.ts`, `highlight.ts`, `stream-highlight.ts`, `block-ledger.ts`, `model-*.ts` (7), `session-*.ts`, `picker.ts`, `autocomplete.ts`, `footer.ts`, `footer-data-provider.ts`, `keybindings.ts`, `keybinding-hints.ts`, `theme.ts`, `settings-selector.ts`, `settings-store.ts`, `settings-types.ts`, `settings-items-*.ts` (10), `changelog.ts`, `show-changelog.ts`, `bug-report.ts`, `session-share.ts`, `clipboard.ts`, `external-editor.ts`, `open-url.ts`, `program-status.ts`, `tui-console.ts`, `cli-auth.ts`, `command-runner.ts`, `extensions.ts`, `crash-handler.ts`, `terminal-lost.ts`, `program-resume.ts`, `extension-*.ts` (5), `extension-dialog-stack.ts`, `extension-terminal-input.ts`, `extension-ui-context.ts`, `extension-ui-types.ts`, `extension-widgets.ts`, `shared-utils.ts`.

Components (43): `assistant-message.ts`, `auth-url.ts`, `base-panel.ts`, `block-ledger.ts`, `branch-summary-message.ts`, `builtin-header.ts`, `compaction-summary-message.ts`, `config-selector-model.ts`, `config-selector.ts`, `countdown-timer.ts`, `custom-editor.ts`, `dynamic-border.ts`, `extension-confirm.ts`, `extension-custom.ts`, `extension-editor.ts`, `extension-input.ts`, `extension-selector.ts`, `first-time-setup.ts`, `header.ts`, `index.ts` (barrel), `loaded-resources.ts`, `login-dialog.ts`, `markdown-transform.ts`, `mermaid.ts`, `oauth-selector.ts`, `osc.ts`, `provider-brand.ts`, `scoped-models-selector.ts`, `session-selector-search.ts`, `settings-submenu.ts`, `show-images-selector.ts`, `skill-invocation-message.ts`, `startup-notices.ts`, `status-container.ts`, `status-indicator.ts`, `theme-selector.ts`, `thinking-selector.ts`, `tree-selector.ts`, `trust-selector.ts`, `user-message-selector.ts`, `user-message.ts`, `visual-truncate.ts`, `welcome.ts`.

**`utils/` (10 files)**: `cache.ts`, `constants.ts`, `format.ts`, `health.ts`, `limits.ts`, `logger.ts`, `metrics.ts`, `resilience.ts`, `stats.ts`, `index.ts`.

**`interactive-mode/utils/` (5 files)**: `ansi.ts`, `format.ts`, `models-are-equal.ts`, `truncate.ts`, `version.ts`.

---

## 17. Verification Commands

```bash
npm run check    # format + lint + types — must be warning-free
npm test         # vitest — must stay green
npm run build    # vite-plus bundle → dist/
node dist/cli.mjs --version
node dist/cli.mjs --list   # providers/models without a session
DEBUG=dspi:* npm start     # plugin logs
# Runtime diagnostics: $DSH_HOME/cache/dspi/tui.log (console capture)
```

---
