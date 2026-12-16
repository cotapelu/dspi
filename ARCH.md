# ARCH.md — dspi Architecture

## System Overview

```
User input (keyboard/mouse)
        │
        ▼
┌─────────────────────────────┐        ┌─────────────────────────────┐
│ interactive-mode/ (FE)      │        │ runtime/ (BE)               │
│  ui.ts orchestration (~986L)│◄──────►│  Runtime (DSH Agent wrapper)│
│  ui-*.ts extracted modules  │ types  │  catalog, native-commands,  │
│  components/, theme/, …     │        │  preferences, boot patches  │
│  imports ▼                  │        └───────┬─────────────────────┘
│  runtime/contract.ts, utils/│                │ Cordis ctx
└─────────────────────────────┘                ▼
                                       ┌─────────────────────────────┐
                                       │ DSH: @deepseek-ai/dsh-base  │
                                       │ 101 plugin rows; 14 eager   │
                                       │ services + deferred tools   │
                                       └─────────────────────────────┘
```

## Layers

**Root wiring (4 files)** — `cli.ts` (args, temp patch file, profile run,
`--version`, `--list`), `plugin.ts` (app plugin, `Runtime` creation,
`ask/resume/login/logout` commands), plus the two contracts `runtime/contract.ts`
(types that cross the boundary) and `runtime-events.ts` (event union + helpers).
(`types.ts` was removed; the contract lives in `runtime/contract.ts`.)

**runtime/ (60 files incl. custom providers)** — everything DSH: the `Runtime`
class, two-phase boot (`dsh-boot.ts`, `deferred.ts`, `plugin-patch.ts`,
`telemetry-patch.ts`), catalog/provider, DSH-native commands, preferences,
pending-runtime proxy, upgrade. No pi-tui imports — enforced by the lint gate
(`vite.config.ts` → `lint.overrides`: `eslint/no-restricted-imports`). Custom provider routes
(`kilo`, `ofm-kilo`, `ofm-opencode`) are declared as `llm-pi-ai` configuration
in `custom-providers/`; the Bun-tunnel transport and the OpenCode client
fingerprint live in `custom-providers/ofm-provider/` (see `CAUTRUC.md` for live/dead status).

**interactive-mode/ (~101 files: 58 top-level + 37 components + 1 theme + 5 utils)** — the TUI:
`ui.ts` (orchestration, ~986 lines), `ui-types.ts` (`UIState` + `UIContext`),
`ui-context.ts` (aliased-context factory), 8 extracted modules
(`ui-helpers.ts`, `ui-callbacks.ts`, `ui-keybindings.ts`, `ui-connect.ts`,
`ui-panels.ts`, `ui-lifecycle.ts`, `ui-streaming.ts`, `ui-commands.ts`),
presentation primitives, tool rows + detail engine, selectors
(model/session/effort/theme), pickers, footer, header, status indicators,
dialogs (login, approval, question), messages, syntax highlighting
(`highlight.ts` + `stream-highlight.ts`), theme system.
Note: the import-verified dead set of the 2026-12 wave was dispositioned on
2026-12-14 — ~2,300 lines deleted (Phase 7 of `TODO.md`); the remaining dead code
is the unmounted OFM pi-extension port under `runtime/custom-providers/`.

**utils/ (3)** — shared pure helpers: `format.ts` (`formatDuration`, `formatTokens`),
`limits.ts` (`AccountLimits`, `parseLimits`), `stats.ts` (`SessionStats`, `latestRequestStats`).

**interactive-mode/utils/ (5)** — TUI-only pure helpers: `ansi.ts` (`stripAnsi`),
`format.ts` (`formatTokens` re-export), `models-are-equal.ts`, `truncate.ts`,
`version.ts` (`packageVersion`).

## Boot sequence

1. `cli.ts` parses args; writes a temp JSON patch (provider patch + app patch);
   calls `ensureProfile` + `runProfile`.
2. `dsh-boot.ts` composes the profile; for the interactive path it mounts **only
   the launcher plugin** (`fullDefer`), so the Loader never imports the other
   rows during boot. SIGINT/SIGTERM → graceful dispose.
3. First paint via `ui.ts` → `hooks.afterFirstPaint()`: refresh packages,
   `activateDeferredPlugins(rows)`, `waitForRuntimeServices(14 names)`, attach
   the real `Runtime` to the pending proxy.
4. Pending startup connection → session opens. A failed boot keeps the editor
   submittable instead, and any prompt typed after a failure re-runs this step —
   a transient plugin timeout (5 s per row) or a flaky package refresh then
   recovers without a restart.

## Data flow (one turn)

```
editor.onSubmit → handleSubmit (ui-streaming.ts) → add("You", text) → runtime.run(text, onEvent)
  → DSH Agent → LLM → tool plugins execute (bash/fs/web/subagent/…)
  → events: tool_execution_start/end/update, assistant.delta,
            assistant.reasoning, session.event (llm/retry, compaction/*)
  → ui-streaming.ts: ToolRow / AssistantMessageComponent / status rows / footer
```

`tool_execution_update` streams partial tool-call arguments/results into the
live row; `session.event` (`tool/call`, `tool/result`) is the single owner of
transcript rows so the live and replayed paths render identically. Plain prompts
are credential-probed in both `handleSlashCommand` and `handleSubmit`
(duplicate probe — see `AUDIT.md` B4).

