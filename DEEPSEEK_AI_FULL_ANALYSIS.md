# @deepseek-ai Packages: Analysis for lazydsh

> Revised 2026-12-01 against the working tree (package.json + `src/runtime/`).
> Các số liệu cũ (77 deps, 52 deferred ids, "installed 341") được thay bằng
> số đếm thực tế; phần capability map giữ nguyên tinh thần nhưng đã đối chiếu
> với `deferred.ts` và `plugin-patch.ts` hiện tại.

---

## 📊 Executive Summary

| Metric                                 | Count (verified) | Note                                                                                                     |
| -------------------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------- |
| **Direct dependencies (package.json)** | **91**           | `node -p Object.keys(require('./package.json').dependencies).length`                                     |
| **Dev dependencies**                   | 6                | husky, lint-staged, standard-version, typescript, vite-plus, @types/node                                 |
| **Overrides**                          | 3                | `@modelcontextprotocol/client`, `fflate`, `undici`                                                       |
| **Custom (non-dsh) runtime deps**      | ~8               | pi-ai, pi-tui, pi-agent-core, pi-coding-agent ×2, diff, highlight.js, lovely-mermaid, open, typebox, zod |
| **DSH profile rows**                   | 101              | `@deepseek-ai/dsh-base`                                                                                  |
| **Eager services (TUI cần)**           | 14               | `RUNTIME_SERVICE_NAMES` in `deferred.ts`                                                                 |
| **Deferred entry ids**                 | 33               | `DEFERRED_ENTRY_IDS` in `deferred.ts`                                                                    |
| **Extra services (lazydsh patch)**     | 10               | `profilePatch()` inserts in `plugin-patch.ts`                                                            |

**Verdict**: 91 direct deps là hội đủ cho một TUI độc lập — nhưng ~8 package
không được import ở bất kỳ đâu trong `src/`/`test/`/`scripts/` (xem AUDIT.md L11):
`zod`, `typebox`, `@opencode/sdk`, `@code-yeongyu/senpi`,
`@earendil-works/pi-agent-core`, `@earendil-works/pi-coding-agent`,
`@oh-my-pi/pi-coding-agent`, `diff`/`@types/diff` (chỉ dead `diff.ts` dùng).
`@opencode/client` được import bởi 2 file **dead** (ofm SDK/bridge) và **không
được khai báo** — dấu hiệu của phần port chưa mount.

---

## ✅ Two-Phase Boot (verified in code)

### Phase 1: Launcher only (`fullDefer = true`)

`dsh-boot.ts` mounts **only the `lazydsh` launcher plugin**; the Loader never
imports the other 100-odd rows during boot → first paint (~122 ms measured).
Applies when: interactive + no `pickSession` + no `resume` + every remaining row
can be deferred (`canDeferEveryRow` — unknown `!!js` expressions or groups force
the selective path).

### Phase 2: Deferred rows after first paint

`activateDeferredPlugins()` imports and mounts each row on the root context with
a **5 s per-row timeout** (`withinTimeout`); failures are logged via
`logger.warn` and do not take down the TUI (`Promise.allSettled`). Then
`waitForRuntimeServices(14 names, 15 s deadline)` gates the first session.

**`DEFERRED_ENTRY_IDS` (33) — hiện tại:**

```
plugin-manager, tool-plugin-manager            # plugin management stack
otel, session-telemetry-otel                   # telemetry (DSH_TELEMETRY_DISABLED honored)
typert, typert-loader, typert-gateway, remote-access   # remote API transport
mcp-resources, workflow-ptc, ptc-runtime, tool-workflow # PTC / MCP / workflow
web, web-search-deepseek, web-deepseek-api, web-fetch-http, tool-web
tool-bash, tool-pwsh, tool-jobs, tool-fs, tool-fs-search,
tool-working-directory, tool-skill, tool-schedule,
tool-ask-user, tool-todo, tool-goal,
tool-subagent, tool-subagent-control, tool-subagent-fork, tool-agent-team,
present
```

**Selective path (`fullDefer = false`)** — resume/pick-session: only the ids
above are deferred; everything else boots eagerly.

### lazydsh profile patches (10 extra services, `plugin-patch.ts`)

