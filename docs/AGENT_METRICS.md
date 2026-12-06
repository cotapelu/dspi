# Agent Metrics

Auto-maintained per AUTO-CONTINUE.md §18.1. Every entry cites the commands that
produced it; nothing here is estimated except explicit `~` durations.

## [2026-12-05 ~17:00] Cycle 1 — Audit Backlog Execution (10 bugfixes)

- **Type**: Violation Fix
- **Priority**: 1 CRITICAL · 8 HIGH · 3 MEDIUM (from the deleted AUDIT.md, preserved in GOAL.md)
- **Duration**: ~40 min (8 commits)
- **Status**: ✅ Success
- **Test Delta**: +10 tests (201 → 211), 3 new test files
- **Security**: paid Kilo route recovered its Authorization header (was stripped by a URL-scoped fetch wrapper shared with the free lane)
- **Notes**: red-green per §7.6 — `formatAge` (`0h` for >1h sessions), `treeEntries` compaction tokens, and git-spawn error handling each had a failing test before the fix; boot tests `test/ofm-auth.test.ts` + `test/kilo-auth.test.ts` (real profile) prove the Kilo P0 fix did not break the free lane. `test/goal-hook.test.ts` de-flaked (timer → submit-settling).

## [2026-12-05 ~17:30] Cycle 2 — Dependency Security

- **Type**: Violation Fix (security)
- **Priority**: CRITICAL (5 critical / 14 high / 15 moderate audit findings)
- **Duration**: ~20 min
- **Status**: ✅ Success
- **Security**: 34 → 27 audit vulnerabilities. Three direct dependencies with zero imports anywhere (`@code-yeongyu/senpi`, `@earendil-works/pi-coding-agent`, `@oh-my-pi/pi-coding-agent`) carried 31 of the 34; removed (attribution stays in the README acknowledgments). `tar` patched via `npm audit fix`; `@opencode/sdk` 2.4.2 → 2.4.5.
- **Notes**: remaining 27 advisories are transitive-only under `@opencode/sdk`, "no fix without a major" — documented as accepted risk in GOAL.md (exploitability: none of those code paths execute inside the TUI). Secret scan (`npx secret-scanner scan`): 4 findings, all untracked/false-positive (`vendor/` is git-ignored; keyword hits on identifier names, not values).

## [2026-12-05 ~17:50] Cycle 3 — Read-only Discovery + Docs Sync

- **Type**: Proactive Analysis (§7.1.2) + Docs
- **Priority**: LOW
- **Duration**: ~8 min
- **Status**: ✅ Success
- **Test Delta**: +0 (no code change)
- **Notes**: complexity scan (`codebase.complexity`): `ui-commands.ts` 228 / `ui-panels.ts` 241 aggregate cyclomatic, `runtime.ts` 1,657 lines — all pre-existing, documented backlog, no new violations. Performance hunt: sync fs only on cold config paths. TODO/FIXME count: 0 in live src.

## [2026-12-05 ~18:05] Cycle 4 — Regression Test Hardening

- **Type**: Tests (§9 type T)
- **Priority**: MEDIUM
- **Duration**: ~12 min
- **Status**: ✅ Success
- **Test Delta**: +6 tests (211 → 217), 3 new test files
- **Notes**: red-verified against the pre-fix code (`git checkout f9dfa37 -- <files>`): the mid-turn `cycleModel` guard, the single credential probe, and the app-keybindings fold each fail before the fix and pass after. Two pi-tui facts pinned by tests: `getKeybindings()` has no app.* entries at all, and `matches()` consumes raw terminal sequences (CSI `\x1b[1;5D` = ctrl+left), not key names.

## Gate status

- `npm test`: 217/217 pass (58 files) at HEAD
- `npm run check`: warning-free
- `npm run build`: dist builds; `node dist/cli.mjs --version` OK
- Coverage: **not measurable** — `@vitest/coverage-v8` is not installed (§10.2 gate open; installing it is a user decision, recorded in GOAL.md)

## [2026-12-06 ~10:10] Cycle 5 — Docs Sync (test count)

- **Type**: Docs
- **Priority**: LOW
- **Duration**: ~15 min
- **Status**: ✅ Success
- **Test Delta**: +0 (no code change)
- **Notes**: AGENTS.md, GOAL.md, README.md stated "211 tests, 55 files"; verified suite is 217 tests / 58 files (npm test, 58 test files, all pass). Updated all 3 docs to "217 tests, 58 files". Pre-commit hook ran `vp fmt` + `vp lint` + `vp check` + `vp build` + `vp test --run` — all clean. Commit `cc0fea9` on `main`.
- **Rollback**: `git revert cc0fea9` restores "211 tests, 55 files".
