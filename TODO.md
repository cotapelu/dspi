# TODO.md — lazydsh work plan

**Rewritten**: 2026-12-08 (third pass, after executing the plan). Companion docs:
`RUNTIME-NEED.md` (service audit, what boots and what doesn't), `TUI-NEED.md` (TUI gap
analysis). Both were rewritten the same day and are the source of truth for
"what's missing".

**Legend**: `[x]` done & verified · `[ ]` open

---

## State of the repo (2026-12-08)

- `npm run check` — clean (263 files)
- `npm test` — **228 passed / 60 files**
- `npm run build` — OK
- Dead code from the 2026-12 wave: 4 files deleted; ~2,600 lines remain, catalogued
  in `TUI-NEED.md` §4 with a disposition per file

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
      `ctx.runtime.attach()` (first-class attachment, same as `/file <image>`),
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

## Open work (in priority order)

### Phase 6 — Extension system consumer (blocks the rest of the extension story)

The 2026-12 wave shipped a complete extension API that nothing can reach:

- [ ] Decide the trust model: which `custom-plugins.json` entries may touch the UI?
- [ ] Bridge `ctx.extensionUi` into the custom-plugin path (`runtime/custom-deferred.ts`)
      behind that decision — e.g. an opt-in `"ui": true` flag on the plugin entry
- [ ] `UIContext`: declare `extensionUi` instead of relying on `Object.assign`
- [ ] Ship one example plugin exercising one dialog; until then treat the API as experimental

### Phase 7 — Dead code disposition (needs one decision each)

- [ ] `goal-mode.ts`, `vibe-mode.ts`, `loop-mode.ts` — recommend **delete** (duplicates DSH
      native `/goal`; `/goal` already works). If kept, they need statuses in
      `ui-commands.ts` + keybindings + tests.
- [ ] `todo-hud.ts`, `subagent-hud.ts` — either wire to a `runtime.jobs()` poll
      (add a UI bridge + one keybinding) or delete both
- [ ] `startup-notices.ts`, `welcome.ts`, `builtin-header.ts`, `loaded-resources.ts` —
      startup UI set: adopt one coherent startup design or delete the set
- [ ] `startup-checks.ts` — delete or fix the release-check URL (currently points at a
      presumably-nonexistent repo)
- [ ] Auth dialogs ×5 (`login-auth-type-selector`, `login-provider-selector`,
      `api-key-login-dialog`, `ambient-auth-dialog`, `radius-mcp-offer`) — wire into
      `auth-flow.ts` or delete; current OAuth/API-key login works without them
- [ ] `model-warnings.ts` (Anthropic-subscription warning, provider-count nudge) — never written; small, self-contained, useful if wanted

### Phase 9 — Smaller gaps

- [ ] `QueueManager` with steer/followUp distinction + compaction flush — needs DSH
      mid-turn injection support; blocked upstream
- [ ] LSP — blocked: profile ships no `dsh-lsp-stdio` row; getter explains the error
- [ ] Keybindings for not-yet-existing features (`app.goal.*`, `app.hud.*`, `app.session.clone/trust`, `app.compact`, `app.export`, `app.import`, `app.extension.select`) — add only with their commands
- [ ] Trust selector: route through a validated path once DSH exposes one
      (currently writes `workspaceRegistry` directly)
- [ ] Settings rows to promote to real controls when implemented: `defaultModel`
      (respect/persist), `thinkingLevel`, `steeringMode`/`followUpMode` (needs DSH support),
      `tuiMode` (needs inline/renderer split in pi-tui), `fullscreenScrollbar`,
      `fullscreenExitOutput` (needs pi-tui support), `outputPad`
- [ ] `.piclaw/` gitignore decision (agent-state dir committed to repo)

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
- [x] `copySelection` wired; 228/228 tests green

## Known non-goals / blocked

- `dsh-lsp-stdio` — no language-server row in the profile; see `RUNTIME-NEED.md` §3
- Mid-turn steering / `QueueManager` — DSH has not exposed mid-turn injection
- `dsh-session-log-*` export internals — consumed via native `/export`
- Per-model thinking-level overrides UI (`modelThinkingLevels`) — stored only

## Commands

```bash
npm test          # 228 tests — must stay green
npm run check     # format + lint + types — must stay clean
npm run build     # vp pack
```
