# TODO.md — dspi work plan

**Rewritten**: 2026-12-11 (fourth pass, after full codebase audit). Companion docs:
`RUNTIME-NEED.md` (service audit, what boots and what doesn't), `TUI-NEED.md` (TUI gap
analysis). Both were rewritten the same day and are the source of truth for
"what's missing".

**Legend**: `[x]` done & verified · `[ ]` open · `(!)` decided

---

## State of the repo (2026-12-15, measured — see FULL-ORDER-AUDIT.md §1)

- `npm run check` — clean (336 files formatted, 290 files no lint/type errors)
- `npm test` — **506 passed / 84 test files** (503/81 before the 3 rule suites)
- `npm run build` — OK (37 files, 913.61 kB), 0 warnings; artifact verified
- `npm run test:cov` — **38.99% stmts / 34.61% branch / 39.8% lines** — gate FAIL
- Lint gates: all 6 rules live again (oxlint + jsPlugins — see FULL-ORDER-AUDIT C-1);
  `vp lint` 0 warning / 0 error on 291 files / 119 rules
- Coverage of `runtime.ts` 2.05%, `loop-mode.ts` 13.4%, `vibe-mode.ts` 16.2% —
  the next work (Task Queue P1)

---

## Completed (this pass)

### Phase 0 — Repo hygiene & green check ✅

- [x] Fix `TS2322 ui.ts:946` — structural adapter at the `ExtensionUIHost.keybindings` seam
- [x] Remove `.probe-tmp/`; `.piclaw/agent/todos.json` formatted
- [x] `npm run check` green

### Phase 1 — Dead-code resolution ✅

- [x] Deleted `signal-handlers.ts` (ESM `require()` bug, superseded by `crash-handler.ts`)
- [x] Deleted `components/changelog.tsx` (duplicate of wired `changelog.ts`)
- [x] Deleted duplicate HUD components `components/todo-hud.tsx`, `components/subagent-hud.tsx`

### Phase 2 — Crash & terminal recovery ✅

- [x] `crash-handler.ts` rewritten as the single module: `installCrashHandlers()` covers
      `uncaughtException` / `unhandledRejection` (exit 1) and stdin/stdout/stderr `error`
      with dead-terminal codes `EIO/EPIPE/ENOTCONN/ENOTTY` (exit 129). Restores the
      terminal via `tui.stop()` before exiting; first crash wins; injectable
      `exit`/`log`/streams for tests
- [x] `terminal-lost.ts` kept as predicate-only module
- [x] Wired in `ui.ts` at TUI startup; uninstalled in the `finally` shutdown path.
      `SIGINT`/`SIGTERM`/`SIGHUP` keep their pre-existing graceful `stop()` path
- [x] `program-resume.ts` (OSC 7577) wired: `report()` on start, `reportAgain()` on SIGCONT
      (`ui-lifecycle.ts`), `clear()` on clean quit
- [x] Ctrl+Z suspend/resume stays in `ui-lifecycle.ts` (pre-existing, works)
- [x] Unit tests: `test/crash-handler.test.ts` (8 tests)

### Phase 3 — Clipboard & paste ✅

- [x] `handleClipboardPaste` rewritten: files → paths, image → temp file +
      `ctx.runtime.attach()` (first-class attachment, same as `/file `),
      text → inserted at cursor via `insertTextAtCursor` (falls back to append)
- [x] `handleRightClickPaste` fixed (was a stub discarding the editor)
- [x] `app.clipboard.pasteImage` (Ctrl+V) wired: `PromptEditor.onPasteImage` → paste
      handler (binding existed since 2026-12; the callback did not)
- [x] `onRightClickPaste` wired through `createInteractiveTui` (mouse mode) → same path
- [x] `copySelection` (selection → clipboard) was already wired — kept

### Phase 4 — Settings honesty ✅

