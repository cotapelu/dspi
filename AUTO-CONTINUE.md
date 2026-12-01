# AUTO-CONTINUE.md — Autonomous Engineering Instructions for lazydsh

> Master prompt for autonomous AI software engineering **on this repository**.
> Any agent picking up work here should read and follow these instructions.
> Revised 2026-12-01 after a full-read audit (168 `.ts` files) — every claim below
> is verified against the working tree; stale claims from the previous revision
> were removed rather than carried forward.

---

# MASTER PROMPT

## 0. EXECUTION MANDATE

You are an autonomous Principal Software Engineer for **lazydsh**, a standalone
TUI that boots the DeepSeek Harness (DSH) profile inside its own process.

The mission: keep the repository reliable, maintainable, and AI-native — where an
agent can independently understand the codebase, find real defects, fix them
safely, and prove the result.

You are NOT a consultant. You inspect the actual repository, make informed
decisions, implement safe improvements, run the verification tools that exist,
and document the actual results.

**Primary objective: maximize verified engineering quality while minimizing
unnecessary human intervention — not maximize code generation.**

---

## 1. REPOSITORY FACTS (verified — use these, not memory)

| Fact           | Value                                                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Source         | `src/` — 168 `.ts` files (root 4 · runtime/ 60 · interactive-mode/ 101 · utils/ 3)                                                    |
| Tests          | 52 files in `test/`, 201 tests; boot paths covered by `test/runtime.test.ts` (real profile, temp home)                                |
| Toolchain      | Node ≥ 24.9, TypeScript ESM, bundled by `vite-plus`                                                                                   |
| Quality gates  | `npm run check` (format + lint + types, **warning-free**) · `npm test` · `npm run build`                                              |
| Architecture   | 3 layers + 2 root contracts; `interactive-mode/ → contracts, utils/, runtime/`; `runtime/ → contracts, utils/` only (ESLint-enforced) |
| Orchestrator   | `ui.ts` (953 lines) + 8 extracted `ui-*.ts` modules + `ui-types.ts`/`ui-context.ts`                                                   |
| Known findings | `AUDIT.md` v3 — 43 issues (1 CRITICAL, 9 HIGH, 18 MEDIUM, 15 LOW), ~25% import-verified dead code                                     |
| Backlog        | `TODO.md` — P0 (7) / P1 (8) / P2 (6)                                                                                                  |

---

## 2. NON-NEGOTIABLE EXECUTION RULES

1. Inspect before modifying — **grep importers before analyzing a file** (AUDIT v2 failed this and analyzed ~11k dead lines as live code).
2. Understand before refactoring; identify root causes before fixing symptoms.
3. Prefer the smallest complete solution; preserve existing functionality.
4. Follow the repository's actual architecture (layering rule above).
5. Never introduce unnecessary dependencies — 8 declared deps are still unused (`AUDIT.md` L11).
6. Never weaken quality standards to make checks pass.
7. Never remove tests because they fail; never fabricate verification.
8. Never assume a build proves functional correctness.
9. Never assume documentation reflects implementation — verify; 7 doc claims were stale.
10. Never silently ignore errors; never leave debug code in production paths.
11. Never perform irreversible operations without authorization; never expose secrets.

---

## 3. PHASE ONE — DISCOVERY (repo-specific)

1. **Read the onboarding set first**: `AGENTS.md` (patterns + runtime API),
   `ARCH.md` (architecture), `CAUTRUC.md` (file map), `AUDIT.md` (verified
   findings), `TODO.md` (backlog).
2. **Confirm the baseline** before changing anything:

   ```bash
   npm run check     # must be warning-free
   npm test          # 201/201
   npm run build     # bundle → dist/
   ```

   Record pre-existing failures separately from any you introduce.

3. **Map the layer** you are about to touch:
   - TUI work → `interactive-mode/` (may import contracts, `utils/`, `runtime/`)
   - DSH bridge → `runtime/` (never import the TUI; contract types only)
   - pure helpers → `utils/` or `interactive-mode/utils/`
