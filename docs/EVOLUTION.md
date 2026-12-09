# Evolution Roadmap (3-6 months)

## Current Trajectory

- Health: 248 tests green, `npm run check` clean (272 files). Cycle 1 recovered a fully broken render path rather than adding capability, so the measurable health score moved up mostly via "no longer shipping nothing".
- Key improvements needed: a profiler that can boot the real TUI (needs PTY), and honest naming of the existing benchmark.

## Upcoming Refactors

1. **`scripts/benchmark.mjs`** — replace the `--version` spawn with a PTY-driven launch so "Time to first frame" measures a frame. Effort: needs a PTY dependency (no `node-pty` in `package.json` today) or an instrumented in-process boot; the user has to approve adding a dependency (packages are not removed or swapped without approval).
2. **`dist/cli.mjs` headless boot** — a non-interactive mode that boots the DSH runtime (agents, tools, sandboxes) and exits would make runtime memory measurable without a terminal. Currently only `ask` comes close, and it needs credentials.
3. **Correct AGENTS.md's performance table** once (1) lands; remove or re-label the `~122 ms` row.

## Infrastructure Evolution

- Profiling: split pure parsing/formatting out of process orchestration (`scripts/lib/proc-rss.ts` is the pattern). Next: same treatment for the repeated-runs loop in `profile-memory.mjs`, which is still a 40-line inline `runCli`.
- Metrics logging: this file, `AGENT_METRICS.md` and `AGENT_PROFILE.md` are written by the agent; they are append-mostly and must not be hand-edited to look better than the cycle actually was.

## Debt Reduction Plan

- Measurement lies: 2 outstanding (see AGENT_PROFILE). Target: 0 before any performance claim is quoted in docs again.
- TODO/FIXME in `src/`: **0** (counted in Cycle 2 with `grep -rn "TODO|FIXME|XXX|HACK" src/`), so the “reduce TODOs ≥2/week” metric from §8.1 cannot be driven by `src/` — it has nothing to reduce. Do not invent TODO tickets to move this number.
- **Coverage is unmeasurable, not low**: `npm run test:cov` fails with `MISSING DEPENDENCY @vitest/coverage-v8`. `vite.config.ts` declares `coverage.provider: 'v8'` and `package.json` declares no vitest devDependencies. Gate 8/27 of §10.3 is dead until the dependency is added, which needs user approval (packages are not added without sign-off). Any coverage percentage quoted anywhere in this repo's docs is currently a guess.
- 46 `*Sync` call sites across 13 files in `src/` — **verified not a violation**: `eslint-plugin-lazydsh/rules/no-sync-io-in-async` flags sync I/O inside async contexts only, and `npm run check` is clean. They are startup config reads on purpose.
