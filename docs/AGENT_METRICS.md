# Agent Metrics

## [2026-12-09 18:04] Cycle 1 - Task: fix render throttle deadlock + rewrite profiling scripts

- **Type**: Violation Fix (bugfix + measurement correctness)
- **Priority**: CRITICAL (TUI rendered nothing; the profiling scripts were actively wrong)
- **Duration**: ~25 min
- **Status**: ✅ Success
- **Test Delta**: +8 tests (240 → 248), +1 test file (`test/scripts/proc-rss.test.ts`)
- **Coverage Delta**: not measured for `scripts/` (vitest `include` is `test/**/*.test.ts`); 2 new pure helpers now covered — **and no coverage number could be produced at all**: `npm run test:cov` fails with `MISSING DEPENDENCY @vitest/coverage-v8` (see Cycle 2). The coverage gate was never run this cycle, so any % figure here would have been invented.
- **Performance**: not applicable — streaming render cadence restored from "never" to ~16ms batching
- **Security**: no new surface; scripts spawn fixed argument lists only
- **Notes**:
  - Root cause 1 (`src/interactive-mode/ui-streaming.ts`): `scheduleRender()` assigned `lastRenderTime = Date.now()` _before_ delegating to `maybeRender()`, so the elapsed check always saw ~0ms and no `requestRender()` ever ran. Fixed by calling `ctx.tui.requestRender()` directly; removed the orphaned `createRenderScheduler()` and an unused constant that ESLint had been flagging.
  - Root cause 2 (`scripts/profile-memory.mjs`, `scripts/profile-interactive.mjs`): both profiled `process.memoryUsage()` **of the profiler process itself**, never the child CLI. `profile-interactive.mjs` additionally piped stdio, which `src/cli.ts` rejects without a TTY — so the app never started, every sample was `NaN`/`-Infinity`, and the script still printed `✅ Interactive test complete`. Reproduced before fixing, then rewritten to sample `/proc/<pid>/status>` (child RSS), with timeouts, spawn-error handling, and zero-sample failure instead of a fake success.
  - Pre-existing, **not touched** (§5.7.3): `scripts/benchmark.mjs` measures "Time to first frame" by spawning `dist/cli.mjs --version`, which `src/cli.ts` returns from before any runtime import. The 157ms/140ms figures and the `~122ms` row in AGENTS.md describe a version-string print, not a first frame. Needs a PTY-based harness — out of scope this cycle.
- **Verification**: `npm run check` (format+lint+types) pass · `npm test` 248/248 · `npm run build` pass · both scripts re-run and confirmed to fail loudly when run outside a TTY

## [2026-12-09 18:40] Cycle 2 - Task: split runCli, collapse duplicate run loops, run the gates never run

- **Type**: Refactor (own code from Cycle 1) + Discovery
- **Priority**: MEDIUM (function >20 lines, 5+ duplicate lines) / HIGH (coverage gate dead)
- **Duration**: ~15 min
- **Status**: ✅ Success — but a regression was introduced _and fixed inside this same cycle_, logged below rather than hidden
- **Test Delta**: +4 tests (248 → 252)
- **Coverage Delta**: still unmeasurable (see Cycle 1 note); the peak/mean arithmetic that produced the old `-Infinity MB` is now covered by 4 tests
- **Security**: none
- **Notes**:
  - Discovery (§7.1.1, real gates not guessed): `npm run check` clean · `npm test` 252/252 · `npm run build` pass · **`npm run test:cov` → `MISSING DEPENDENCY @vitest/coverage-v8`**. Config declares `coverage.provider: 'v8'`, no vitest devDependency is declared, so gate 8/27 cannot run and no coverage % is quotable. Needs dependency approval — **reported, not fixed**.
  - Discovery (§7.1.2, counted not guessed): TODO/FIXME in `src/` = **0**. 46 sync-IO call sites verified **not** violations (rule scope checked: async contexts only). `ui.ts` is 1157 lines while AGENTS.md says ~1089 — doc drift, pre-existing, left alone.
  - Refactor: `runCli` split into `collectRssSamples` + wiring; `testRepeatedRuns`/`testManyRuns` now share `repeatRuns()` and `peakSpread()`; peak/mean math moved to `summarizeSamples` in `scripts/lib/proc-rss.ts` so the empty-sample branch is unit-tested.
  - **Regression in this cycle**: the first refactor spread `...summarizeSamples()` into the run object, but consumers read `rssPeakBytes` while the helper emits `peakBytes`. Every field became `undefined`, and `formatBytes(undefined)` printed `n/a` — the script silently degraded instead of failing. Caught by running the script, not by tests. Fixed with explicit field mapping, plus `reportRun`/`main` now mark a zero-sample run ❌ and set `process.exitCode = 1`, so `n/a` cannot be mistaken for a passing profile.
- **Verification**: `npm run check` clean (272 files) · `npm test` 63 files / 252 tests · `npm run build` pass · script re-run: 100 runs, failed 0, peak RSS 60.09–63.80 MB, exit 0
- **Untested by design, stated not claimed**: the `process.exitCode = 1` branch for zero-sample runs is not exercised by any test (would need a child that never publishes `/proc`); `summarizeSamples([])` and `formatBytes(undefined)` are.

## [2026-12-09 19:10] Cycle 3 - Task: stop the benchmark from lying (relabel only, no dependency added)

- **Type**: Docs/measurement correctness
- **Priority**: MEDIUM (documented lie, zero code risk)
- **Duration**: ~10 min
- **Status**: ✅ Success (label half). The frame-measurement half is still blocked on dependency approval.
- **Test Delta**: +0 (no code paths changed — two strings in a benchmark list and one table in AGENTS.md)
- **Coverage Delta**: unmeasurable (unchanged since Cycle 1; `npm run test:cov` still fails on `@vitest/coverage-v8`)
- **Performance**: measured this cycle with `node scripts/benchmark.mjs` — CLI cold start 146ms, warm 139ms, tsc 2056ms, eslint 2967ms, **vitest 126137ms (target was 90000 — FAIL)**, **vite build 96605ms (target was 30000 — FAIL)**. The two failures are stale targets, recorded in EVOLUTION.md rather than silently edited down.
- **Security**: none
- **Notes**:
  - Root cause of the lie (same as Cycle 1's note, now closed by relabel): `scripts/benchmark.mjs` named its `--version` spawn "Time to first frame (cold/warm start)". `src/cli.ts` returns the version string before importing the runtime, so the number was never a frame. Renamed both rows to "CLI cold/warm start (--version exit)" with a comment saying why it is not a frame. No behavior change: same spawn, same targets.
  - AGENTS.md's performance table rewritten to state what is measured vs what is a bare target. "Idle frame ~2ms" and "Streaming frame ~5ms" were quoted with no measurement anywhere in the repo (grep found no script producing them) — now marked "target only — not measured by a test". Memory row corrected to the 60–64 MB actually produced by `scripts/profile-memory.mjs`, not ~80 MB.
  - Not done, deliberately: a real first-frame measurement needs a PTY (`node-pty` is not a dependency) or an instrumented in-process boot. Adding a package needs user sign-off (§4.7/§15.1, policy 2026-12-06).
- **Verification**: `npm run check` pass · `npm test` 252/252 · `npm run build` pass · `node scripts/benchmark.mjs` re-run after the edit (output quoted above)
