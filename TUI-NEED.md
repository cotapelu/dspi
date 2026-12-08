# TUI-NEED.md — TUI Gap Analysis

**Rewritten**: 2026-12-08, after a full audit of `src/interactive-mode/` and verification of
build/tests. Supersedes the 2026-12-07 revision — that document specified ~60 new
components against a codebase it had not checked; this one records what exists, what
works, and what is missing, with file references.

**Verdict in one line**: the TUI core is solid and fully tested; the 2026-12 feature
wave added ~4,000 lines of which roughly **2,600 lines are dead code** (imported by
nothing); the highest-value remaining work is wiring decisions, not more code.

Legend: ✅ works & verified · ⚠️ written but not wired / partially wired · ❌ missing

---

## 1. What works today (verified)

| Area                                                                                       | State                   | Evidence                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------ | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Boot, first paint, session loop, streaming, tools                                          | ✅                      | `ui.ts`, `ui-streaming.ts`, runtime tests                                                                                                                                                                                                                                                  |
| Session tree/fork/clone (`/tree` `/fork` `/clone`)                                         | ✅                      | `ui-panels.ts`, `ui-commands.ts`                                                                                                                                                                                                                                                           |
| `/compact` → `runtime.compactNow()`                                                        | ✅                      | `ui-commands.ts`                                                                                                                                                                                                                                                                           |
| `/import` → `openImportSession`                                                            | ✅                      | `ui-panels.ts`                                                                                                                                                                                                                                                                             |
| `/trust` → `openTrustSelector` (writes `workspaceRegistry`)                                | ✅                      | `ui-panels.ts` — note: no validation layer                                                                                                                                                                                                                                                 |
| Native DSH commands `/export /goal /plan /permission /feedback /compact`                   | ✅                      | resolved via `commands.list()` in `runtime.ts`; backing packages present (`dsh-session-log-export`, `dsh-command-goal`, …)                                                                                                                                                                 |
| Login/logout flows (OAuth, API key, SecretRef)                                             | ✅                      | `auth-flow.ts`, `cli-auth.ts`, `LoginDialog`, `OAuthSelectorComponent`                                                                                                                                                                                                                     |
| Model picker / scoped models / theme picker / thinking selector                            | ✅                      | `model-selector.ts`, `scoped-models-selector.ts`, theme picker                                                                                                                                                                                                                             |
| Queue (Alt+Enter follow-up, Alt+Up restore)                                                | ✅                      | `ui-commands.ts`, `ui-keybindings.ts`                                                                                                                                                                                                                                                      |
| Clipboard copy (selection → clipboard)                                                     | ✅                      | `clipboard.ts#copySelection` via lifecycle                                                                                                                                                                                                                                                 |
| **Clipboard paste (Ctrl+V / right-click)**                                                 | ✅ **wired 2026-12-08** | `app.clipboard.pasteImage` existed but no handler was attached; clipboard image → `runtime.attach()` (first-class attachment, same as `/file <image>`), text inserts at cursor via `insertTextAtCursor`; right-click path wired through `TuiAltScreen({ mouse: true, onRightClickPaste })` |
| Crash & terminal loss (uncaught exception, unhandled rejection, EIO/EPIPE/ENOTCONN/ENOTTY) | ✅ **done 2026-12-08**  | `crash-handler.ts` — restores terminal, exit 1 (crash) / 129 (terminal lost); 8 unit tests; `terminal-lost.ts` now predicate-only                                                                                                                                                          |
| SIGINT/SIGTERM/SIGHUP → graceful `stop()`                                                  | ✅                      | `ui.ts` (kept deliberately; crash net covers the rest)                                                                                                                                                                                                                                     |
| Ctrl+Z suspend / SIGCONT resume                                                            | ✅                      | `ui-lifecycle.ts`                                                                                                                                                                                                                                                                          |
| OSC 7501 program status (idle/working/done/blocked)                                        | ✅                      | `program-status.ts` wired in ui.ts/ui-streaming/ui-panels                                                                                                                                                                                                                                  |
| OSC 7577 program resume                                                                    | ✅ **wired 2026-12-08** | `program-resume.ts` — `report()` on start, `reportAgain()` on SIGCONT, `clear()` on clean quit                                                                                                                                                                                             |
| Settings persistence                                                                       | ✅                      | `settings-store.ts` (`~/.config/lazydsh/settings.json`)                                                                                                                                                                                                                                    |
| Keybindings system                                                                         | ✅                      | `keybindings.ts`, 81 `app.*` bindings, hot-reload                                                                                                                                                                                                                                          |
| Build / typecheck / lint / tests                                                           | ✅                      | `vp check` clean; **228/228 tests, 60 files**                                                                                                                                                                                                                                              |

