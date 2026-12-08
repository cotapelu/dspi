# RUNTIME-NEED.md — Runtime ↔ DSH Service Audit

**Rewritten**: 2026-12-08, after a full audit of `src/runtime/` and `test/`.
Supersedes the 2026-12-07 revision (which was a planning document written before the
runtime work landed; its estimates and some API details were wrong).

**Status legend**: `DONE` = implemented + verified by an integration test that boots the
real profile · `WIRED-NO-TEST` = implemented, exercised manually only · `UNAVAILABLE` =
cannot be mounted in this profile · `NOT DONE` = no implementation.

---

## 1. How services reach the TUI

Three distinct mechanisms are in play — the old doc conflated them:

| Mechanism                                                                                                      | Where                         | Used by                                                                                                                     |
| -------------------------------------------------------------------------------------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Eager** — `RUNTIME_SERVICE_NAMES`, awaited in `plugin.ts` before the first session opens                     | `src/runtime/deferred.ts`     | boot-critical services                                                                                                      |
| **Lazy getters** — `ctx.get(key)` inside a `Runtime` getter; may throw "not attached yet" or a specific reason | `src/runtime/runtime.ts`      | everything else                                                                                                             |
| **`plugin-patch.ts` rows** — extra profile rows the base profile lacks                                         | `src/runtime/plugin-patch.ts` | `mcp-manager`, `session-reference`, `action-cards`, `computer-use`, `plugin-market`, `plugin-recommendations`, `office-kit` |

The eager list is deliberately **not** grown for convenience: every eager entry delays
first paint. New services are added as lazy getters, never to `RUNTIME_SERVICE_NAMES`
unless the session genuinely cannot start without them.

Current eager list (`RUNTIME_SERVICE_NAMES`, 16): `agents`, `workingDirectory`,
`commands`, `attachments`, `sessionProjections`, `llm`, `authorization`, `credentials`,
`userQuestions`, `approval`, `compaction`, `sessionTitle`, `workspaceRegistry`, `jobs`,
`fileReferences`, `skills`.

---

## 2. Verification: what actually boots

`test/runtime-services.test.ts` boots the real `@deepseek-ai/dsh-base` profile in a temp
home (`fullDefer` path — only the launcher mounts eagerly, then
`activateDeferredPlugins`) and asserts every `Runtime` getter resolves. 3 tests, all passing.
This is the only honest basis for the claims below — the 2026-12-07 doc claimed services
that were never mounted.

| #   | Service (cordis key)       | Package                                     | State                                                                                          | Verified                                                                          |
| --- | -------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| 1   | `approval`                 | dsh-user-approval                           | **DONE**                                                                                       | eager + getter + wrapper methods tested                                           |
| 2   | `compaction`               | dsh-compaction                              | **DONE**                                                                                       | eager + tested                                                                    |
| 3   | `userQuestions`            | dsh-user-questions                          | **DONE**                                                                                       | eager + tested                                                                    |
| 4   | `mcpManager`               | dsh-mcp-manager                             | **DONE** (row added by patch)                                                                  | lazy getter, tested                                                               |
| 5   | `sessionReferenceResolver` | dsh-session-reference                       | **DONE** (key fixed — doc said `sessionReference`, the real key is `sessionReferenceResolver`) | lazy getter, tested                                                               |
| 6   | `goals`                    | dsh-goal                                    | **DONE**                                                                                       | lazy getter, tested                                                               |
| 7   | `actionCards`              | dsh-action-cards                            | **DONE**                                                                                       | lazy getter, tested                                                               |
| 8   | `sessionTelemetry`         | dsh-session-telemetry                       | **DONE** (row comes from base profile)                                                         | lazy getter, tested                                                               |
| 9   | `pluginManager`            | dsh-plugin-manager                          | **DONE**                                                                                       | lazy getter, tested                                                               |
| 10  | `tokenMeter`               | dsh-token-meter                             | **DONE**                                                                                       | lazy getter, tested                                                               |
| 11  | `fs`                       | dsh-fs (fs-sandbox row)                     | **DONE**                                                                                       | lazy getter + real read test                                                      |
| 12  | `schedule`                 | dsh-schedule                                | **DONE**                                                                                       | lazy getter, tested (incl. `inject` fix in `deferred.ts`)                         |
| 13  | `sessionLogDeepSeek`       | dsh-session-log-deepseek                    | **DONE**                                                                                       | lazy getter, tested                                                               |
| 14  | `computerUse`              | dsh-computer-use                            | **DONE**                                                                                       | lazy getter, tested                                                               |
| 15  | `configEditor`             | dsh-config-editor                           | **DONE**                                                                                       | lazy getter, tested                                                               |
| 16  | `pluginMarket`             | dsh-plugin-market                           | **DONE**                                                                                       | lazy getter, tested                                                               |
| 17  | `ptcRuntime`               | dsh-ptc-runtime                             | **DONE**                                                                                       | lazy getter, tested                                                               |
| 18  | `mcpResources`             | dsh-mcp-resources                           | **DONE**                                                                                       | lazy getter, tested                                                               |
| 19  | `pluginRecommendations`    | dsh-plugin-recommendations                  | **DONE**                                                                                       | lazy getter, tested                                                               |
| 20  | `deepseekAccount`          | dsh-deepseek-account                        | **DONE**                                                                                       | lazy getter, tested                                                               |
| 21  | `officeKit`                | dsh-office-kit                              | **DONE**                                                                                       | lazy getter, tested                                                               |
| 22  | `lsp`                      | dsh-lsp (NO stdio provider in this profile) | **UNAVAILABLE**                                                                                | getter throws a precise error ("no dsh-lsp-stdio provider row…"), covered by test |

