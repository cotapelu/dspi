# Evolution Roadmap (3–6 months)

Auto-maintained per AUTO-CONTINUE.md §18.3. Baseline: 2026-12-05.

## Current Trajectory

- Suite: 217 tests / 59 files, `npm run check` warning-free, build clean.
- Security: 34 → 27 audit advisories (19 removed in one dependency-hygiene pass);
  0 secrets in tracked files/history; signal ownership and fetch-wrapper scoping fixed.
- Bug findings from the last full-read audit: all 10 executed and closed.
- Coverage: not yet measurable (tooling decision pending) — the next measurable
  health-score input.

## Upcoming Refactors (priority order, effort in dev-days)

1. **[R] `ui-commands.ts` + `ui-panels.ts`** (~1–2d): aggregate cyclomatic 228/241;
   split the long slash-command chain and the panel openers behind a registry.
2. **[R] `tree-selector.ts`** (~1d): 1,455 lines; split TreeList (data) from the
   component and its help/label/search sub-views.
3. **[R] `runtime.ts`** (~1–2d): 1,657 lines; extract the fetch-lane wrapper and
   the provider-catalog bridge into their own modules.
4. **[R] dead-code activation** (no deletion without user sign-off): unmounted
   ofm-provider port (~5,760 lines: payload normalization, token-saver, SSE
   guard, OpenCode SDK lane) → mount the lanes when the free routes need
   robustness/cost-cutting; `config-selector.ts` (~996) → a real `/config`
   settings UI (replacing the text-only notice); `diff.ts` (157) → raw-diff
   renderer for tool output/approvals; `ui_before_refactor.ts` (~2,802) kept as
   pre-refactor reference. Held as a ~25% feature reserve per user policy
   (2026-12-06: unused code is kept and put to use, not removed).

## Infrastructure Evolution

- **Coverage gate**: install `@vitest/coverage-v8`, enforce ≥80% in `npm run check`.
- **Lockfile convergence**: retire `pnpm-lock.yaml` (CI is npm) or move CI to
  pnpm — one owner.
- **`@opencode/sdk` major** (when a fixed release line exists): closes the last
  27 advisories; requires migrating `ofm-opencode-sdk.ts` to the new client API.
- **Release automation**: tag + push flow (currently manual, awaiting sign-off)
  — `v0.2.43` is the next tag after the current unpushed batch.

## Debt Reduction Plan

- TODO/FIXME: already 0 in live src — hold the line (new TODOs need tickets).
- Keybinding contracts: keep the `getAppKeybindings()` invariant under test
  (done in cycle 4) so a future component cannot regress to the TUI manager.
- Signal/fetch global ownership: single-owner rule now documented in both
  modules; treat as a review checklist item for any new process-global.
