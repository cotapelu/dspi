# AGENTS.md — Agent Development Guide for dspi

## Overview

dspi is a standalone TUI Interactive Mode Coding Agent for DeepSeek Harness, built with DSH, pi-coding-agent interactive mode, pi-tui, pi-ai for everyday vibe code.
Cordis-based agent platform. It is **not** a DSH plugin: it boots the DSH
`@deepseek-ai/dsh-base` profile (~101 plugin rows) inside its own process and
wraps the Agent in a `Runtime` class for the TUI.

- Runtime: DSH via `@deepseek-ai/dsh-base` (+ extra services from
  `src/runtime/plugin-patch.ts`)
- UI: `@earendil-works/pi-tui` (React-like component system)
- Language: TypeScript ESM, Node ≥ 24.9, bundled by `vite-plus`
- Suite: 231/231 · `npm run check` (format + lint + types) · `npm run build`

## Architecture (3 layers + contracts)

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
│   ├── ui.ts                           #   orchestration (~1089 lines)
│   ├── ui-types.ts                     #   UIState + UIContext type definitions
│   ├── ui-helpers.ts                   #   pure helpers (safeRead, answerNeedsNotice, …)
│   ├── ui-callbacks.ts                 #   DSH callbacks (onAuth, onApproval, onUserQuestion)
│   ├── ui-keybindings.ts               #   input listener + keybinding matching
│   ├── ui-connect.ts                   #   connect, switchModel, replayHistory
│   ├── ui-panels.ts                    #   overlay stack, panel openers, pickers, dialogs
│   ├── ui-lifecycle.ts                 #   bash, boot, exit, stop, cancelTurn, external editor
│   ├── ui-streaming.ts                 #   handleSubmit + executeTurn (streaming loop)
│   ├── ui-commands.ts                  #   handleSlashCommand (35+ slash commands)
│   ├── auth-flow.ts                    #   login/logout flows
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

**Dependency rule (enforced by ESLint `no-restricted-imports`):**

- `interactive-mode/` may import contracts, `utils/`, `runtime/`
- `runtime/` imports contracts (`runtime/contract.ts`) and `utils/` only
- `utils/` and contracts import nothing local
- Root files may reference both layers

## Boot: two phases

1. `cli.ts` writes a temp patch file (provider patch + app plugin patch), then
   `ensureProfile("dspi", ["@deepseek-ai/dsh-base"])` and `runProfile`.
2. `dsh-boot.ts` mounts **only the launcher plugin** first → first paint
   (< 500 ms), then activates the remaining rows via `activateDeferredPlugins`
   and waits for the 14 `RUNTIME_SERVICE_NAMES` services.
3. `plugin.ts` creates the `Runtime` (or a `pending-runtime` proxy before attach)
   and runs `ui.ts`.

Services the TUI needs eagerly (`runtime/deferred.ts`): `agents`,
`workingDirectory`, `commands`, `attachments`, `sessionProjections`, `llm`,
`authorization`, `credentials`, `userQuestions`, `sessionTitle`,
`workspaceRegistry`, `jobs`, `fileReferences`, `skills`. Everything else
(tools, sandboxes, web, telemetry, PTC, MCP, …) mounts after first paint, and
every enabled row of the bundle eventually runs.

**Deferred entries:** 33 hardcoded in `DEFERRED_ENTRY_IDS` (`runtime/deferred.ts`); full profile activates ~50+ rows total.

## Runtime API (used by the TUI)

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

Events (`runtime-events.ts`): `session.event` (DSH events, incl. `llm/retry`,
`compaction/start|end` → status rows), `assistant.delta`, `assistant.reasoning`,
`tool_execution_start|update|end`.

## Development Patterns (enforced by ESLint + TypeScript)

- **Provider-neutral tool UI**: tools declare render intent; the UI owns the
  pixels. `detail.ts` renders arguments/diffs/output for history rows and the
  approval panel — one engine, replay-safe.
- **Overlay panels**: `showPanel(panel)` pushes an overlay handle; `dismissPanel(false)`
  pops one, `dismissPanel(true)` clears all. Async pickers fill items only while
  `selecting` is true. **Enforced: `panel-dismiss-in-finally` rule.**
- **Theme tokens, never hardcoded ANSI**: `theme.fg("accent", …)`; `ThemedText`
  is unnecessary here because `TUI.invalidate()` cascades to every child.
- **Immutability**: components cache by width; mutate through setters and call
  `tui.requestRender()`.
- **Pure logic gets extracted and tested** (`interrupt.ts`, `model-cycle.ts`,
  `settings-store.ts`, `*_test.ts` beside them).
- **Type-safe context**: `UIState` and `UIContext` interfaces replace `ctx: any`
  for compile-time safety across all extracted modules.