Plus everything that was already wrapped before the push (sessions, projections,
titles, workspace registry, jobs, attachments, fileReferences, skills, shell, plan mode,
permission presets, subagents, stats/effort, credentials/auth, commands, session tools).

`runtime.ts` is ~2 950 lines; every wrapper degrades gracefully (getters throw a
descriptive error or return undefined, never `undefined is not a function`).

---

## 3. What the runtime does NOT have (by decision or by upstream)

| Item                                                                                  | Why                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LSP service                                                                           | `dsh-lsp-stdio` needs a real language-server command per workspace; the base profile ships no row for it. Zero-config is impossible; shipping a broken default would hang boot or crash the getter. Revisit when a workspace ships an `.lsp.json`. |
| Mid-turn steering / `QueueManager` with steer/followUp distinction + compaction flush | DSH does not yet expose mid-turn injection to the TUI. The current `Alt+Enter`/`Alt+Up` queue drains between turns only.                                                                                                                           |
| Usage telemetry UI                                                                    | Service is wrapped; nothing in the TUI renders it.                                                                                                                                                                                                 |
| Goals / MCP manager / plugin market / Office Kit UI                                   | Services wrapped; no TUI surfaces yet (see TUI-NEED.md §7–8).                                                                                                                                                                                      |
| Approval policy management UI                                                         | `ctx.approval` is used by DSH's own approval flow; `setApprovalPolicy` exists on the Runtime but is not exposed in settings.                                                                                                                       |

---

## 4. Known traps (learned the hard way — read before touching)

1. **Cordis keys are a contract.** `sessionReference` was wired as `ctx.get('sessionReference')`
   but the package declares `sessionReferenceResolver`. Silent `undefined` forever. Always
   confirm the key in the package's `lib/types/index.d.ts` (`declare module
   '@deepseek-ai/cordis'`), never guess from the package name.
2. **Profile rows beat wishful typing.** A service whose row is absent is `undefined`
   regardless of how much code references it. The base profile ships many rows; the rest
   must be added in `plugin-patch.ts` (see the `mcp-manager`…`office-kit` block).
3. **Row-level `inject` must be merged onto the module, not spread** — cordis rejects
   plain objects that lost their prototype (`apply` lives on the prototype). See
   `withRowInject()` in `deferred.ts`.
4. **`RUNTIME_SERVICE_NAMES` is a boot gate.** Adding a name that never mounts = boot hang
   (the `waitForRuntimeServices` loop times out at 15 s with a list of missing names).
   Only add services you have watched mount.
5. **Plugin dependency resolution**: `dsh-computer-use` mounts via `cua-bundle` naming —
   the row id must match upstream's `id`. Check `package.json#name` + the profile's row
   table, not the cordis key.
6. **Import cycles**: `runtime.ts` re-exports types via `contract.ts`; TUI imports
   contracts, never `runtime.ts` internals.

---

## 5. Rules for adding the next service

1. Confirm the package is in `node_modules/@deepseek-ai` **and** its row exists in the
   resolved profile (or add it to `plugin-patch.ts` and note why).
2. Read its `lib/types/index.d.ts` for the exact cordis key and service class.
3. Lazy getter in `runtime.ts` with a precise error message naming the missing row.
4. Thin wrapper methods only — no logic; policy belongs in the TUI layer.
5. Extend `test/runtime-services.test.ts` (`SERVICE_KEYS` + getter list) —
   it boots the real profile, so it catches wrong keys and missing rows.
6. Do **not** add to `RUNTIME_SERVICE_NAMES` unless the session genuinely cannot
   start without the service.
7. If the service is for a UI surface, land both in the same change; an unaudited
   getter with no consumer rots silently (see TODO.md Phase 7 for examples).

---

## 6. Corrections vs the 2026-12-07 document

| Claim (old)                                      | Reality                                                                                                                                                               |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Add all 23 services to `RUNTIME_SERVICE_NAMES`" | Wrong approach; eager list stays minimal, rest are lazy getters + patch rows. Only `approval` and `compaction` were promoted (boot-critical semantics via callbacks). |
| "~5–8 weeks of wrapping work"                    | The wrapping itself was straightforward; the real cost was the integration test + profile rows + fixing wrong cordis keys. Budget accordingly for the next batch.     |
| "`sessionReference` getter"                      | Actual key is `sessionReferenceResolver`.                                                                                                                             |
| "`dsh-fs` needs 18-method wrapper"               | Delivered; `ctx.fs` resolves via the base profile's `fs-sandbox` row.                                                                                                 |
| "`lsp` will just work once wrapped"              | No stdio provider in the profile; see §2/§3 and the test that pins the error message.                                                                                 |
| "26 services missing"                            | All listed services are now mounted and tested. The remaining gaps are **consumers** (UI), not services.                                                              |
