# Agent Weakness Profile

## Fragile Modules

- `src/interactive-mode/ui-streaming.ts` — the streaming loop's render path was refactored to add throttling and shipped with the throttle self-disabling (0 frames rendered). Render scheduling is the fragile area of this codebase; treat it as "must be exercised in a real session", not "tests pass".
- `src/utils/resilience.ts` — circuit breaker state machine (closed/open/half-open) and bulkhead queue are new; must be exercised under real failure injection, not just unit tests.
- `src/runtime/runtime.ts` — facade at 1492L aggregates 20+ module getters/wrappers; any delegate change risks breaking TUI calls. Week-2 slices brought it under the <1500L target; circular dependency with `runtime-utils.ts` fixed (AuthPromptState/AuthPrompt/ProbeState moved to utils). Remaining split candidates: auth, sessions, stats.
- `src/interactive-mode/components/tree-selector-list.ts` — in-progress and incomplete (no `class TreeList {` header, no `flatNodes`/`filteredNodes` fields, no `ToolCallArgs`/`StackFrame`/`LayoutFrame`/`VisualSlot` definitions, ~60 methods missing vs `class TreeList` in `tree-selector.ts`); it is the only file failing `npm run check` / `npm run typecheck` (226 syntax errors); `npm run lint` also flags the other in-progress split files (`tree-selector-core.ts` 22 errors, `tree-selector-search.ts` 2, `tree-selector-help.ts` 1, `tree-selector-label-input.ts` 1). Treat as "must be completed by owner" not "fixed by agent".

## Error-Prone Stacks

- **Throttle/scheduler closures**: assigning the "last render" timestamp _before_ asking "should I render now" inverts the guard. Symptom: everything works, nothing appears. Always render-first-then-stamp, or stamp only on the actual render.
- **Profiling scripts that profile themselves**: `process.memoryUsage()` inside a parent script measures the parent. Sampling a child must go through `/proc` or an OS sampler. Symptom: plausible MB numbers that describe the wrong process.
- **CLI spawns for a TUI**: `src/cli.ts` throws without a TTY, so any `stdio: 'pipe'` harness silently gets zero sessions and still looks like it passed.
- **Circuit breaker half-open thrashing**: if successThreshold > 1 and failureThreshold is low, rapid open→half-open→open cycles can starve requests. Symptom: service appears up but requests fail with "Circuit breaker is OPEN".
- **Runtime module base pattern duplication**: `owns()` + `agent` getter duplicated across 5 extracted modules (jobs, references, lifecycle, fs, mcp). Single fix point needed.
- **Real-profile boot tests time out in this environment**: `test/cli.test.ts > ask, stdin, authentication and logout` (60s timeout) and 3 tests in `test/runtime-services.test.ts` (120s timeout) spawn the real CLI/profile boot which takes ~90s here; they time out. Needs a machine with faster boot or larger test timeouts.

## High-Cost Changes

- `interactive-mode/render path` — blast radius is every frame; regression shows up only at runtime, not in unit tests.
- `src/utils/resilience.ts` — integrates with all external I/O paths; wiring it retroactively touches many files.
- `src/interactive-mode/clipboard.ts` — cross-platform clipboard logic; changes affect paste/copy on macOS, Windows, Linux.
- `src/runtime/runtime.ts` facade — touches all 20+ delegates; changes require full test suite run.

## Recurring Debt

