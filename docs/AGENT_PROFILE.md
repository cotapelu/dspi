# Agent Weakness Profile

Auto-maintained per AUTO-CONTINUE.md §18.2. Each entry was hit or observed
during the 2026-12-05 sessions on this repository.

## Fragile Modules

- `src/interactive-mode/components/tree-selector.ts` (1,455 lines, 5 classes): keybindings must resolve through `getAppKeybindings()`; two of its input paths used pi-tui's TUI-only manager and silently died. Aggregate cyclomatic complexity is high — the file is on the documented refactor backlog, not yet split.
- `src/interactive-mode/ui-commands.ts` / `ui-panels.ts`: highest aggregate cyclomatic complexity in the live tree (228 / 241). The duplicated credential probe (fixed) lived exactly in the seam between these two modules — future extractions here must keep exactly one owner per side effect.
- `src/runtime/runtime.ts` (1,657 lines): owns a process-global fetch wrapper; its last bug was scoping (URL-based instead of provider-based). Any future global side effect here needs a boot-test guard.
- `test/goal-hook.test.ts`: timing-sensitive integration test (boots a real profile); its wall-clock premise was flaky under parallel load. De-flaked by driving the flag from the submit settling.

## Error-Prone Stacks

- **pi-tui keybindings**: `getKeybindings()` (TUI-only) vs `getAppKeybindings()` (app actions). `matches()` consumes raw terminal sequences, not key names — test code must encode CSI sequences (`\x1b[1;5D`), and `getKeys()` output is names. The app-keybinding augmentation lives in `keybindings.ts` via `declare module`.
- **Cordis signal ownership**: process SIGINT/SIGTERM must have exactly one owner per launch mode (boot layer for non-interactive, TUI for interactive); two owners race a `process.exit()` watchdog against terminal restore.
- **vitest module mocking**: `vi.mock('node:child_process', async () => ...)` works; a synchronous factory cannot reference top-level imports. Child-process error paths are testable this way (`EventEmitter` fake with a microtask `error` emit).
- **npm advisory churn**: `npm audit fix` can raise the _displayed_ critical count while actually patching (cross-spawn 7.0.0 → 7.1.0 moved into a newly published advisory range). Always read the advisory, not just the counts.

## High-Cost Changes

- `ui.ts` extraction surface (986 lines, 8 extracted modules): every extraction needs the `ctx`-contract tests in `test/ui-ctx.test.ts` updated — a missing member is a runtime TypeError, not a type error.
- Dependency majors: `@opencode/sdk` (27 remaining advisories) and any dsh-* bump (`0.2.2-rc.4` pinned across ~50 packages) are coordinated upgrades — one PR, full-suite verification, never mid-session.

## Recurring Debt

- Dead code ~25% of `src/` (unmounted ofm-provider port ~5,760 lines, `ui_before_refactor.ts` ~2,802, `config-selector.ts` 996): import-verified, removal still awaiting a user decision.
- `pnpm-lock.yaml` stale next to `package-lock.json` (CI uses npm).
- No coverage measurement (`@vitest/coverage-v8` absent).