| Insert id                     | Package                                        |
| ----------------------------- | ---------------------------------------------- |
| `connection`                  | `@deepseek-ai/dsh-client-connection`           |
| `file-upload`                 | `@deepseek-ai/dsh-client-file-upload`          |
| `workspace`                   | `@deepseek-ai/dsh-workspace`                   |
| `schedule`                    | `@deepseek-ai/dsh-schedule`                    |
| `time-context`                | `@deepseek-ai/dsh-time-context`                |
| `tool-schedule`               | `@deepseek-ai/dsh-tool-schedule`               |
| `tool-ask-user`               | `@deepseek-ai/dsh-tool-ask-user`               |
| `present`                     | `@deepseek-ai/dsh-tool-present`                |
| `file-reference-local`        | `@deepseek-ai/dsh-file-reference-local`        |
| `deliverable-file-references` | `@deepseek-ai/dsh-deliverable-file-references` |

Plus one config patch (`system-prompt` personaPrefix) and disable rows
(`session-title-llm`, `hmr`).

---

## 🧭 Runtime Capability Matrix (What Actually Works)

| Capability    | Eager (launcher + 14 services + 10 inserts)                                  | Deferred (after first paint)                                                                                                |
| ------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Core Agent    | `agents`, session create/resume/fork                                         | —                                                                                                                           |
| Session       | session, persistence, query, title, projections, checkpoint policy           | —                                                                                                                           |
| LLM           | `llm`, `llm-pi-ai` (+ custom routes: deepseek, kilo, ofm-kilo, ofm-opencode) | —                                                                                                                           |
| Tools (eager) | schedule, ask-user, present (via inserts)                                    | bash, pwsh, jobs, fs, fs-search, working-directory, skill, todo, goal, subagent×3, agent-team, workflow, web, mcp-resources |
| Workspace     | working-directory, workspace, file references                                | —                                                                                                                           |
| Auth          | authorization, credentials, connection, file-upload                          | —                                                                                                                           |
| Permissions   | user-approval, user-questions, permission-presets, plan-mode                 | —                                                                                                                           |
| Compaction    | compaction, token-meter, spill, output-retention                             | —                                                                                                                           |
| Terminal      | shell (local bash via `!` mode)                                              | —                                                                                                                           |
| Telemetry     | —                                                                            | otel (opt-out honored), session-telemetry-otel                                                                              |

DSH's own variants (web UI, cloud/SSH/E2B, sqlite, experimental, platform
binaries) are correctly never loaded — the JSONL session store, local bash, and
pi-tui/pi-ai selection are explicit.

---

## ⚠️ Custom Provider Lanes (lazydsh-specific)

| Route               | Source                                                | Status                                                                   |
| ------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------ |
| `deepseek-official` | pi-ai catalog                                         | ✅ live (API key)                                                        |
| `kilo`              | `custom-providers/kilo-config.ts` (generated roster)  | ⚠️ live route, auth header stripped by the fetch wrapper (`AUDIT.md` B1) |
| `ofm-kilo`          | `ofm-kilo-config.ts` (free roster, generated)         | ✅ keyless free pool                                                     |
| `ofm-opencode`      | `ofm-opencode-config.ts` + `fingerprint.ts` headers   | ✅ keyless free pool; Bun-tunnel via `bun-fetch.ts`                      |
| `ofm-opencode-sdk`  | `ofm-provider/opencode-sdk.ts` + `opencode-bridge.ts` | ❌ **unmounted** (legacy local-service path, `AUDIT.md` B6)              |

The mounted lanes carry only static headers + the `llm-pi-ai/request-headers`
hook; the ported payload fingerprint / transport guards (`opencode.ts`,
`lane.ts`, `transport.ts`, `token-saver/**`) are **not mounted** — either wire
them through `pluginPatch` or delete them (`AUDIT.md` B6, ~5.760 lines).

---

## 📈 Positives (verified)

- `scripts/generate-kilo-models.mjs` exists and regenerates
  `kilo-models.ts` / `ofm-kilo-models.ts` from the live gateway → "DO NOT EDIT
  BY HAND" headers are truthful.
- `RUNTIME_SERVICE_NAMES` (14) matches what `Runtime` actually injects; the
  test fixture (`test/fixtures/native-runtime.ts`) declares the same set.
- `deferred.ts` skip-expression whitelist (`KNOWN_EXPRESSION_IDS`) keeps
  platform shell rows honest instead of guessing.
- `telemetry-patch.ts` honors the DSH opt-out for **both** OTel rows.
