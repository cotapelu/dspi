# Evolution Roadmap (3-6 months)

## Current Trajectory

- Health: 932 tests green (926 pre-Cycle-10 + 6 regression tests), `npm run check` clean. Coverage measured: 48.8% stmts / 45.42% branches / 44.61% funcs / 49.82% lines. Cycle 10 applied the AUTO-CONTINUE.md master command: discovery cycle re-verified, 8 `current()!` assertions narrowed, observeHistogram recursion guard added, governance docs re-synced. Security gate still red: 36 new moderate+ advisories triaged, awaiting owner decision (baseline vs framework upgrade wave).
- Key improvements needed: coverage growth toward 80%, resolve audit findings (M2/M3, L1-L2), PTY-based profiler for real TUI frame measurement, wire resilience utilities into external I/O paths, security ratchet decision (vite-plus upgrade + baseline for framework-pinned advisories).

## Upcoming Refactors

1. **Runtime layer: resolve audit findings** — M1 mostly closed (runtime.ts 1685 → 1492L, under the <1500L target; tree-selector.ts 1801L remains). Remaining: M3 input validation guards on delegates (30 min), M2 extract `RuntimeModuleBase` for owns()/agent duplication (1 hr), L2 add observability hooks to extracted modules (2 hr), L1 standardize error codes (30 min). Target: self-score ≥90 on re-audit.
2. **`scripts/benchmark.mjs` frame measurement** — the rows are now honestly named ("CLI cold/warm start (--version exit)"), but nothing measures a TUI frame. A PTY-driven launch or an instrumented in-process boot would close it. Effort: needs a PTY dependency (no `node-pty` in `package.json` today); adding one needs user approval (packages are not added without sign-off).
3. **`dist/cli.mjs` headless boot** — a non-interactive mode that boots the DSH runtime (agents, tools, sandboxes) and exits would make runtime memory measurable without a terminal. Currently only `ask` comes close, and it needs credentials.
4. **Re-tune the two failing bench targets** — Cycle 3 measured Vitest at 126s (target 90s) and Vite build at 96s (target 30s). The targets are stale, not the code; changing a target to turn a red green needs an explicit decision, so it is recorded here rather than silently edited.
5. **Wire resilience utilities into remaining external I/O** — `bash-execution.ts` (runBash), `ui-streaming.ts` (executeTurn), custom providers (`bun-fetch.ts`, `opencode-sdk.ts`, `opencode-o2a.ts`). Current external I/O lacks timeouts (audit finding: 71 HIGH). Effort: moderate, touches 6-8 files.
6. **Integrate logger/health/metrics into TUI runtime** — structured JSON logging at turn boundaries, health endpoint exposure, Prometheus metrics scraping. Effort: low, touches `ui.ts`, `ui-lifecycle.ts`, `tui-console.ts`.
7. **Further runtime.ts splits** — auth (807L), sessions (327L), run (503L), stats (260L) are candidates for extraction. Target: runtime.ts <1500L.

## Infrastructure Evolution

- Profiling: split pure parsing/formatting out of process orchestration (`scripts/lib/proc-rss.ts` is the pattern). Next: same treatment for the repeated-runs loop in `profile-memory.mjs`, which is still a 40-line inline `runCli`.
- Metrics logging: this file, `AGENT_METRICS.md` and `AGENT_PROFILE.md` are written by the agent; they are append-mostly and must not be hand-edited to look better than the cycle actually was.
- Observability: structured JSON logging (`logger.ts`), health endpoints (`health.ts`), Prometheus metrics (`metrics.ts`) now available; next step is integrating them into the TUI runtime (startup, turn boundaries, errors) AND runtime delegates (fs, mcp, jobs, references, lifecycle).

## Debt Reduction Plan

- Measurement lies: 1 outstanding (no real frame measurement; see AGENT_PROFILE). Target: 0 before any performance claim is quoted in docs again.
- TODO/FIXME in `src/`: **0** (counted in Cycle 2 with `grep -rn "TODO|FIXME|XXX|HACK" src/`), so the "reduce TODOs ≥2/week" metric from §8.1 cannot be driven by `src/` — it has nothing to reduce. Do not invent TODO tickets to move this number.
- Dead code reduced: `vibe-mode.ts` (151L) and `loop-mode.ts` (260L) deleted in Cycle 4. Remaining ~2,200 lines catalogued in TODO.md Phase 7 (startup UI set, auth dialogs ×5, dead components, etc.). Cycle 27 removed the whole `src/runtime/custom-providers/ofm-provider/` tree + its 6 test files (80 tests, −3288 lines) — zero src consumers; kept the `ofm-kilo` lane.
- Runtime God Object residue: runtime.ts at 1492L — <1500L target MET (Week-2 slices); remaining split candidates: auth, sessions, stats. tree-selector.ts (1801L) is the next God Object candidate.
- Runtime module base duplication: 5 modules duplicate `owns()`/`agent` getter; extract `RuntimeModuleBase`.
- Missing observability in runtime delegates: extracted modules emit no metrics/traces.
- **Coverage: measured, growing, still below target**: `@vitest/coverage-v8` is declared and the gate runs (Cycle 9 fixed the dead dependency). Cycle 10 reading: 48.8% stmts / 45.42% branches / 44.61% funcs / 49.82% lines vs floors 38/34/35/39 (pass) and the 80% target (gap). Lowest-covered live areas after Cycle 20 slices: session-selector (0.4%), ui-runtime (0%), ui-lifecycle (8.82%), clipboard (11.6%), pref-panels onSelect callbacks (48.91%) — Cycles 11-20 closed 20 modules: runtime-stats (6.1→86.3), runtime-fs (4.2→100), dsh-boot (7.0→77.5), runtime-goals (6.7→100), commands-jobs (8.6→97.1), runtime-shell (12.5→100), runtime-hooks (28.6→100), commands-auth (22.7→100), ui-event-rows (3.0→98.5), header (12.9→100), model-picker (0→69.2), commands-reads (37.0→92.6), commands-modes (53.7→97.6), ui-gndsp (24→96), config-panels (24.1→96.3), pref-panels (20.7→48.9), keybindings (31.1→83.6), tui-renderer (14.6→92.7), panel-stack (2.9→100). Overall stmts: 54.5%, branches: 50.21%, tests: 1162.
- **Security ratchet red** (Cycle 10 triage): 36 new moderate+ advisories across 8 packages. vite-plus (5 HIGH, direct devDep, fix available) is the one actionable upgrade; tar/domutils/minimatch/ws/glob are pinned transitive framework deps (dsh-base, @opencode/*, pi-coding-agent, oh-my-pi) with no fix available — baseline-with-reason vs framework-upgrade-wave (S-1b) is an owner decision. js-yaml + @isaacs/nonrecursive-glob-match have fixes but only through framework chains.
- 46 `*Sync` call sites across 13 files in `src/` — **verified not a violation**: `eslint-plugin-dspi/rules/no-sync-io-in-async` flags sync I/O inside async contexts only, and `npm run check` is clean. They are startup config reads on purpose.
- Circuit breaker half-open thrashing risk: new resilience utilities need failure-injection testing before production reliance.
