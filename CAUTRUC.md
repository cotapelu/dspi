# CAUTRUC.md — lazydsh File Map (3 layers + contracts)

**Status: CURRENT (2026-12-07)** — verified against the working tree after the
full-read session: ~169 `.ts` files in `src/` (root 3 · runtime/ 62 ·
interactive-mode/ 101 · utils/ 3), 55 test files, 2 scripts. Import status
marked per file; the audit that carried the dead-code evidence was deleted by
the user after that session (2026-12-05) — GOAL.md keeps the findings.

## The rule

```
interactive-mode/  →  runtime/contract.ts, runtime-events.ts, utils/*, runtime/*
runtime/           →  runtime/contract.ts, runtime-events.ts, utils/*   (never interactive-mode/)
utils/*            →  nothing local
root (cli, plugin, contracts) → may reference both layers
```

Enforced by `eslint.config.mjs` `no-restricted-imports` for `runtime/**` and
`utils/**`; `interactive-mode/**` is the only layer allowed to import both.

## Root (4 files)

| File                  | Role                                                                                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cli.ts`              | arg parsing, temp patch file, `ensureProfile` + `runProfile`, `ask/resume/login/logout/upgrade` commands, `--version`, `--list`                               |
| `plugin.ts`           | app plugin: creates `Runtime` (or pending proxy), runs the TUI or the command runners, `afterFirstPaint` hook, deferred-plan hand-off                         |
| `runtime/contract.ts` | contract: `Route`, `RuntimeOptions`, `Callbacks`, `RunResult`, `CredentialSource`, `ApprovalRequest`, `QuestionResult`, `ModelRuntime`, `AutocompleteItem`, … |
| `runtime-events.ts`   | contract: `RuntimeEvent` union, `eventText`, `reasoningText`, `contentText`, `isAuthFailure`                                                                  |

(`types.ts` was removed — the contract lives in `runtime/contract.ts`.)

## runtime/ (60 files) — DSH bridge + boot + custom providers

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
| `preferences.ts`      | `$DSH_HOME/lazydsh-model.json`                                                                        |
| `pending-runtime.ts`  | throwing proxy before the deferred plugins attach                                                     |
| `upgrade.ts`          | self-upgrade (npm/pnpm/yarn/bun/vp)                                                                   |
| `provider-catalog.ts` | shared re-export: `builtinProviders`, `getBuiltinModels`, `getBuiltinProviders`                       |
| `activities.ts`       | `ActivitySet` — one AbortController per unit of cancellable work                                      |
| `approvals.ts`        | `ApprovalGrants` + `resolveApprovalOutcome` — session-scoped "always allow"                           |

### custom-providers/ (11) — route declarations

`types.ts` (`PiAiProviderProfile`) · `kilo-config.ts` · `kilo-models.ts`
(generated, ~200 models) · `kilo-row-to-model.ts` **(dead)** ·
`merge-rosters.ts` **(dead)** · `index.ts` · `ofm-kilo-config.ts` ·
`ofm-kilo-models.ts` · `ofm-opencode-config.ts` ·
`ofm-opencode-models.ts` · `ofm-opencode-sdk-models.ts` **(dead — only used by the unmounted SDK path)**.

### custom-providers/ofm-provider/ (~35 + 2 README) — free-lane transport port

| File                                                                                                                                                                        | Lines  | Status                                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ----------------------------------------------------------------------------- |
| `bun-fetch.ts`                                                                                                                                                              | 277    | ✅ live — Bun-worker TLS tunnel for the OpenCode lane                         |
| `fingerprint.ts`                                                                                                                                                            | 402    | ✅ live in part (`gatewayHeaders`, `sessionFor`); `applyFingerprint` **dead** |
| `opencode-o2a.ts`                                                                                                                                                           | 891    | ✅ live via `bun-fetch.ts` — **`@ts-nocheck`** (`AUDIT.md` C1)                |
| `index.ts` · `catalog.ts` · `chains.ts` · `chain-store.ts` · `lane.ts` · `transport.ts` · `kilo.ts` · `opencode.ts` · `disclaimer.ts` · `saver-store.ts` · `saver-stats.ts` | ~2.400 | ❌ dead — the pi-extension entry is never mounted (`AUDIT.md` B6)             |
| `opencode-sdk.ts` · `opencode-bridge.ts`                                                                                                                                    | 780    | ❌ dead — legacy local-service path                                           |
| `token-saver/**` (19)                                                                                                                                                       | ~2.000 | ❌ dead — RTK compaction port                                                 |
| `README.md` · `README.vi.md`                                                                                                                                                | —      | port documentation (Vietnamese included)                                      |

## interactive-mode/ (~101 files: 58 top-level + 37 components + 1 theme + 5 utils)

### Orchestration (ui.ts + extracted modules)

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

### Other top-level modules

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

### components/ (37)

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

### theme/ (1)

`theme.ts` — consolidated (~498 lines): `THEME_TOKENS` registry, `Theme` class +
proxy, `ThemeController`, palettes (`default`, `light`), notification formatting.

### interactive-mode/utils/ (5)

`ansi.ts` (stripAnsi) · `format.ts` (`formatTokens` re-export) ·
`models-are-equal.ts` (modelsAreEqual) · `truncate.ts` (truncateTail) ·
`version.ts` (`packageVersion`).

## utils/ (3) — shared pure helpers

`format.ts` (formatDuration, formatTokens) · `limits.ts` (AccountLimits, parseLimits) ·
`stats.ts` (SessionStats, latestRequestStats).

## Resolutions vs the original plan

| Plan said                                                    | Resolution                                                                      |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `plugin.ts` in root **and** `runtime/`                       | Root (wiring entry)                                                             |
| `runtime-events.ts` in root **and** `runtime/`               | Root (contract)                                                                 |
| `history.ts` in both layers                                  | `interactive-mode/` (renders rows)                                              |
| `stats.ts`/`limits.ts` in FE while BE imports them           | `utils/`                                                                        |
| theme files flat in `interactive-mode/`                      | `interactive-mode/theme/` (name clash with the `theme.ts` facade)               |
| `dsh-boot`/`deferred`/`plugin-patch`/`telemetry-patch` in FE | `runtime/` (no pi-tui; boot plane)                                              |
| `command-runner.ts` in `runtime/`                            | `interactive-mode/` (drives TUI auth for CLI commands)                          |
| `@/` alias imports                                           | relative imports (tsconfig NodeNext + the test resolve hook work with them)     |
| merge the two `session-selector-search.ts`                   | **open** — the ported tiered-search parser is still unused by the live selector |

## Verification commands

```bash
find src -name '*.ts' | wc -l        # ~169
ls src/runtime/*.ts                   # 14 base files
ls src/interactive-mode/components    # 37
ls test/*.test.ts                     # 52
```