- [x] 6 inert values wired for real: `showHardwareCursor`, `fullscreenCopyOnSelect`,
      `fullscreenWheelScrollLines` (→ `createInteractiveTui`), `autocompleteMaxVisible`,
      `editorPaddingX` (→ `PromptEditor`), `hideThinkingBlock` (read at boot, persisted on Ctrl+T)
- [x] 20 fake controls converted to honest `info` rows in `settings-selector.ts`
      ("Stored only — …"): `defaultModel`, `thinkingLevel` ×2, `enableSkillCommands`,
      `steeringMode`, `followUpMode`, `transport`, `sessionShareDestination`, `httpIdleTimeoutMs`,
      `cacheWarmingMode`, `collapseChangelog`, `doubleEscapeAction`, `treeFilterMode`,
      `defaultProjectTrust`, `outputPad`, `clearOnShrink`, `showTerminalProgress`, `tuiMode`,
      `fullscreenExitOutput`, `fullscreenScrollbar` (last two unsupported by pi-tui)
- [x] Net result: every toggle/select in the selector now does what it says

### Phase 8 — Docs consistency ✅

- [x] `AGENTS.md` / `README.md` stale numbers updated (228 tests / 60 files, ui.ts ~1089 lines)
- [x] `TODO.md`, `RUNTIME-NEED.md`, `TUI-NEED.md` rewritten to audited reality

### Phase 6 — Extension system consumer ✅ (2026-12-11)

- [x] Wired extension UI bridge: `ui.ts` → `plugin.ts` → `custom-deferred.ts` → plugin config
- [x] Declared `extensionUi?: unknown` on `UIContext`
- [x] Added `"ui": true` opt-in flag to `CustomPluginEntry`
- [x] Updated `plugin-auto-save` example plugin to call `extensionUi.notify()`
- [x] `npm run check` clean · `npm test` 248/248 · `npm run build` OK

---

## Completed (this pass, 2026-12-14)

### Theme 'system' stub → real terminal following (`dfbe5c5`)

- [x] `resolveTerminalScheme()` — OSC 11 background luminance (>0.5 → light
      palette; no answer → dark default, never unreadable)
- [x] `ThemeController.applyTerminalScheme()` — query → resolve → apply, never
      writes the setting (so `'system'` survives restarts); `waitForTerminalColors()`
      does the real query instead of a stub promise
- [x] ui.ts re-resolves on boot and on every terminal scheme change while the
      setting is `'system'`; ui-lifecycle skip-setup persists the instruction
- [x] `test/theme-system.test.ts` (6 tests) — rule boundaries, palette actually
      switches, setting round-trip, dead terminal never rejects
- [x] Gate: 408/408 tests (74 files) · check clean · build 0 warnings

## Open work (in priority order)

### Phase 6 — Extension system consumer ✅ DONE (2026-12-11)

The 2026-12 wave shipped a complete extension API that nothing could reach. Now wired:

- [x] **Decide the trust model**: opt-in `"ui": true` flag on plugin entry; only those get `extensionUi`
- [x] **Bridge `ctx.extensionUi` into the custom-plugin path** (`runtime/custom-deferred.ts`)
      — passed via `runUI` hooks → `plugin.ts` → `activateCustomPlugins(ctx, onProgress, undefined, extensionUi)`
- [x] **`UIContext`**: declare `extensionUi?: unknown` field (`src/interactive-mode/ui-types.ts`)
- [x] **Ship one example plugin** (`packages/plugin-auto-save`) — uses `extensionUi.notify()` on turn end
- [x] `INEFFECTIVE_DYNAMIC_IMPORT` build warnings — **fixed 2026-12-14**
      (`1ba2a62`). All four modules (`bash-execution.ts`, `model-catalog-runtime.ts`,
      `ui-helpers.ts`, `settings-store.ts`) were dynamically imported while also
      statically imported elsewhere; converted to static imports. Chunks 40 → 36,
      bundle 859.58 → 858.55 kB, 0 warnings (measured)

### Phase 7 — Dead code disposition ✅ RESOLVED (2026-12-14)