## 2. Extension system — written, wired, zero consumers

The 2026-12 wave added a complete extension API surface mirroring pi-coding-agent:

| File                                                  | Role                                                                                           | Reachability                                                            |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `extension-ui-context.ts`                             | `createExtensionUIContext()` — 30+ methods (select/confirm/input/editor/notify/widgets/theme…) | Created in `ui.ts`, attached as `ctx.extensionUi`                       |
| `extension-dialog-stack.ts`                           | modal stack for extension dialogs                                                              | imported by the context                                                 |
| `extension-{selector,confirm,input,editor,custom}.ts` | the actual dialog components                                                                   | dynamic-imported by the context                                         |
| `extension-widgets.ts` + `extensions.ts`              | above/below-editor widget registry + footer status + shortcut dispatch                         | rendered in `ui.ts` layout; shortcuts dispatched in `ui-keybindings.ts` |
| `extension-terminal-input.ts`                         | raw key streams to extensions                                                                  | wired in `ui-keybindings.ts` before app keys                            |

**The gap**: nothing calls it. `custom-plugins.json` plugins load through
`runtime/custom-deferred.ts` headlessly — they receive a cordis `Context`, never
`ctx.extensionUi`. `loadCustomPlugins()` has no path to it. So today the extension API
is a public-looking surface with no entry point and no example.

What is needed, in order:

1. **Trust model decision** (product): which custom plugins may touch the UI?
2. A bridge in `custom-deferred.ts` passing `extensionUi` to enabled plugins
   (e.g. `ctx.provide('lazydshExtensionUi', …)` or an inject key on the plugin row).
3. One real example plugin exercising one dialog — until then, treat the whole
   subsystem as experimental.
4. Type hygiene: `UIContext` does not declare `extensionUi` (attached via
   `Object.assign`) — add the field.

Do **not** ship the bridge without (1); a UI-capable sandbox-less plugin loaded from a
JSON file is a foot-gun by design.

## 3. Settings — what actually works

Only **12 of ~40** persisted keys have a live reader (2026-12-08):

`showImages`, `imageWidthCells`, `autoResizeImages`, `blockImages`, `mermaidMode`,
`confirmExit`, `hideThinkingBlock` (now read at boot + persisted on Ctrl+T),
`showHardwareCursor`, `fullscreenCopyOnSelect`, `fullscreenWheelScrollLines`,
`autocompleteMaxVisible`, `editorPaddingX`.

The other ~28 keys were converted (2026-12-08) from fake toggles to `info` rows that say
"Stored only — …" (e.g. `transport`, `steeringMode`, `cacheWarmingMode`, `tuiMode`,
`fullscreenExitOutput` — the last two are unsupported by pi-tui entirely). They persist
but change nothing; the UI no longer pretends otherwise. If any gets a real consumer,
promote its row back to a control.

Honest additions the UI still lacks vs a full settings schema: reset-to-defaults button,
"modified" badge, and a search filter over the list.

## 4. Remaining dead code (nothing references these; decide delete vs wire)