- **No sync I/O in async contexts**: **Enforced by `no-sync-io-in-async` rule.**
- **Wrap standalone functions for `ctx` assignment**: **Enforced by `ctx-function-wrapper` rule.**

## Testing

```bash
npm run check    # format + lint + types (must be warning-free)
npm test         # vitest — 231 tests, 60 files
npm run build    # vite-plus bundle → dist/
node dist/cli.mjs --version
```

Unit tests cover pure helpers and components (status container, selectors,
theme, keybindings, detail, history, interruption, upgrade, CLI). Boot paths are
covered by `test/runtime.test.ts` (real profile, temp home).

## Configuration Files

| File                                | Purpose                                               |
| ----------------------------------- | ----------------------------------------------------- |
| `~/.config/dspi/keybindings.json`   | 40 actions, hot-reloaded                              |
| `~/.config/dspi/theme.json`         | Selected theme (`{"theme":"dark"}` or `"light/dark"`) |
| `~/.config/dspi/themes/<name>.json` | User themes (documented, not implemented)             |
| `~/.config/dspi/settings.json`      | UI prefs (`confirmExit`, mermaid, images)             |
| `$DSH_HOME/dspi-model.json`         | Last provider/model/effort                            |
| `$DSH_HOME/cache/dspi/tui.log`      | Captured console output                               |

## Performance Targets

| Metric             | Target   | Measured                             |
| ------------------ | -------- | ------------------------------------ |
| CLI cold start     | < 500 ms | ~140 ms (`npm run bench:ci`)         |
| Idle frame         | < 16 ms  | target only — not measured by a test |
| Streaming frame    | < 33 ms  | target only — not measured by a test |
| Memory (idle/peak) | < 100 MB | ~60–64 MB (`npm run profile:memory`) |

## Debugging

```bash
DEBUG=dspi:* npm start   # plugin logs
node dist/cli.mjs --list    # providers/models without a session
# Runtime diagnostics: ~/.dsh/cache/dspi/tui.log (console capture)
```

## Status

Core complete. ui.ts refactored from 2,802 lines to ~1089 lines across 8
extracted modules with full type safety. All 231 tests pass, build clean.
Remaining: theme creator UI (theme picker currently offers two built-in
palettes: default and light).

## Mid-turn submission policy

While a turn streams, `canRunDuringTurn` (`interactive-mode/ui-helpers.ts`,
a name-based allow-list) lets only **read-only and overlay** commands apply
immediately — `/status`, `/copy`, `/hotkeys`, `/debug`, `/ps`, `/stop`,
`/settings`, `/scoped-models`, `/config`, `/tree`, `/changelog`, `/bug`,
`/share`, `/gndsp`, `/quit`. Everything else — plain prompts, bash mode, `/model`,
`/effort`, `/cd`, `/file`, `/permission`, `/plan`, native dsh commands —
queues (`enqueue` → `drainQueue`, one item per completed turn), so it lands on
an idle agent at a clean turn boundary instead of mutating a turn mid-flight.
`executeTurn` therefore always owns its turn, and `update()` never downgrades
a running turn's status row to idle.

## Known corrections vs earlier docs

- `ui.ts` is ~1089 lines; `runtime.ts` is ~2,000 lines (services for all DSH tiers added after the split).
- `keybindings.json` carries 40 app actions (not 25).
- `types.ts` was removed; the contract lives in `runtime/contract.ts`.
- `theme-settings.ts` does not exist — persisted settings live in
  `settings-store.ts`; theme setting in `theme/theme.ts`.

---

## ESLint Rules Reference (Source of Truth)

The following rules **replace prose guidelines** in this document. They are the
authoritative enforcement mechanism.

| Rule                                 | Purpose                      | File                                                   |
| ------------------------------------ | ---------------------------- | ------------------------------------------------------ |
| `no-restricted-imports` (layering)   | Enforce 3-layer architecture | `eslint.config.mjs`                                    |
| `@typescript-eslint/no-explicit-any` | Ban unsafe `any`             | `eslint.config.mjs`                                    |
| `@typescript-eslint/no-unused-vars`  | Catch dead code              | `eslint.config.mjs`                                    |
| `dspi/no-sync-io-in-async`           | Prevent event-loop blocking  | `eslint-plugin-dspi/rules/no-sync-io-in-async.ts`      |
| `dspi/panel-dismiss-in-finally`      | Guarantee overlay cleanup    | `eslint-plugin-dspi/rules/panel-dismiss-in-finally.ts` |
| `dspi/ctx-function-wrapper`          | Preserve `ctx` binding       | `eslint-plugin-dspi/rules/ctx-function-wrapper.ts`     |

**To add a new architectural constraint:** Write an ESLint rule, not a prose rule.
See `eslint-plugin-dspi/` for the plugin structure.
