# TODO.md — dspi work plan

**Rewritten**: 2026-12-11 (fourth pass, after full codebase audit). Companion docs:
`RUNTIME-NEED.md` (service audit, what boots and what doesn't), `TUI-NEED.md` (TUI gap
analysis). Both were rewritten the same day and are the source of truth for
"what's missing".

**Legend**: `[x]` done & verified · `[ ]` open · `(!)` decided

---

## State of the repo (2026-12-11)

- `npm run check` — clean (337 files formatted, 289 files no lint/type errors)
- `npm test` — **400 passed / 73 test files**
- `npm run build` — OK (40 files, 857.76 kB) with 5 INEFFECTIVE_DYNAMIC_IMPORT warnings
- Dead code from the 2026-12 wave: ~2,600 lines remain, catalogued below in §Open work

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

## Open work (in priority order)

### Phase 6 — Extension system consumer ✅ DONE (2026-12-11)

The 2026-12 wave shipped a complete extension API that nothing could reach. Now wired:

- [x] **Decide the trust model**: opt-in `"ui": true` flag on plugin entry; only those get `extensionUi`
- [x] **Bridge `ctx.extensionUi` into the custom-plugin path** (`runtime/custom-deferred.ts`)
      — passed via `runUI` hooks → `plugin.ts` → `activateCustomPlugins(ctx, onProgress, undefined, extensionUi)`
- [x] **`UIContext`**: declare `extensionUi?: unknown` field (`src/interactive-mode/ui-types.ts`)
- [x] **Ship one example plugin** (`packages/plugin-auto-save`) — uses `extensionUi.notify()` on turn end
- [ ] Fix 5 `INEFFECTIVE_DYNAMIC_IMPORT` build warnings (clipboard.ts, history.ts,
      model-picker.ts, ui-helpers.ts, settings-store.ts) — low priority, pre-existing

### Phase 7 — Dead code disposition (needs one decision each) 🟡 HIGH

- [x] `vibe-mode.ts` (151L) — deleted; re-implement from scratch on `HookHost` if wanted (the stub registered no tools and spawned no subagents — there was nothing to preserve)
- [x] `interactive-mode/loop-mode.ts` (260L) — deleted; its viable 20% (budget fields + limit arithmetic) was rebuilt as `src/runtime/loop-mode.ts` on the hook foundation, with the integration point it never had (`agent/status` → `agent.followup`) and the pre-step fence it lacked
- [ ] `goal-mode.ts` — already deleted; verify no importers remain
- [ ] `todo-hud.ts`, `subagent-hud.ts` — either wire to a `runtime.jobs()` poll
      (add a UI bridge + one keybinding) or delete both
- [ ] `startup-notices.ts`, `welcome.ts`, `builtin-header.ts`, `loaded-resources.ts` —
      startup UI set: adopt one coherent startup design or delete the set
- [ ] `startup-checks.ts` (137L) — still delete-or-fix: fetches
      `https://api.github.com/repos/deepseek-ai/dspi/releases/latest` which is almost
      certainly a nonexistent repo; shipping a network call baked to a 404 is worse
      than no check. `checkForPackageUpdates()` returns `[]` (placeholder).
      **Fixed 2026-12-14**: `checkForNewVersion` no longer rejects — wrapping it
      in `withRetry`/`withTimeout` had dropped the `try/catch`, and
      `runStartupChecks` awaits it unguarded, so an offline launch crashed instead
      of skipping a warning row. It resolves `undefined` again (see
      `test/startup-checks.test.ts`). The URL/placeholder decisions are still open.
- [ ] Auth dialogs ×5 (`login-auth-type-selector`, `login-provider-selector`,
      `api-key-login-dialog`, `ambient-auth-dialog`, `radius-mcp-offer`) — wire into
      `auth-flow.ts` or delete; current OAuth/API-key login works without them
- [ ] `model-warnings.ts` (Anthropic-subscription warning, provider-count nudge) —
      never written; small, self-contained, useful if wanted
- [ ] Dead components (nothing imports them): `bordered-loader`, `visual-truncate`,
      `trim-blanks`, `config-selector` (996L), `custom-entry`, `custom-message`,
      `extension-editor`, `extension-input`, `extension-selector`, `index` barrel
- [ ] `ui_before_refactor.ts` (~2,800L) — dead reference, keep or delete
- [ ] `diff.ts` (157L) — dead word-level diff renderer, no importer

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

- [ ] `src/runtime/runtime.ts` (2,970L) — God Object (>300 lines, >10 methods).
      Consider splitting into domain modules (approval, compaction, MCP, session, etc.)
- [ ] `src/interactive-mode/ui-commands.ts` (598L) — approaching God Object limit
- [ ] `src/interactive-mode/ui-streaming.ts` (572L) — `executeTurn` is 244L
      (exceeds 50-line UI function limit); render-throttle closure is the fragile
      area (see AGENT_PROFILE.md)
- [ ] `src/interactive-mode/ui.ts` (1,122L) — approaching God Object limit
- [ ] `src/constants.ts` — theme colors: `LIGHT_*` identical to `DARK_*`
      (`LIGHT_MD_CODE_BLOCK_BG` = `#333333` same as dark; `LIGHT_CUSTOM_MESSAGE_TEXT`
      = `#333344` same as dark)
- [ ] Missing `AUDIT.md` — referenced in ARCH.md §179 and CAUTRUC.md but does not exist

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
npm test          # 400 tests — must stay green
npm run check     # format + lint + types — must stay clean
npm run build     # vp pack
```

---

## Audit summary (2026-12-11)

| Category                   | Count                          | Priority |
| -------------------------- | ------------------------------ | -------- |
| Dead code files            | ~20                            | HIGH     |
| God Objects (>300L)        | 1 (`runtime.ts` 2,970L)        | HIGH     |
| Large functions (>50L UI)  | 1 (`executeTurn` 244L)         | HIGH     |
| Build warnings             | 5 (INEFFECTIVE_DYNAMIC_IMPORT) | MEDIUM   |
| Missing docs               | 1 (`AUDIT.md`)                 | LOW      |
| Extension system not wired | 4 items                        | BLOCKER  |