Session resume replays `historyRows()` from the JSONL log through the same
components as the live path; histories longer than 500 rows are virtualized.

## Key contracts

- `runtime/contract.ts`: `Route`, `RuntimeOptions`, `Callbacks`, `RunResult`,
  `CredentialSource`, `ApprovalRequest`, `QuestionResult`, `ModelRuntime`,
  plus `SelectionInfo`, `EffortsInfo`, `SessionSummary`, `ForkPoint`, `JobInfo`,
  `JobOutput`, `AuthProvider`, `AuthorizationFlow`, `ChoiceSet`, `SessionStats`,
  `ModelConnectionTestResult`, `ToolDefinition`. Also re-exports DSH values:
  `SessionId`, `SESSION_FORMAT_VERSION`, `AuthorizationDeclinedError`,
  `activeAtToken`, `dshCachePath`.
- `runtime-events.ts`: `RuntimeEvent` union; `eventText` projects DSH session
  events (incl. tool `meta` for diffs) into transcript rows; `reasoningText`
  for thinking rows.
- `detail.ts`: one renderer for arguments/diff/output — shared by the approval
  panel and expandable history rows (replay-safe).
- `ui-types.ts` + `ui-context.ts`: `UIState`/`UIContext` interfaces and the
  aliased-context factory — `ctx.*` reads/writes land on the single `st` object.

## UI composition

`ui.ts` builds: header → transcript (ScrollView) → queue view → status
container → extension widgets (above) → editor → widgets (below) → footer.
Overlay stack (`showPanel`/`dismissPanel`) carries every picker and dialog;
`panelHeight()` keeps question panels inside short terminals. The footer is
built lazily (the runtime only reads safely after the deferred plugins attach)
and reads through `safeRead`/`safe*` helpers.

Status states: working (spinner + message), retry (attempt/max + countdown,
from `llm/retry`), compaction (spinner + label, from `compaction/start|end`),
idle ("Ready · N queued").

## Custom providers

- `kilo` — paid Kilo Gateway route (OpenAI-completions, `KILO_API_KEY`).
- `ofm-kilo` / `ofm-opencode` — keyless free lanes: rosters are generated
  (`scripts/generate-kilo-models.mjs`), routes declared as `llm-pi-ai`
  configuration; OpenCode requests carry the CLI fingerprint headers and may
  ride a Bun worker TLS tunnel (`bun-fetch.ts`).
- `runtime.ts` hosts a fetch wrapper (`wrapFetchForLanes`) and a
  `llm-pi-ai/request-headers` hook for the lanes (both currently URL-scoped —
  see `AUDIT.md` B1/M13).

## Configuration

| File                              | Owner                          |
| --------------------------------- | ------------------------------ |
| `~/.config/dspi/keybindings.json` | 40 actions, hot reload         |
| `~/.config/dspi/theme.json`       | selected theme / auto pair     |
| `~/.config/dspi/settings.json`    | `confirmExit`, mermaid, images |
| `$DSH_HOME/dspi-model.json`       | model preference               |
| `$DSH_HOME/cache/dspi/tui.log`    | console capture                |

DSH's own configuration (credentials, permission presets, sandbox policy)
belongs to the profile: `$DSH_HOME` storage, `settings`, env vars.

## Performance

Two-phase boot (< 500 ms to first frame, measured ~122 ms), per-component render
caching, visual truncation for large outputs, frozen Markdown blocks +
incremental highlighting for streaming answers (`BlockLedger` in
`assistant-message.ts`), deferred plugin activation with 5 s per-plugin timeout,
bounded-concurrency session listing (`mapWithConcurrency`, 8 at a time).

## Security boundaries

The TUI never holds credentials: `authorization`/`credentials` services resolve
keys per request. Tool execution stays inside DSH's sandbox + approval policy
("always allow" is enforced by the launcher as a session-scoped grant, since
DSH's approval seam has no persistent grant); the launcher only adds UI.
Proxy: `installProxyFromEnvironment`.

## Extension points

- **Widgets**: `extensionWidgets.register({ id, name, component, position,
  priority, status?, handleShortcut? })` — `status()` feeds the footer row;
  `handleShortcut(data)` gets first look at input.
- **Slash commands**: handled in `ui-commands.ts` `handleSlashCommand`; unknown
  `/x` falls through to DSH's native command registry (profile patches may add
  more); `/dsh <cmd>` forces the native path.
- **Keybindings**: edit `~/.config/dspi/keybindings.json`; hot reload;
  legacy names migrate automatically.
- **Themes**: two built-in palettes (`default`, `light`); user themes
  (`~/.config/dspi/themes/*.json`) are documented but not implemented.

## Known gaps

See `AUDIT.md` (v3, §2/§3) for the verified list. Highlights beyond
`TODO.md`:

- Tree/scoped-model panels resolve keybindings through pi-tui's manager instead
  of the app manager → all `app.*` keys dead there (`AUDIT.md` B2).
- `sessions()` reports `createdAt` in `modified`; session age display divides by
  the wrong unit (`AUDIT.md` M5/B3).
- Session selector advertises `re:`/phrase search but only does substring
  matching (`AUDIT.md` M3).
- `wrapFetchForLanes` strips Authorization for every `api.kilo.ai` request,
  including the paid route (`AUDIT.md` B1).