| File(s)                                                                                                                                    | ~Lines | Recommendation                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `goal-mode.ts`, `vibe-mode.ts`, `loop-mode.ts`                                                                                             | 661    | **Delete.** Re-implement DSH's native `/goal` state if wanted; these duplicate it and are wired to nothing. `/loop`, `/vibe` have no semantics in this product.                                    |
| `todo-hud.ts`, `subagent-hud.ts`                                                                                                           | 452    | Delete or build a jobs HUD fed from `runtime.jobs()`. Needs a product decision; nothing consumes them today.                                                                                       |
| `startup-notices.ts`, `welcome.ts`, `builtin-header.ts`, `loaded-resources.ts`                                                             | 620    | Startup UI was designed but never wired; `header.ts` serves the current role. Keep one, delete the rest? Decide as a set.                                                                          |
| `startup-checks.ts`                                                                                                                        | 137    | Delete or fix: it fetches `https://api.github.com/repos/deepseek-ai/lazydsh/releases/latest` — almost certainly a nonexistent repo; shipping a network call baked to a 404 is worse than no check. |
| Auth dialogs ×5 (`login-auth-type-selector`, `login-provider-selector`, `api-key-login-dialog`, `ambient-auth-dialog`, `radius-mcp-offer`) | 578    | Login works today via `LoginDialog`+`OAuthSelectorComponent`. Wire one dialog at a time or delete.                                                                                                 |
| `extension-*.ts` (7 files)                                                                                                                 | ~800   | Keep — wired, tested by usage through `ctx.extensionUi` once Phase 2 (§2) lands.                                                                                                                   |

`ui_before_refactor.ts` (~2 800 lines) and `model-warnings.ts` (never written) are noted,
not counted.

## 5. Commands

| Command                                                               | Mechanism                                                                                                  | Status                             |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `/compact`                                                            | native DSH command (`dsh-command-compact`) + immediate `ctx.runtime.compactNow()` path in `ui-commands.ts` | ✅                                 |
| `/export`, `/goal`, `/plan`, `/permission`, `/feedback`               | native DSH commands, resolved via `ctx.commands.list()` in `runtime.ts`                                    | ✅                                 |
| `/import`                                                             | `openImportSession()`                                                                                      | ✅                                 |
| `/tree`, `/trust`, `/clone`, `/fork`                                  | panels + `forkSession`                                                                                     | ✅                                 |
| `/settings`, `/model`, `/scoped-models`, `/config`, `/effort`         | local panels                                                                                               | ✅                                 |
| `/arminsayshi`, `/dementedelves` (+`earendil-announcement` component) | —                                                                                                          | ❌ never implemented, not required |

## 6. Keybindings

81 `app.*` bindings registered (8 of the 16 planned additions exist only conceptually).
Missing vs plan: `app.goal.*`, `app.vibe.toggle`, `app.loop.toggle`, `app.hud.*`,
`app.session.clone/trust`, `app.compact`, `app.export`, `app.import`, `app.extension.select`.
Do not add bindings before the underlying commands work.

## 7. Quality gates (current, must stay green)

- `npm run check` — format + lint + types clean (263 files)
- `npm test` — **228 passed / 60 files** (unit + profile-boot integration test)
- `npm run build` — OK (~775 kB bundle)
- `test/runtime-services.test.ts` boots the real DSH profile — the only honest check
  that runtime wrappers match reality

## 8. Suggested order of remaining work

1. Decide §2 (extension trust model) — highest leverage, blocks nothing else.
2. Delete or adopt the §4 dead code (one sitting; tests stay green).
3. If adopting HUD: wire `subagent-hud` to a `runtime.jobs()` poll in `ui-streaming`.
4. Startup UI only behind a design pass (it sets the tone for every launch).
5. Optional: model-warnings (Anthropic subscription notice + provider-count nudge) —
   small, self-contained, useful.

See `TODO.md` for the executable checklist.