One sitting, one decision per item. Every deletion below is import-verified
(grep across `src/`, `test/`, `packages/`, `scripts/`, `*.ts/tsx/mjs`) and
recoverable from git. Gate after the sweep: `npm run check` clean ·
`npm test` green · `npm run build` OK.

- [x] `vibe-mode.ts` — deleted 2026-12-11 (stub registered no tools, spawned no subagents — nothing to preserve)
- [x] `interactive-mode/loop-mode.ts` — deleted 2026-12-11; its viable 20% rebuilt as `src/runtime/loop-mode.ts` with the `agent/status` → `agent.followup` integration it never had
- [x] `goal-mode.ts` — never existed in the tree; no importers, nothing to do
- [x] `todo-hud.ts`, `subagent-hud.ts` — **Deleted.** No importer; no keybinding ships for them (`app.hud.*` stays inert). Restore from git only if a `runtime.jobs()` HUD is product-approved
- [x] `startup-notices.ts` — **Deleted** (the only file of the "startup UI set" that existed; `welcome.ts`, `builtin-header.ts`, `loaded-resources.ts` never existed). `header.ts` serves the current role
- [x] `startup-checks.ts` — **Kept, fixed.** Release URL corrected `deepseek-ai/dspi` → `cotapelu/dspi` (the repo that exists); the `checkForPackageUpdates()` placeholder that could only ever return `[]` is deleted along with its dead warning row. `test/startup-checks.test.ts` still green
- [x] Auth dialogs ×5 (`login-auth-type-selector`, `login-provider-selector`, `api-key-login-dialog`, `ambient-auth-dialog`, `radius-mcp-offer`) — **Deleted.** `auth-flow.ts` runs `LoginDialog` + `OAuthSelectorComponent` only; the five had zero importers
- [x] Dead files — **Deleted**: `bordered-loader.ts`, `custom-entry.ts`, `custom-message.ts`, `config-selector.ts` (996L), `trim-blanks.ts`, `diff.ts` (157L), `src/constants.ts` (217L, zero importers repo-wide — which also resolves the `LIGHT_*`/`DARK_*` duplication item below)
- [x] Stale entries corrected: `visual-truncate.ts` and `extension-input/editor/selector.ts` are **live** (dynamic-imported by `extension-ui-context.ts`); `components/index.ts` barrel is **live** (`settings-selector.ts` imports `DynamicBorder`); `model-warnings.ts`, `ui_before_refactor.ts` never existed. Dead exports trimmed from the live `visual-truncate.ts` (`VisualLinePreview`, `lineCount`, `displayWidth`)

### Phase 9 — Smaller gaps 🟢 MEDIUM/LOW

- [ ] `QueueManager` with steer/followUp distinction + compaction flush — needs DSH
      mid-turn injection support; blocked upstream
- [ ] LSP — blocked: profile ships no `dsh-lsp-stdio` row; getter explains the error
- [ ] Keybindings for not-yet-existing features (`app.goal.*`, `app.hud.*`,
      `app.session.clone/trust`, `app.compact`, `app.export`, `app.import`,
      `app.extension.select`) — add only with their commands
- [ ] Trust selector: route through a validated path once DSH exposes one
      (currently writes `workspaceRegistry` directly — no validation layer)
- [ ] Settings rows to promote to real controls when implemented: `defaultModel`
      (respect/persist), `thinkingLevel`, `steeringMode`/`followUpMode` (needs DSH support),
      `tuiMode` (needs inline/renderer split in pi-tui), `fullscreenScrollbar`,
      `fullscreenExitOutput` (needs pi-tui support), `outputPad`
- [ ] `.piclaw/` gitignore decision (agent-state dir committed to repo)

### Code quality (audit findings) 🟡 MEDIUM

