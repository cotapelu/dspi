# AUDIT.md — dspi audit record

**Version**: v4 (rewritten 2026-12-14)
**Method**: every claim below was re-verified against the working tree on
2026-12-14 by reading the cited file — nothing is inherited without evidence.
Findings follow the format: Severity · Location · Exploit · Impact · Root
Cause · Fix · Test Case · Priority. DREAD is scored per finding; ≥7 means fix
immediately.

**Measured gate on this tree** (see `TODO.md` for the command list):

| Gate            | Result                                               |
| --------------- | ---------------------------------------------------- |
| `npm run check` | clean — 324 files formatted, 276 linted/type-checked |
| `npm test`      | 408 passed / 74 files, 0 failed                      |
| `npm run build` | 36 chunks, 858.55 kB, 0 warnings                     |

Supersedes: v3 (its "P0 correctness" list and "M" numbering are re-verified
below — most entries no longer reproduce).

---

## 1. Findings closed since v3 (verified fixed)

Each entry names the code that closed it and the test or comment that keeps
it closed. These are why the v3 P0 list is gone.

### C-1 — Paid-Kilo route "drops its Authorization header" — **no longer reproduces**

- **Location**: `src/runtime/custom-providers/kilo-config.ts` (paid route,
  `apiKeyEnv: KILO_API_KEY_ENV`, resolved per request), `ofm-provider/kilo.ts`
  (free pool).
- **Verified**: the paid route declares its credential through the standard
  per-request env reference; the only header-stripping in the tree is the
  free pool's, and it is deliberate and documented (`kilo.ts:76-98` — Kilo's
  free slice answers only a genuinely credential-less request; a placeholder
  token is a 401).
- **Test**: `test/kilo-auth.test.ts`, `test/ofm-auth.test.ts` boot the route.

### C-2 — Session-selector keybindings dead (`getKeybindings()` vs `getAppKeybindings()`)

- **Verified**: `session-selector.ts:27` imports `getAppKeybindings` and uses
  it at `:427`; `TreeSelectorComponent` likewise.
- **Test**: `test/tree-selector-keybindings.test.ts` pins the exact regression
  (pi-tui's `getKeybindings()` must answer empty for `app.tree.*`; the app
  manager must carry the keys).

### C-3 — `formatAge()` shows `0h`

- **Verified**: `session-selector.ts:59` renders age in its own unit.
- **Test**: `test/session-selector.test.ts` asserts `now / 5m / 1h / 23h / 1d /
  1w` including the future-clamped case.

### C-4 — Footer git spawn has no error handler

- **Verified**: `footer-data-provider.ts:89` handles `error` (ENOENT / refused
  spawn) and degrades to "branch went away" with the reasoning in a comment.

### C-5 — Duplicate credential probe per prompt

- **Verified**: the auth probe runs exactly once, in
  `ui-streaming.ts:291`; `ui-commands.ts:115-118` carries the comment recording
  the removal ("every keystroke of Enter cost two credential probes").
- **Test**: `test/credential-probe.test.ts`.

### C-6 — Prompt text dropped after a failed boot

- **Verified**: `ui-commands.ts:102-113` retries the pending startup
  connection and then re-submits the exact prompt
  (`ctx.editor.onSubmit?.(trimmed)`); the login-blocked path restores the
  draft from `blockedPrompt` (`auth-flow.ts:117-121`).

### C-7 — "Auto (follow terminal)" theme row was a stub — **fixed 2026-12-14**

- **Was**: `ui-lifecycle.ts` skip-setup wrote `SYSTEM_THEME`, but `initTheme`
  mapped any non-`'light'` name to the dark palette, so the setting said
  "follow the terminal" and the UI rendered dark regardless.
- **Now**: `resolveTerminalScheme()` (`theme/theme.ts`) reads the OSC 11
  background luminance; `ThemeController.applyTerminalScheme()` queries via
  `tui.queryTerminalColors` and applies without persisting, so `'system'`
  survives restarts; `ui.ts` re-resolves on boot and on every terminal scheme
  change.
- **Test**: `test/theme-system.test.ts` (6 tests).

### C-8 — Dead code / build noise — **dispositioned 2026-12-14**

- Phase 7 (`c86e8ec`): 15 zero-importer files deleted (~2,300 lines), every
  deletion grep-verified across `src/`, `test/`, `packages/`, `scripts/`.
- `1ba2a62`: the 4 `INEFFECTIVE_DYNAMIC_IMPORT` warnings removed (chunks
  40 → 36).

---

## 2. Open findings

### F-1 — `/share` returns a placeholder URL — Severity: LOW (DREAD 3)

- **Location**: `src/interactive-mode/session-share.ts:16-20`.
- **Exploit / Impact**: the command reports a link under `share.dspi.dev`
  that resolves to no service; a user who shares a session with a colleague
  sends a dead link and may believe the content was uploaded.
- **Root Cause**: the upload half of the feature was never written; the
  stub comments say so.
- **Fix**: either implement the upload (server-side, with an unguessable id
  and an explicit expiry) or make the command say "not available" instead of
  printing a URL. No half-state.
- **Test Case**: `/share` output matches the chosen behavior (real service
  round-trip, or an explicit refusal row).
- **Priority**: P2.

### F-2 — `/config` lists namespaces only — Severity: LOW (DREAD 2)

- **Location**: `src/interactive-mode/ui-panels.ts:580-616`
  (`openConfigSelector`).