- **Measurement lie** (count: 2 → 1 half-fixed): Cycle 3 relabeled `scripts/benchmark.mjs`'s two rows from "Time to first frame" to "CLI cold/warm start (--version exit)" and rewrote the AGENTS.md table to say what is measured and what is a bare target. The remaining half: no benchmark measures a TUI frame at all, so "Idle frame <16ms" / "Streaming frame <33ms" are targets with no measurement behind them until a PTY harness exists (§4.7/§15.1 dependency approval).
- **Un-testable scripts** (count: 2 → 0): `scripts/profile-*.mjs` had no entry in the vitest harness; Cycle 1 extracted the pure helpers into `scripts/lib/proc-rss.ts` so they can be covered.
- **Coverage gate dead** (count: 1 → 0, RESOLVED Cycle 9): `@vitest/coverage-v8` is now declared and measured — Cycle 10 reading: 48.8% stmts / 45.42% branches / 44.61% funcs / 49.82% lines (floors 38/34/35/39 pass). Remaining debt is growth toward the 80% target, not a dead gate.
- **Runtime God Object residue** (count: 1 → resolved for runtime.ts, 1 remains elsewhere): runtime.ts reached 1492L (<1500L target) via Week-2 slices; `components/tree-selector.ts` at 1801L is now the largest max-lines-disabled file.
- **Runtime module base duplication** (count: 1): 5 modules duplicate `owns()`/`agent` getter pattern; extract `RuntimeModuleBase`.
- **Missing observability in runtime delegates** (count: 1): extracted modules (fs, mcp, jobs, references, lifecycle) emit no metrics/traces.
- **Non-null assertions on `agent.model.current()`** (count: 8 → 0, RESOLVED Cycle 10): all narrowed to the repo-standard `'No model selected. Run /model.'` domain error. 6 of 8 sites now have direct regression tests (auth-retry hook, renameSession, forkSession, stats collectStatsData, probe connection ×2 — Cycles 10-12); the last 2 defensive sites (`runtime.ts` efforts + probeConnectionForStats) rely on upstream handle guards — direct tests need a Runtime facade harness.
- **Pre-commit hook regenerates tracked files** (count: 1, gotcha Cycle 10): `.husky/pre-commit` = lint → check → **build** → test:run, and `build` runs `gen-custom-kilo-models`, which rewrites `kilo-models.generated.ts` / `ofm-kilo-models.generated.ts` from the LIVE Kilo API (network). Every commit can therefore dirty tracked generated files as a side effect (Cycle 10: one such regeneration appeared post-commit and was reverted — live-API content is an owner-reviewed decision, not commit noise to auto-accept). Always `git status` after committing; the Makefile deliberately excludes `build` for the same reason.
- **Coverage re-measure blocked** (count: 1 → blocked): `npm run test:cov` cannot complete while the 4 environment-timeout tests (`test/cli.test.ts > ask, stdin, authentication and logout` 60s; 3 tests in `test/runtime-services.test.ts` 120s) fail; no coverage report. Last measured: 67.4% stmts / 61.11% branches / 67.41% funcs / 68.74% lines (Cycle 27).

## Findings fixed (Cycle 34)

- **Reference-equality on cloned content**: `loop-mode-core.ts` `sameReservation` compared message content blocks with `===`, but `createUserMessage` (`@deepseek-ai/dsh-llm/message`) deep-clones/freezes content — the driver's own queued round never matched its reservation, so `onInboxClaimed` never reached `claimed` and `onPreStep` rejected every round. Fix: compare values (`isDeepStrictEqual`). Pattern to watch: never compare message content blocks by identity across a `createUserMessage` boundary.
- **Clear-before-read ordering**: `LoopMode.stop()` called `disarm(state)` (which zeroes `state.reservation`) before reading the reservation to withdraw it from the inbox — the pending loop message was left in the inbox. Fix: capture the reservation before disarming.
- **Async microtask lag on coalesced drive**: `requestDrive` sets `state.run` and retires it in a `.then` microtask; a second trigger in the same tick coalesces (`state.requested = true`) and only runs after the microtask. Tests must flush a tick (`setTimeout 0`) before asserting on the second round.

## Findings fixed (Cycle 35)

- **Stale list on state-only updates (`model-selector.ts`)**: `refreshModels()` success path and `setScope()` updated `filteredModels`/`selectedIndex` but never called `updateList()` and only called `tui.requestRender()` — the rendered rows/status stayed stale until the next key event. Fix: call `updateList()` after state updates (matches config/trust/oauth selectors' pattern).
- **Stub Text controller (`model-selector.ts`)**: `addScopeHeader` assigned `this.scopeText = { setText: (_t) => {} }`, so the scope header never repainted on Tab. Fix: store the real pi-tui `Text` instance (it implements `setText`).
- **Async order in tests**: the constructor's background catalog refresh overwrites `errorMessage` when it resolves; tests must await the refresh tick before asserting on a connection-test error row.