- [ ] `src/runtime/runtime.ts` — God Object, **measured 2026-12-14: 3,074 lines,
      ~90 public methods** (limit: ≤300 lines / ≤10 methods). Sections are already
      cohesive (service getters + wrapper methods per service: approval, compaction,
      user questions, MCP, session reference, goals/loop/vibe/hooks, action cards,
      telemetry, plugin manager, token meter, fs). A facade-to-functions extraction
      of one section is mechanical but does not reach the limit; the real split is a
      multi-sitting refactor that must keep the public Runtime API byte-identical
      (the TUI + 73 test files call it). Proposed order (smallest cohesive first):
      MCP → session reference → token meter → fs → plugin manager → telemetry →
      action cards → goals/loop/vibe/hooks → approval/compaction/questions.
- [ ] `src/interactive-mode/ui-commands.ts` (598L) — approaching God Object limit
- [ ] `src/interactive-mode/ui-streaming.ts` (572L) — `executeTurn` is 244L
      (exceeds 50-line UI function limit); render-throttle closure is the fragile
      area (see AGENT_PROFILE.md)
- [ ] `src/interactive-mode/ui.ts` (1,122L) — approaching God Object limit
- [x] `src/constants.ts` — deleted 2026-12-14: zero importers repo-wide. Resolves
      the `LIGHT_*`/`DARK_*` duplication item with it
- [x] Missing `AUDIT.md` — **done 2026-12-14**: rewritten as v4 (`1966d10`), every
      claim re-verified against the tree; supersedes the stale v3 P0 list

---

## Verified done (do not redo)

- [x] Runtime Phases 1–4: eager list holds boot-critical services only
      (`RUNTIME_SERVICE_NAMES`, 16 entries); everything else is a lazy getter
- [x] `approval`, `compaction` promoted to eager; `userQuestions` available at boot
- [x] Wrapper coverage for: mcpManager, sessionReference (key fixed:
      `sessionReferenceResolver`), goals, actionCards, sessionTelemetry, pluginManager,
      tokenMeter, fs, schedule, sessionLogDeepSeek, computerUse, configEditor,
      pluginMarket, ptcRuntime, lsp (intentional error), mcpResources,
      pluginRecommendations, deepseekAccount, officeKit
- [x] `plugin-patch.ts` mounts missing rows (mcp-manager, session-reference, action-cards,
      computer-use, plugin-market, plugin-recommendations, office-kit)
- [x] `test/runtime-services.test.ts` boots the real profile; asserts every getter resolves
- [x] `/compact` → `runtime.compactNow()`; `/export`, `/goal`, `/plan`, `/permission`,
      `/feedback` via DSH native command path; `/import` → `openImportSession`;
      `/tree` → `openTreeSelector`; `/trust` → `openTrustSelector`; `/clone`, `/fork`
- [x] OSC 7501 program status (idle/working/done/blocked) wired (`program-status.ts`)
- [x] Queue (`Alt+Enter`/`Alt+Up`) wired
- [x] `copySelection` wired; 248/248 tests green

## Known non-goals / blocked

- `dsh-lsp-stdio` — no language-server row in the profile; see `RUNTIME-NEED.md` §3
- Mid-turn steering / `QueueManager` — DSH has not exposed mid-turn injection
- `dsh-session-log-*` export internals — consumed via native `/export`
- Per-model thinking-level overrides UI (`modelThinkingLevels`) — stored only

## Commands

```bash
npm test          # 402 tests — must stay green
npm run check     # format + lint + types — must stay clean
npm run build     # vp pack
```

---

## Audit summary (2026-12-11)

| Category                   | Count                                                                       | Priority |
| -------------------------- | --------------------------------------------------------------------------- | -------- |
| Dead code files            | ~20 → **dispositioned 2026-12-14** (Phase 7 resolved; ~2,300 lines deleted) | —        |
| God Objects (>300L)        | 1 (`runtime.ts` 2,970L)                                                     | HIGH     |
| Large functions (>50L UI)  | 1 (`executeTurn` 244L)                                                      | HIGH     |
| Build warnings             | 5 (INEFFECTIVE_DYNAMIC_IMPORT)                                              | MEDIUM   |
| Missing docs               | 1 (`AUDIT.md`)                                                              | LOW      |
| Extension system not wired | 4 items                                                                     | BLOCKER  |