- **Impact**: selecting a namespace prints "edit it in your profile's patch
  file (cordis.patch.yml)" — the panel is a directory, not an editor, which
  the README now states plainly.
- **Fix**: either list values per namespace with edit support, or keep the
  directory behavior and stop calling it a selector. Product decision.
- **Priority**: P3.

### F-3 — `/tree` is display-only — Severity: LOW (DREAD 2)

- **Location**: `src/interactive-mode/ui-panels.ts:623+` — the component's
  own header comment says "Selecting a row prints the entry id".
- **Fix**: add jump-to-entry and fork-from-entry actions behind the existing
  `app.tree.*` keybindings once DSH exposes a session-branch API.
- **Priority**: P3.

### F-4 — `/scoped-models` session-only, not wired to cycling — Severity: LOW (DREAD 2)

- **Location**: `src/interactive-mode/components/scoped-models-selector.ts`
  (persists on Ctrl+S; scope changes do not feed the model-cycle action).
- **Priority**: P3.

### F-5 — Theme creator UI missing; user-theme directory documented, not implemented

- **Location**: `AGENTS.md` (configuration table), `theme/theme.ts` (two
  built-in palettes; `readThemeSetting` accepts any name the file carries,
  but no dir scan exists).
- **Fix**: implement `~/.config/dspi/themes/<name>.json` loading or drop the
  documentation row.
- **Priority**: P3.

---

## 3. v3 web-shape recommendations — disposition (verified 2026-12-14)

v3 recommended web-API machinery. Each item was checked against the tree:
the shared implementations already exist in `src/utils/` (with tests), and
none of them needs an HTTP surface in a single-user TUI.

| v3 recommendation                     | Disposition                                                                                                                                                                                                                 |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix `INEFFECTIVE_DYNAMIC_IMPORT`      | **Done** (`1ba2a62`) — the four modules converted to static imports; 0 warnings measured                                                                                                                                    |
| Create `AUDIT.md`                     | **Done** — this file (v3's own item #1 referred to itself)                                                                                                                                                                  |
| Structured JSON logging + correlation | **Exists**: `src/utils/logger.ts` — JSON lines (`logger.ts:120`), `correlationId` propagation (`withCorrelationId`/`withCorrelationIdAsync`)                                                                                |
| `/health/live`, `/health/ready`       | **Exists**: `src/utils/health.ts` — `getLiveness`, `getReadiness`, `getComponentHealth`, `startHealthServer` (exported via the utils barrel; started on demand, not by default in a local TUI)                              |
| Prometheus `/metrics`                 | **Exists**: `src/utils/metrics.ts` — `getPrometheusMetrics()` with histogram buckets; `test/metrics.test.ts` covers the exposition                                                                                          |
| Timeouts on external I/O              | **Exists, verified per call site**: `ofm-provider/catalog.ts:174-181` (AbortController + deadline), `opencode-bridge.ts:168-170` (1s probe), `utils/limits.ts:222-224` (10s), `startup-checks.ts` (withTimeout + withRetry) |
| Exponential backoff + jitter on retry | **Exists**: `utils/resilience.ts:37-59` — `withRetry` with jitter on by default; `CircuitBreaker` (`:79`) composes with it in `withResilience` (`:232-246`)                                                                 |
| Circuit breakers                      | **Exists** (same file, tested in `test/resilience.test.ts`)                                                                                                                                                                 |
| Module-level mutable state            | Open debt — folded into the `runtime.ts` split in §4 below                                                                                                                                                                  |
| Cache TTL/invalidation                | **Exists**: `utils/cache.ts` — `TTLCache`, `cacheAside`                                                                                                                                                                     |

Compliance registers from v3 (GDPR/PCI/SOC2 "N/A for a local CLI") remain
accurate: dspi processes no payments, hosts no multi-tenant data, and stores
credentials only in DSH's own store.

---

## 4. Stale documentation claims corrected on 2026-12-14

| Claim (was)                                                | Reality (verified)                                                           |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------- |
| "`ui_before_refactor.ts` (~2,802 lines) kept as reference" | File never existed in the tree                                               |
| "`model-warnings.ts` never written"                        | True — and still absent; no action                                           |
| "`visual-truncate` dead"                                   | Live: `truncateToVisualLines` used by `presentation.ts`, `bash-execution.ts` |
| "`extension-input/editor/selector` dead"                   | Live: dynamic-imported by `extension-ui-context.ts`                          |
| "`components/index.ts` barrel dead"                        | Live: `settings-selector.ts` imports `DynamicBorder` from it                 |
| "5 `INEFFECTIVE_DYNAMIC_IMPORT` warnings"                  | 4 (measured), all removed                                                    |
| "`src/constants.ts` `LIGHT_*` duplicated `DARK_*`"         | File had zero importers; deleted with the rest of Phase 7                    |

---

## 5. Remaining structural debt (from `TODO.md` §Code quality)

- `src/runtime/runtime.ts` (~2,970 lines) — God Object beyond the ≤300-line /
  ≤10-method limit; split by domain (approval, compaction, MCP, session).
- `src/interactive-mode/ui-streaming.ts` — `executeTurn` (~244 lines)
  exceeds the 50-line UI-function limit; the render-throttle closure is the
  fragile area.
- `src/interactive-mode/ui-commands.ts` (~598 lines) and `ui.ts` (~1,168
  lines) approaching the same limit.

These are extraction tasks with no behavior change; each ships only with the
full gate green (check → test → build) and, where practical, a regression
test pinned before the move.