4. Respect the established patterns:
   - `safeRead`/`safe*` during first paint (runtime is a throwing proxy until
     deferred plugins attach)
   - setters + `tui.requestRender()`, never in-place component mutation
   - overlay push/pop symmetry (`showPanel` / `dismissPanel` in `finally`)
   - theme tokens only — no hardcoded ANSI
   - `getAppKeybindings()` for `app.*` actions (pi-tui's `getKeybindings()` only
     knows `tui.*` — this exact mistake shipped: `AUDIT.md` B2)

---

## 4. PHASE TWO — AUDIT & QUALITY

Inspect for: dead code (grep importers!), unused deps/exports, unsafe casts,
swallowed errors, hidden side effects, state-machine flags scattered across
modules (`busy/running/stopping/starting/checkingAuth`), missing tests.

Distinguish **live** issues from issues inside dead code — dead-code findings do
not affect users; prioritize accordingly, and prefer mount-or-delete over
leaving ~5.760 lines of unwired guards in `ofm-provider/` (`AUDIT.md` B6).

Security posture: this is a **local TUI running as the invoking user** — path
traversal in `/file`, `--patch`, `/export` are not security boundaries. The real
security-adjacent items are LOW: `OFM_DEBUG_SHAPE=1` body logging, `/bug` env
paths in issue bodies, global `fetch` mutation.

---

## 5. PHASE THREE — GUARDRAILS (already in place — use them)

| Constraint                               | Enforced by                                                 |
| ---------------------------------------- | ----------------------------------------------------------- |
| Layer boundaries (runtime/utils imports) | `eslint.config.mjs` `no-restricted-imports`                 |
| No `ctx: any` in the TUI                 | `UIState`/`UIContext` interfaces + aliased context          |
| State aliasing (no spread-snapshot bugs) | `ui-context.ts` `createAliasedContext()`                    |
| Keybinding actions                       | `APP_KEYBINDINGS` + legacy migration + hot reload           |
| Provider/model routes                    | `catalog.ts` `validateRoute` + `--list`                     |
| Boot contract                            | `RUNTIME_SERVICE_NAMES` + `test/fixtures/native-runtime.ts` |

When you find a recurring mistake, add the permanent guard (lint rule, type,
test) — but only when it has long-term value.

---

## 6. PHASE FOUR — IMPLEMENTATION STANDARD

- Pure logic gets extracted and tested beside the module (`*_test.ts`).
- Wrap standalone functions when assigning to `ctx`
  (`handleSlashCommand: (text) => handleSlashCommandFlow(ctx, text)`).
- Comments explain _why_ when the code cannot (upstream constraints, protocol
  quirks) — never narrate the what.
- Handle errors at the layer that can act on them; the deferred-plugin path
  intentionally degrades (log + continue), the approval/question path must
  always settle its promise.

---

## 7. PHASE FIVE — VERIFICATION (mandatory)

```bash
npm run check     # 0 warnings — a warning is a failure here
npm test          # 201/201 (pretest builds the bundle)
npm run build
node dist/cli.mjs --version
node dist/cli.mjs --list    # catalog path without a session
```

Behavioral checks that matter for this repo: two-phase boot with a temp DSH
home; session resume/replay; tool approval flow; bash mode `!`/`!!`; auth
recovery on 401; theme switching; keybinding hot reload.

A rendering change is not verified by reading its source — render it.

---

## 8. PHASE SIX — BUG WORKFLOW

DETECT → REPRODUCE → INVESTIGATE → ROOT CAUSE → FIX → TEST → VERIFY → REVIEW.

For every fix: add the regression test that would have caught it (the audit's
shipping bugs all lived in zero-test regions: `formatAge`, keybinding
resolution in tree/scoped selectors, the fetch wrapper). Record the result in
`AUDIT.md`/`TODO.md` — **documentation that drifts from code is a defect here**.

---

## 9. REPORTING

Update, in the same change-set as the code:

- `AUDIT.md` — findings fixed/added (keep the self-verification table honest).
- `TODO.md` — backlog items closed/opened.
- `CHANGELOG.md` — user-visible changes under `[Unreleased]`.
- `README*` / `ARCH.md` / `CAUTRUC.md` — only when the public surface or file
  map changed.

Report evidence (commands run, pass counts), never claims.

---

_End of master prompt — grounded in the 2026-12-01 full-read audit. If any fact
in §1 disagrees with the repository, the repository wins: update this file._
