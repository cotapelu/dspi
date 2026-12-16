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
- Suite: 506/506 · `npm run check` (format + lint + types) · `npm run build`

## Architecture (3 layers + contracts)

```
src/
├── cli.ts, plugin.ts                    # wiring: CLI → boot → app plugin
├── runtime/contract.ts                 # CONTRACT: Route, Callbacks, RunResult, …
├── runtime-events.ts                   # CONTRACT: RuntimeEvent + helpers
├── runtime/                            # DSH bridge + boot (no pi-tui)
│   ├── runtime.ts                      #   Runtime class (DSH Agent → TUI API, ~3074 lines)
│   ├── hook-host.ts, hook-manifest.ts #   one facade over DSH's extension surface
│   ├── loop-mode.ts, vibe-mode.ts      #   event-driven continuation + delegation profile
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
│   ├── ui-commands.ts                  #   handleSlashCommand (40+ slash commands)
│   ├── auth-flow.ts                    #   login/logout flows
│   ├── presentation.ts                 #   editor/status/transcript primitives
│   ├── tools.ts, detail.ts,            #   tool rows + the one render engine
│   │   approval.ts, question.ts
│   ├── bash-execution.ts               #   bash mode renderer (used for !cmd/!!cmd)
│   ├── model-*.ts, session-*.ts,       #   selectors + search
│   │   picker.ts, autocomplete.ts
│   ├── theme.ts, theme/                #   tokens, controller, JSON themes
│   ├── utils/ (5)                      #   TUI-only: ansi, format, models-are-equal, truncate, version
│   └── components/ (50)                #   header, dialogs, selectors, messages
└── utils/ (9)                          # shared pure: cache, format, health, limits, logger,
                                         #   metrics, resilience, stats, index barrel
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
npm test         # vitest — 506 tests, 84 files
npm run build    # vite-plus bundle → dist/
node dist/cli.mjs --version
```

Unit tests cover pure helpers and components (status container, selectors,
theme, keybindings, detail, history, interruption, upgrade, CLI). Boot paths are
covered by `test/runtime.test.ts` (real profile, temp home).

## Configuration Files

| File                                | Purpose                                               |
| ----------------------------------- | ----------------------------------------------------- |
| `~/.config/dspi/keybindings.json`   | 47 actions, hot-reloaded                              |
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
extracted modules with full type safety. All 506 tests pass, build clean.
Also in place: the hook foundation (`hook-host.ts` / `hook-manifest.ts`) that
custom plugins declare through, and the runtime-level loop and vibe drivers.
Remaining: theme creator UI (theme picker currently offers two built-in
palettes: default and light).

## Mid-turn submission policy

While a turn streams, `canRunDuringTurn` (`interactive-mode/ui-helpers.ts`,
a name-based allow-list) sorts every command into three groups:

1. **Reads** — `/status`, `/session`, `/copy`, `/hotkeys`, `/debug`. They print
   state and change nothing.
2. **Overlays** — `/settings`, `/scoped-models`, `/config`, `/tree`,
   `/changelog`, `/bug`, `/share`. Opening them does not touch the turn, and
   confirming them only changes UI-local settings. Session metadata actions
   (`/archive`, `/restore`, `/pin`, `/unpin`, `/rename`, `/name`, `/import`,
   `/trust`, `/login`, `/logout`) and the `/model`, `/effort`, `/reload`
   selectors belong here too: their mutation either runs in `runBusy` against
   metadata the running turn never observes, or lands on the _next_ LLM
   request. So do `/ps` and `/stop`: job control is independent of the running
   turn's session, and `/stop` is an explicit "stop now" the user issued on
   purpose. `/quit` is here for the same reason.
3. **Arm or enqueue for the next turn** — `/loop`, `/vibe`, `/gndsp`,
   `/goaldsp`. Each changes only what comes _after_ the running turn: loop mode
   queues its continuation through `agent/status`, so it cannot fire until the
   turn has gone idle; the vibe profile contributes a prompt context read at the
   next assembly, and the running turn's request header is already fixed;
   `/gndsp` and `/goaldsp` arm a continuation and submit it, which puts it behind
   the running turn by construction.

Everything else — plain prompts, bash mode, `/cd`, `/file`, `/permission`,
`/plan`, native dsh commands — queues (`enqueue` → `drainQueue`, one item per
completed turn), so it lands on an idle agent at a clean turn boundary instead
of mutating a turn mid-flight. `executeTurn` therefore always owns its turn, and
`update()` never downgrades a running turn's status row to idle.

The test is "can the running turn still observe the change?". When in doubt,
leave it out — queueing merely defers, applying mid-turn corrupts.

## Known corrections vs earlier docs

- `ui.ts` is ~1089 lines (1168 measured); `runtime.ts` is ~3,074 lines (services for all DSH tiers, plus the loop/vibe/hook wrappers, added after the split).
- `keybindings.json` carries 47 `app.*` actions (not 25, not 40).
- `src/utils/` is 9 modules, not 3 — the layer grew with `cache`, `health`,
  `logger`, `metrics` and `resilience`.
- `types.ts` was removed; the contract lives in `runtime/contract.ts`.
- `theme-settings.ts` does not exist — persisted settings live in
  `settings-store.ts`; theme setting in `theme/theme.ts`.

---

## Lint Rules Reference (Source of Truth)

The following rules **replace prose guidelines** in this document. They are the
authoritative enforcement mechanism, and every one of them is verified live by
`npm run lint` — the same probe set that proved them firing is pinned in
`test/dspi-rule-*.test.ts`.

**Toolchain reality (verified 2026-12-15):** `vp lint` runs **oxlint** with the
rule set configured in `vite.config.ts` → `lint` (rules, overrides, jsPlugins,
ignorePatterns). The three `dspi/*` rules load as an oxlint **JS plugin**
(`eslint-plugin-dspi/index.ts`, TypeScript loaded natively via Node
type-stripping). An earlier `eslint.config.mjs` claimed the same rules but could
never load — it imported `typescript-eslint`, a package this tree does not
install (its `typescript@7` stub has no compiler API) — so the entire rule set
was dead while `npm run check` reported green. That file was deleted; the rules
now execute and are tested.

| Rule                                      | Purpose                                       | Where                                                  |
| ----------------------------------------- | --------------------------------------------- | ------------------------------------------------------ |
| `eslint/no-restricted-imports` (layering) | Enforce 3-layer architecture                  | `vite.config.ts` → `lint.overrides`                    |
| `typescript/no-explicit-any`              | Ban unsafe `any` (except ofm-provider, tests) | `vite.config.ts` → `lint.rules` + `lint.overrides`     |
| `eslint/no-console` (allow warn/error)    | No stray console writes in library code       | `vite.config.ts` → `lint.rules`                        |
| `dspi/no-sync-io-in-async`                | Prevent event-loop blocking                   | `eslint-plugin-dspi/rules/no-sync-io-in-async.ts`      |
| `dspi/panel-dismiss-in-finally`           | Guarantee overlay cleanup                     | `eslint-plugin-dspi/rules/panel-dismiss-in-finally.ts` |
| `dspi/ctx-function-wrapper`               | Preserve `ctx` binding                        | `eslint-plugin-dspi/rules/ctx-function-wrapper.ts`     |

**To add a new architectural constraint:** Write a rule, not a prose rule —
oxlint built-ins go in `vite.config.ts` → `lint.rules` (with `overrides` for
directory scope); anything oxlint cannot express goes in `eslint-plugin-dspi/`
as a JS-plugin rule, with its cases pinned in `test/dspi-rule-<name>.test.ts`
via oxlint's `RuleTester` (`oxlint/plugins-dev`).
