# Agent Weakness Profile

## Fragile Modules

- `src/interactive-mode/ui-streaming.ts` — the streaming loop's render path was refactored to add throttling and shipped with the throttle self-disabling (0 frames rendered). Render scheduling is the fragile area of this codebase; treat it as "must be exercised in a real session", not "tests pass".
- `src/utils/resilience.ts` — circuit breaker state machine (closed/open/half-open) and bulkhead queue are new; must be exercised under real failure injection, not just unit tests.
- `src/runtime/runtime.ts` — facade at 1933L aggregates 20+ module getters/wrappers; any delegate change risks breaking TUI calls. God Object residue after extract; circular dependency with `runtime-utils.ts` fixed (AuthPromptState/AuthPrompt/ProbeState moved to utils). Target <1500L with further splits (auth, sessions, run, stats).

## Error-Prone Stacks

- **Throttle/scheduler closures**: assigning the "last render" timestamp _before_ asking "should I render now" inverts the guard. Symptom: everything works, nothing appears. Always render-first-then-stamp, or stamp only on the actual render.
- **Profiling scripts that profile themselves**: `process.memoryUsage()` inside a parent script measures the parent. Sampling a child must go through `/proc` or an OS sampler. Symptom: plausible MB numbers that describe the wrong process.
- **CLI spawns for a TUI**: `src/cli.ts` throws without a TTY, so any `stdio: 'pipe'` harness silently gets zero sessions and still looks like it passed.
- **Circuit breaker half-open thrashing**: if successThreshold > 1 and failureThreshold is low, rapid open→half-open→open cycles can starve requests. Symptom: service appears up but requests fail with "Circuit breaker is OPEN".
- **Runtime module base pattern duplication**: `owns()` + `agent` getter duplicated across 5 extracted modules (jobs, references, lifecycle, fs, mcp). Single fix point needed.

## High-Cost Changes

- `interactive-mode/render path` — blast radius is every frame; regression shows up only at runtime, not in unit tests.
- `src/utils/resilience.ts` — integrates with all external I/O paths; wiring it retroactively touches many files.
- `src/interactive-mode/clipboard.ts` — cross-platform clipboard logic; changes affect paste/copy on macOS, Windows, Linux.
- `src/runtime/runtime.ts` facade — touches all 20+ delegates; changes require full test suite run.

## Recurring Debt

- **Measurement lie** (count: 2 → 1 half-fixed): Cycle 3 relabeled `scripts/benchmark.mjs`'s two rows from "Time to first frame" to "CLI cold/warm start (--version exit)" and rewrote the AGENTS.md table to say what is measured and what is a bare target. The remaining half: no benchmark measures a TUI frame at all, so "Idle frame <16ms" / "Streaming frame <33ms" are targets with no measurement behind them until a PTY harness exists (§4.7/§15.1 dependency approval).
- **Un-testable scripts** (count: 2 → 0): `scripts/profile-*.mjs` had no entry in the vitest harness; Cycle 1 extracted the pure helpers into `scripts/lib/proc-rss.ts` so they can be covered.
- **Coverage gate dead** (count: 1): `npm run test:cov` fails with `MISSING DEPENDENCY @vitest/coverage-v8`. Any coverage % quoted in docs is a guess until dependency approved.
- **Runtime God Object residue** (count: 1): runtime.ts at 1886L still aggregates facade; target <1500L with further splits (auth, sessions, run, stats).
- **Runtime module base duplication** (count: 1): 5 modules duplicate `owns()`/`agent` getter pattern; extract `RuntimeModuleBase`.
- **Missing observability in runtime delegates** (count: 1): extracted modules (fs, mcp, jobs, references, lifecycle) emit no metrics/traces.
