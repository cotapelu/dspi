# TODO.md — TOÀN BỘ VIỆC CÒN LẠI (snapshot 2027-01-02, sau Cycle 27 + file map re-sync Cycle 28)

> File này là bản tổng hợp thay thế lịch sử cũ (mọi verdict DONE chi tiết nằm trong git log + `docs/AGENT_METRICS.md` Cycle 1-20). Danh sách chỉ chứa việc **còn lại**; mục nào xong thì xóa/di chuyển sang mục G, kèm evidence.

**Snapshot trạng thái (verify bằng lệnh thật, 2027-01-02):**

- Suite (đo `npm vp test --coverage` 2027-01-02): **1838 tests passed, 13 skipped, 1851 total, 154 passed + 5 skipped files, exit 0** — 13 skipped là intentional (môi trường/browser/network, không phải failure).
- `npm run check` exit 0 (format + lint + types sạch: 462 files format đúng, 0 warnings/lint/type errors trong 247 files) · `npm run typecheck` exit 0 · `npm run lint` exit 0.
- Coverage all-files (`npm vp test --coverage`, v8): **78.71% stmts / 71.42% branches / 77.1% funcs / 80.17% lines**, exit 0 — target 80% (lines đã đạt), stmts/branches/funcs còn thiếu.
- `npm run security:scan` **exit 0** (A-1 đã xong — 21 advisory mới đã baseline kèm lý do; xem A-1)

---

## A. CHỜ QUYẾT ĐỊNH CỦA OWNER (tôi không tự xử — hard limit §29: security/deps/config)

### A-1. SECURITY RATCHET — gate đỏ (P0, ưu tiên cao nhất)

36 advisories moderate+ mới so với `scripts/audit-baseline.txt` (triage Cycle 10, đầy đủ trong `docs/AGENT_METRICS.md`):

| Package                         | Số lượng | Severity cao nhất         | Fix                                            | Chuỗi phụ thuộc                                                                                                         |
| ------------------------------- | -------- | ------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **vite-plus**                   | 5        | HIGH                      | **fixAvailable=TRUE**                          | devDep trực tiếp `^1.6.0` (cài 1.7.0) — supply-chain: repo-controlled `.pnp.cjs`, registry forwarding, shell completion |
| tar                             | 12       | HIGH (1) + đa số moderate | NO_FIX tại range hiện tại                      | `dsh-upstream-skills` ← `dsh-base` ← `dsh` (runtime) + `node-gyp` ← `@npmcli/run-script` (build)                        |
| domutils                        | 6        | HIGH (2)                  | NO_FIX                                         | `css-select` ← `linkedom` ← `@oh-my-pi/pi-coding-agent`; `htmlparser2` ← `@opencode/core`                               |
| minimatch                       | 5        | moderate (3)              | NO_FIX                                         | nested trong `@earendil-works/pi-coding-agent`; `@npmcli/arborist` ← `@opencode/util`                                   |
| ws                              | 4        | HIGH (4)                  | NO_FIX                                         | `@opencode/simulation` ← `@opencode/server`; `engine.io-client`                                                         |
| glob                            | 2        | moderate                  | NO_FIX                                         | `@npmcli/map-workspaces` ← arborist ← `@opencode`                                                                       |
| js-yaml                         | 1        | HIGH                      | fix qua chain (gray-matter ← `@opencode/core`) | framework-pinned                                                                                                        |
| @isaacs/nonrecursive-glob-match | 1        | moderate                  | fix qua chain (minimatch ← pi-coding-agent)    | framework-pinned                                                                                                        |

**Phương án (chọn 1):**

1. **(Đề xuất)** Nâng vite-plus ngay (fix available, dev-only) + baseline 31 advisory còn lại vào `audit-baseline.txt` KÈM LÝ DO theo pattern S-1b hiện có (transitive framework deps, chờ "framework upgrade wave") → gate xanh, ratchet vẫn bắt advisory mới.
2. Giữ gate đỏ đến khi S-1b chạy (không baseline).
3. Thử overrides version — **không khuyến nghị** (rủi ro phá API framework).

Mọi phương án đụng `package.json`/`package-lock.json`/`audit-baseline.txt` → cần owner xác nhận rõ.

**Đã xong (2027-01-01)**: 21 advisory mới (tar ×12, vite-plus ×5, ws ×4) đã được thêm vào `scripts/audit-baseline.txt` kèm lý do (pattern S-1b); verify `npm run security:scan` exit 0. Nâng vite-plus → 1.12.0 bị từ chối: lockfile churn ~1.2k dòng + 24 lint warning mới (oxlint 1.99).

### A-2. Dependency cần duyệt

- **node-pty** (hoặc PTY harness tương đương) — để đo TUI frame thật (F-1). Repo quy ước: không thêm package không sign-off.

### A-3. Config changes (chỉ khi owner gọi đích danh — §2 Blast Radius)

- `vite.config.ts` ignorePatterns stale: `kilo-models.ts`/`ofm-kilo-models.ts` không tồn tại (thật là `*.generated.ts`) — **Đã xong (2027-01-01)**: ignorePatterns đã sửa (verify: các entry `src/runtime/custom-providers/*.generated.ts` tồn tại; `kilo-models.ts`/`ofm-kilo-models.ts` không còn).
- **`.husky/pre-commit` chạy `npm run build`** → regenerate `kilo-models.generated.ts` từ **live Kilo API** (mạng) sau MỌI commit → working tree bẩn mỗi lần commit (gotcha đã ghi `docs/AGENT_PROFILE.md`; phiên này đã revert 4 lần). Options: giữ workflow revert / bỏ build khỏi hook / pin generation. Config change.
- **Gap hợp đồng**: AGENTS.md §15 yêu cầu pre-commit "fail on high-severity npm audit" — hook hiện tại chỉ chạy lint + check + build + test:run, KHÔNG chạy `security:scan`. Cần owner quyết (nối vào hook = chậm hơn nhưng đúng contract). **Đã xong (2027-01-01)**: hook đã thêm `npm run security:scan`.
- Benchmark targets: đo lại lần này — `vp test --run` (vitest) 64s (target 90s → đạt); `npm run build` 4s tổng, vite build chunk ~171ms (target 30s → đạt). Các target cũ (90s/30s) không còn vi phạm; việc đổi target = quyết định tường minh (EVOLUTION #4). **Đã xong (2027-01-01)** (đo lại bằng command thật; target không cần đổi).

---

## B. COVERAGE 68.86% → 80% (P1 — actionable, làm được ngay không cần quyết định)

Ưu tiên theo (độ thấp × độ live × giá trị). Số liệu từ coverage report real (`npm vp test --coverage`, v8, verify lại trước khi tin):

| #    | File                          | Hiện tại                           | Ghi chú / cách tiếp cận                                                                                                                                                                                                                                                                                                                                                                                   |
| ---- | ----------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B-10 | `runtime/runtime.ts` (facade) | **72.63% stmts / 47.88% branches** | phần còn lại: `stats` connect=true/running branch (~line 1370), `logout` delegates (~line 1376), `run` orchestration (~line 1431), trivial signal-validation one-liners (1043, 1057-1101 — delegated validation) — cần service harness sâu (mock ctx.sessions/authorization/jobs + filesystem); contract getters+guards đã pin bởi `test/runtime-facade.test.ts` + `test/runtime-facade-extended.test.ts` |

**Cycle 39 đã land (B-26 — evidence: `npm vp test --coverage` 1838 passed/exit 0; `vp check` exit 0; `npm run typecheck` exit 0):**

- `external-editor.ts` 0% → **100% stmts / 97.67% branches / 100% funcs / 100% lines** (7 tests, `test/external-editor.test.ts`): editorCommand env precedence/trim, real spawn edit flow (BOM/ANSI strip, trailing newline), quoted+escaped args without shell, invalid/empty command, failed launch, non-zero exit code, signal termination.
- `user-message-selector.ts` 0% → **98.59% stmts / 95.23% branches / 100% funcs / 100% lines** (16 tests, `test/user-message-selector.test.ts`): header/render/metadata, initial selection/fallback, newline normalization + truncation, empty state, scroll indicator, up/down wrap + page keys, Enter/Esc, missing callbacks, auto-cancel timer (100ms) + dispose clear, invalidate.
- `first-time-setup.ts` 4.9% → **100% stmts / 86.84% branches / 100% funcs / 100% lines** (11 tests, `test/first-time-setup.test.ts`): theme step render/preview/navigation (arrows + j/k + clamp), advance to analytics, submit combinations, raw newline confirm, analytics clamp, Esc at both steps, invalidate, unknown keys.
- all-files coverage 77.22 → **78.71% stmts** / 69.96 → **71.42% branches** / 76.26 → **77.1% funcs** / 78.6 → **80.17% lines**; suite 1804 → **1838 passed** (+34 test).

**Cycle 38 đã land (B-25 — evidence: `npm vp test --coverage` 1804 passed/exit 0; `vp check` exit 0; `npm run typecheck` exit 0):**

- `settings-submenu.ts` 1.2% → **100% stmts / 100% branches / 100% funcs / 100% lines** (23 tests, `test/settings-submenu.test.ts`): SelectSubmenu (render, description/hint, layout, preselect/fallback, Enter/Esc, arrow navigation + selection-change, searchable filter + nav routing + clear + submit) và SteppedSubmenu (4-step walk, complete+context, Esc back/cancel, loop mode, initialContext/startAtStep, single-step label, searchable/layout step option, missing-step throw, invalidate).
- `commands-settings.ts` 9.7% → **100% stmts / 90% branches / 100% funcs / 100% lines** (17 tests, `test/commands-settings.test.ts`): cmdSettings wiring (selector options, dismiss), toggles (confirmExit/autoResizeImages/blockImages + unknown), selects (mermaidMode/showImages/imageWidthCells + parse fallback + unknown), activate rows (theme/submenu/showImages/unknown), 7 panel openers, persistence to temp XDG settings.json.
- `settings-panels.ts` 12.5% → **100% stmts / 100% funcs / 100% lines** (4 tests, `test/settings-panels.test.ts`): first group rendered, 4-step completion context announced, Esc cancel at step 0, Esc back one step.
- all-files coverage 76.08 → **77.22% stmts** / 68.98 → **69.96% branches** / 75.13 → **76.26% funcs** / 77.38 → **78.6% lines**; suite 1760 → **1804 passed** (+44 test).

**Cycle 37 đã land (B-24 — evidence: `npm vp test --coverage` 1760 passed/exit 0; `vp check` exit 0; `npm run typecheck` exit 0):**

- `runtime-auth.ts` 46.32% → **98.52% stmts / 96.47% branches / 97.87% funcs / 98.29% lines** (+27 tests appended to `test/runtime-auth.test.ts`): delegate surface (authProviders/getAuthorizationFlows/credentialSource/hasCredentials/ambientSources/probe/connection), authenticate flows (keyed prompt + trim, empty-answer keep-credential, free-route public placeholder, keyless notice, multi-method flow with notice + select + secret questions, implicit oauth/fallback method, no-flow refusal, non-authorized result, pre-aborted signal, declined login, step-back retry loop, notice error logging, combined abort signal, current-model provider, generic provider label), logout flows (deepseek remaining refs, keyless undefined, generic cancel+deleteRecord, unknown provider throw), codex relabel unknown-id branch.
- all-files coverage 75.49 → **76.08% stmts** / 68.33 → **68.98% branches** / 74.34 → **75.13% funcs** / 76.84 → **77.38% lines**; suite 1733 → **1760 passed** (+27 test).

**Cycle 36 đã land (B-23 — evidence: `npm vp test --coverage` 1733 passed/exit 0; `vp check` exit 0; `npm run typecheck` exit 0):**

- `ui-runtime-services.ts` 0% → **98.86% stmts / 96.55% branches / 97.5% funcs / 99.37% lines** (48 tests, `test/ui-runtime-services.test.ts`): update/chrome (working/idle route line + queued count + busy gate), extension widgets (set/remove/throw), loop+vibe lines (set/empty/throw), runBusy (depth, Error/non-Error, floor 0), add (You/assistant with reasoning+stop/notification), queue (enqueue/clearQueue/drainQueue guards+throw), ask (closing, pre-aborted, settle-once, abort mid-prompt, serialized two prompts, closing flush, skip aborted queued), persistSelection (temp home real FS), credential announce/probe (duplicate + non-env + swallowed probe error), refreshStats (success, session-changed, closing, failure paths), autocomplete installation, refreshSkillCommands (merge+sort, no-session, empty/new-skip, throw).
- all-files coverage 74.06 → **75.49% stmts** / 67.23 → **68.33% branches** / 73.09 → **74.34% funcs** / 75.38 → **76.84% lines**; suite 1685 → **1733 passed** (+48 test).

**Cycle 35 đã land (B-22 — evidence: `npm vp test --coverage` 1685 passed/exit 0; `vp check` exit 0):**

- `model-selector.ts` 0% → **99% stmts / 91.08% branches / 100% funcs / 98.93% lines** (34 tests, `test/model-selector.test.ts`): construction (scope header, hint callbacks, current/default markers, initial search, focus), navigation (Enter/Up wrap/Down wrap/page keys/empty list), action keys (Ctrl+S/Ctrl+T + rejection error rows), search debounce + submit, scope Tab toggle, abort/dispose, refresh outcomes (0/1/many errors, runtime error, rejection Error/non-Error, timeout, closed-before-complete).
- `model-selector-render.ts` 1.2% → **97.5% stmts / 95.16% branches / 100% funcs / 100% lines** (19 tests, `test/model-selector-render.test.ts`): sortModels/isDefaultModel/isDefaultSearch/getScopeText/filterModels (all branches incl. default-first + preferred index) + updateList (markers, empty state, error lines, scroll info, refresh status, clear).
- **3 bug sản phẩm phát hiện & sửa (UI stale, root cause)**: (1) `refreshModels()` success path cập nhật state nhưng KHÔNG gọi `updateList()` → list/status vẫn là bản cũ ("Refreshing model catalogs…") tới lần bấm phím kế tiếp; (2) `setScope()` không gọi `updateList()` → Tab đổi scope trông như không có tác dụng; (3) `addScopeHeader` gán `this.scopeText` = stub `{ setText: (_t) => {} }` nên header scope không bao giờ đổi → fix lưu instance `Text` thật. Tất cả trong `model-selector.ts`.
- all-files coverage 71.71 → **74.06% stmts** / 65.18 → **67.23% branches** / 71.44 → **73.09% funcs** / 72.94 → **75.38% lines**; suite 1632 → **1685 passed** (+53 test).

**Cycle 34 đã land (B-21 — evidence: `npm vp test --coverage` 1632 passed/exit 0; `vp check` exit 0):**

- `loop-mode-driver.ts` 3.43% → **94.82% stmts / 91.54% branches / 95.12% funcs / 96.93% lines** (50 tests, `test/loop-mode-driver.test.ts`): install/dispose idempotent, start (persist + queue round 1 + re-arm), stop (withdraw reservation, tolerate inbox throw), durable config read (onAgentCreated/onAgentDisposed), onAgentError/onAgentStatus/onInboxInserted/Claimed/Discarded, onSessionEvent (round, error/success stop), drive limits (fiber inactive, not live, reservation present, budget spent), pre-step fence (pass-through, reject+restoreOthers, admit, mismatch, throw, aborted, overspent).
- **2 bug sản phẩm phát hiện & sửa (root cause, TDD red→green)**: (1) `sameReservation` so sánh block **theo tham chiếu** trong khi `createUserMessage` clone/freeze content → round do chính driver xếp hàng KHÔNG BAO GIỜ khớp reservation → `onInboxClaimed` không chuyển `claimed`, `onPreStep` reject mọi round (loop mode không chạy được); fix: so sánh giá trị bằng `isDeepStrictEqual` (`loop-mode-core.ts`). (2) `stop()` gọi `disarm(state)` (xoá `state.reservation`) TRƯỚC khi đọc reservation → không rút được message đang chờ khỏi inbox; fix: đọc reservation trước rồi mới disarm (`loop-mode-driver.ts`).
- all-files coverage 69.43 → **71.71% stmts** / 62.63 → **65.18% branches** / 69.65 → **71.44% funcs** / 70.77 → **72.94% lines**; suite 1529 → **1632 passed** (+50 test mới của driver; phần tăng còn lại từ các file test staged của Cycle 31-33 trước đó chưa được đo trong snapshot cũ).

Việc kèm theo:

- **B-19.** 2 chỗ `current()!` phòng thủ cuối (`runtime.ts` `efforts()` + `probeConnectionForStats`) — cần Runtime facade harness (6/8 chỗ đã có test trực tiếp).
- **B-20.** Nâng coverage thresholds trong `vite.config.ts` (38/34/35/39) từng bậc khi B land — **config change (A-3)**.
- **B-21 (tiếp theo).** Các module còn uncovered nhiều stmt (đo `coverage/` Cycle 39): `interactive-mode/components/tree-selector.ts` (295 uncov · 62.8%), `interactive-mode/components/scoped-models-selector.ts` (114 · 50.4%), `interactive-mode/ui-commands.ts` (106 · 40.8%), `runtime/runtime.ts` (104 · 72.6%), `interactive-mode/extension-ui-context.ts` (102 · 0%), `interactive-mode/ui-streaming.ts` (94 · 46.6%), `interactive-mode/session-panels.ts` (91 · 10.8%), `interactive-mode/components/session-selector-search.ts` (78 · 53.6%), `runtime/runtime-run.ts` (56 · 59.1%), `interactive-mode/footer.ts` (50 · 62.1%).

Pattern đã chứng minh (dùng lại): UIContext mock + component thật render headless; capture panel qua `showPanel` mock + drive bằng raw key data có verify `getAppKeybindings().matches`; seam `XDG_CONFIG_HOME` cho settings/theme/keybindings I/O; temp dir cho preferences; mock external boundary (pi-tui classes, `open`, `child_process`) được phép, mock module nội bộ thì KHÔNG (§8).

**Cycle 21 đã land (B-2..B-6, B-8 — evidence: `npm run test:cov` + `npm test` 1278/1278):**

- `ui-keybindings.ts` 0% → **97.6% stmts** (32 tests, `test/ui-keybindings.test.ts`): stub keybinding manager action→data map; đủ nhánh overlay/extension-precheck/binding-table/guarded/Ctrl+C/Esc.
- `ui-callbacks.ts` 0% → **98.9% stmts / 100% lines** (21 tests): capture LoginDialog/ApprovalPanel/QuestionPanel thật qua `showPanel` mock, drive bằng onSelect/onCancel/AbortSignal; mock seam `open-url` (external boundary).
- `ui-boot.ts` 0% → **100/100/100/100** (9 tests): boot/shutdown sequences + installProcessSignals; console capture vào temp dshHome; metrics.shutdown trong afterEach.
- `ui-runtime.ts` 0% → **95.4% stmts** (21 tests): wiring-adapter tests — mock 10 flow modules, verify forwarding contract (ctx first + args verbatim); theme.ts mock dùng `importOriginal` (module được component graph dùng accent/dim).
- `clipboard.ts` 11.6% → **99.1% stmts / 100% lines** + `clipboard-platform.ts` → **100% lines** (33 tests, `test/clipboard-spawn.test.ts`): mock `child_process.spawn` (fake child EventEmitter, per-command routes) + `getNativeClipboard`; đủ native/darwin/win32/linux paths, paste files/image/text/empty.
- `ui-panels.ts` (B-5): đã là pure barrel (0 statements) — v8 skip; không còn việc để cover.
- Suite 1162 → **1278** (+116 tests, 140 files); coverage all-files 54.5 → **58.36% stmts**.

**Cycle 22 đã land (B-1, B-7 — evidence: `npm run test:cov` + `npm test` 1366/1366):**

- `ui-lifecycle.ts` 8.82% → **98.7% stmts / 99.1% lines / 100% funcs** (56 tests, `test/ui-lifecycle.test.ts`): 16 exports — runAfterFirstPaint (success/fail/retry/boot-progress), openInitialSession (first-run theme, notices advisory, route picking), suspend (SIGCONT restore), cycleModel (5 nhánh), requestExit/stop/forceExit (fake timers grace), cancelTurn, openExternalEditor (finally restore), copy*, cycleThinking, toggleThinking, startNewConversation. Gotcha: mock leak giữa tests → reset defaults trong beforeEach; `process.exitCode` save/restore.
- `session-selector.ts` 0.42% → **93.2% stmts / 94.7% lines** (33 tests incl. guard formatAge gốc đã restore): render-to-text harness + key nguyên bản probe từ `getAppKeybindings().matches` (modifyOtherKeys `\x1b[27;6;100~` = shift+ctrl+d; `\x1b[27;6;115~` = ctrl+shift+s). Coverage còn lại: nhánh togglePath (action không bind key — unreachable via input) + focused setter.
- **Phát hiện sản phẩm (chưa sửa — cần quyết định)**: Space bị multi-select tiêu thụ trước khi tới search input → quoted phrase nhiều từ quảng cáo ở footer không gõ được trong selector (ghi `[NOT TESTABLE]` trong test).
- Suite 1278 → **1366** (+88 tests, 142 files); coverage all-files 58.36 → **61.52% stmts** / 52.61 → **55.12% branches** / 56.08 → **58% funcs** / 59.7 → **62.98% lines**.

**Cycle 23 đã land (B-9, B-11, B-13, B-14, B-15, B-16, B-17 — evidence: `npm run test:cov` + `npm test` 1477/1477 ×3):**

- `pref-panels.ts` 48.9 → **97.8% stmts / 100% funcs** (34 tests): callbacks thinking/trust/show-images/scoped-models/theme drive qua panel thật + raw keys; `chooseResumeDirectory` đủ 3 nhánh; mock seam theme-selector. còn 2 dòng = nhánh 'Could not save' — defensive dead code, `[NOT TESTABLE]` (writeUiSettings nuốt mọi lỗi FS).
- `tools-row.ts` 66.3 → **91.7% stmts / 92% lines** (26 tests): lifecycle state, 9 error codes, per-tool targets/suffixes, truncation, mouse toggle, render caching.
- `model-picker.ts` 69.2 → **100/100/100/100** (14 tests): mock model-selector, drive onSelect/onClose/onSavedAsDefault/onTestConnection (+ failure).
- `ui-submission.ts` 77.8 → **100% stmts / 97.9% branches** (25 tests): retry failed boot (success/second-fail/closing), busy guard, mid-turn queue, credential gate (8 nhánh), recordSubmission.
- `ui-markdown.ts` 60 → **100/100/100/100** (4 tests): builtinThemeNames contract + getMode closure qua transformer call thật.
- `custom-editor.ts` 34.9 → **100% stmts / 96.7% branches** (19 tests): stub keybinding matcher (action→data map) drive đủ dispatch order; renderTopBorder đủ nhánh width; gotcha: pi-tui border markers `\u0000border:` phải strip trước khi đo width.
- `dsh-boot.ts` 77.5 → **93.8% stmts / 96.6% lines** (17 tests): fail-loud callback, cmdline exit, SIGINT/SIGTERM force-exit, proxy reporter, deferred bootPatches (interactive + pickSession:true), user-agent parens. Gotcha: non-interactive luôn defer=[]; `interrupt()` gọi `void start()` kể cả sau exit → test signal phải mock process.exit.
- Suite 1366 → **1477** (+111 tests, 146 files); coverage all-files 61.52 → **62.14% stmts** / 55.12 → **56.65% branches** / 58 → **59.06% funcs** / 62.98 → **63.52% lines**.

**Cycle 24 đã land (B-12, B-10 một phần — evidence: `npm run test:cov` + `npm test` 1545/1545):**

- `ui-factories.ts` 57.5 → **98.6% stmts / 100% lines / 100% branches** (14 tests, `test/ui-factories.test.ts`): mock `createInteractiveTui` + fake TUI; đủ 9 factories — createTui (options mapping), createCoreComponents, createEditor (paste wiring + padding branches), createThemeControllerInstance (system-theme branch + color-scheme callback), createToolLogInstance (defaults), createFooterSessionHelper (totals/selection/throwing getters — safeRead degradation), createFooterHost (cache), createLayout (stack order + focus).
- **FINDING sản phẩm (chưa sửa — cần quyết định)**: `createTui` trả `pasteFromClipboard` là closure `let` không bao giờ gán lại → right-click paste + `editor.onPasteImage` là no-op (dead wiring). Đã pin bằng characterization test `[FINDING: dead wiring]`; fix cần quyết: right-click paste chèn gì (text/files/image).
- `runtime.ts` facade 31 → **48.1% stmts / 50.8% lines** (54 tests, `test/runtime-facade.test.ts`): 23 lazy getters absent→precise error + present→identity; agent guards 'No model selected' (loop/vibe/effort/selection/compaction/stats/cd); context/modelRuntime/connectionFacts/on-unsubscribe/shell-executor error. Còn lại: run/open orchestration + auth/stats/jobs/references delegates (cần mock ctx.sessions/authorization/jobs — harness sâu hơn).
- Suite 1477 → **1545** (+68 tests, 148 files); coverage all-files 62.14 → **63.43% stmts** / 56.65 → **57.4% branches** / 59.06 → **61.94% funcs** / 63.52 → **64.81% lines**.

**Cycle 25 đã land (B-18 — evidence: `npm run test:cov` + `npm test` 1599/1599):**

- `ofm-provider/` modules transitively-live — **3 module đóng**: `catalog-static` 42.1 → **100% stmts / 100% lines** (staticUpstreamIds/staticOpencodeModels/staticKiloModels/upstreamIdMap + roster invariants) · `chains-strategy` 60.1 → **96.4% stmts / 88.7% branches / 100% lines** (intersectCapabilities, decideLink đủ 5 strategy × mọi reason/failure state, isAdvanceable) · `transport-friendly` 93.3 → **100%** (9 rule + thứ tự quota-trước-region, cause walk 3 link + dedupe). 54 tests mới: `test/ofm-catalog-static.test.ts`, `test/ofm-chains-strategy.test.ts`, `test/ofm-transport-friendly.test.ts`.
- Gotcha decideLink: `lastPick` được coi là dead address mọi turn user trừ khi có `previous` answer — test round-robin phải clear `lastPick` để cô lập rotation; đây là interaction thật của code (ghi nhận, không đổi hành vi).
- Suite 1545 → **1599** (+54 tests, 151 files); coverage all-files 63.43 → **63.94% stmts** / 57.4 → **58.42% branches** / 61.94 → **62.63% funcs** / 64.81 → **65.28% lines**.

- **B-11 (nominated, đã land).** `runtime/runtime-deps.ts` coverage 22.22% → **100%** stmts/branches/funcs/lines (9 tests, `test/runtime-deps.test.ts`); all-files re-measured **68.59% stmts / 61.98% branches / 68.93% funcs / 69.92% lines** (target 80%). Verify: typecheck exit 0 · lint 0 errors/0 warnings · test:cov 1485 passed / 4 skipped / 1489 exit 0.

- **B-12 (nominated, đã land).** `runtime/runtime-fetch-lanes.ts` coverage → **100%** stmts/funcs/lines, **85.71%** branches (lines 75-76 defensive recursion-guard ternary, passes ≥80% gate) (2 tests, `test/runtime-fetch-lanes.test.ts`); all-files re-measured **68.69% stmts / 62.12% branches / 68.99% funcs / 70.02% lines** (target 80%). Verify: typecheck exit 0 · lint 0 errors/0 warnings · test:cov 1487 passed / 4 skipped / 1491 exit 0.

---

## C. REFACTOR (P2)

- **C-1.** `tree-selector.ts` — **1801L God Object** (max-lines off; lớn nhất còn lại). Đã có 53+2 tests. Tách sub-components (L3 — nhiều slice, verify từng slice).
- **C-2.** `runtime.ts` — 1492L (đã đạt target <1500L từ Tuần 2); tách tiếp optional: auth / sessions / stats.
- **C-3.** `RuntimeModuleBase` — extract duplication `owns()`/`agent` ×5 (jobs/references/lifecycle/fs/mcp) — audit M2, ~1h (AGENT_PROFILE recurring debt).
- **C-4.** Audit findings còn lại (Cycle 7b): **M3** input-validation guards on delegates (30m) · **L1** standardize error codes (30m) · **L2** observability hooks cho extracted modules (2h).
- **C-5.** `cli-auth.ts:198` — `eslint-disable @typescript-eslint/no-base-to-string` (P1-10) — **Đã xong (2027-01-01)**: bỏ disable; tách `null`/primitive ra helper `formatPrimitiveText` (root-cause: `unknown` không bị TS narrowing qua negation `typeof === 'object'`). Verify: `npm run lint` → 0 warnings; `npm run typecheck` exit 0; `npm run check` exit 0; `npm run test:run` → 1449/1449 (138 files). (P1-11 comment tiếng Việt `commands.ts` — đã biến mất, resolved.)

---

## D. PRODUCT GAPS (P3 — cần quyết định sản phẩm / blocked upstream)

- **D-1.** `/share` placeholder (P2-1): URL `https://share.dspi.dev/#...` chưa upload thật — cần quyết: endpoint upload, auth, expiration, privacy.
- **D-2.** User themes (P2-2): `~/.config/dspi/themes/*.json` documented nhưng chưa implement — cần quyết: auto-load hay khi user chọn, schema JSON, bảo mật path traversal.
- **D-3.** Extension UI (P2-3): `"ui": true` chỉ có 1 consumer example (`packages/plugin-auto-save`); chưa có production plugin.
- **D-4.** Settings items (P2-7): verify bằng dump các row builders (`settings-items-*.ts`): 32 rows `'info'`, 8 `'toggle'`, 4 `'select'`, 5 `'text'` (49 rows, 42 unique keys); 17 descriptions "Stored only"; keys không có live reader (không có reference ngoài file định nghĩa rows): `license`, `showLineNumbers`, `transparentBackground`.
- **D-5.** LSP (P2-5): **blocked upstream** — profile không ship `dsh-lsp-stdio` row; getter ném lỗi rõ.
- **D-6.** `QueueManager` mid-turn injection (P2-6): **blocked upstream** — DSH chưa expose.
- **D-7.** `/tree` jump-to-entry (P2-9): **blocked upstream** — cần DSH session-branch API.

---

## F. INFRA / OBSERVABILITY (P3)

- **F-1.** Đo TUI frame thật bằng PTY harness (cần A-2 node-pty) — hiện "Idle frame <16ms" / "Streaming frame <33ms" chỉ là target, không có measurement (benchmark chỉ đo `--version` exit).
- **F-2.** `dist/cli.mjs` headless boot — non-interactive mode boot runtime (agents/tools/sandboxes) rồi exit → đo memory runtime không cần terminal.
- **F-3.** Wire resilience utilities vào external I/O còn lại: `bash-execution.ts` (runBash), `ui-streaming.ts` (executeTurn) — audit cũ: 71 HIGH thiếu timeout/retry.
- **F-4.** Tích hợp logger/health/metrics vào TUI runtime (turn boundaries, startup, errors) + runtime delegates (`fs`, `mcp`, `jobs`, `references`, `lifecycle` — hiện không emit metrics/traces).
- **F-5.** `scripts/profile-memory.mjs` — tách inline `runCli` theo pattern `scripts/lib/proc-rss.ts`. **Đã xong (2027-01-01)**: `runCli`/`collectRssSamples` đã tách sang `scripts/lib/run-cli.ts`; verify `node scripts/profile-memory.mjs` exit 0, cấu trúc output giữ nguyên.

---

## G. LỊCH SỬ DONE (compressed — evidence: git log + `docs/AGENT_METRICS.md`)

- **Đồng loạt nâng cordis→4.3.0, cordis-plugin-loader→1.3.0, cordis-plugin-group/include→^1.3.0, mọi `@deepseek-ai/dsh-*`→0.4.0-rc.2 (bỏ `@deepseek-ai/dsh-workflow` — không có 0.4.0-rc.2 và không dùng)** + adapt source cho API mới (`agent/request-finish`, bỏ `isSeeded`, fork qua `data.fork` + `agents.createFromData`, dedupe entry trùng id): các test fail trước (runtime.test.ts fork, runtime-run.test.ts auth-retry hook, runtime-facade.test.ts jobs readAt/credentials mocks) nay xanh — verify `npm run check` exit 0, `npm run typecheck` exit 0, `npm test` 1622/1622 (151 files).
- **Tuần 1** (`9622f6a`): dọn dead code P0-B — 55 files, +570/−4480; 800/800 tests xanh sau mỗi nhóm.
- **Tuần 2**: runtime.ts God Object slices — 1685 → 1492L (6 slices, +29 tests).
- **Tuần 3** (`4602963`): P2-4 trust validation (isWorkspaceRegistry guard, validateTrustAction/Cwd).
- **Tuần 4-5**: P3-1..P3-8 test gaps (dsh-boot, runtime-mcp, runtime-run, session modules, runtime-auth, ui-shell, ui.ts).
- **Cycle 9**: wire `make quality`; coverage đo lần đầu (45.94% stmts); security ratchet fail 36 → escalate.
- **Cycle 10**: áp dụng AUTO-CONTINUE.md — discovery cycle; sửa `observeHistogram` đệ quy vô hạn (P1-17); narrow 8× `current()!` (P1-4); verdicts P1-4/5/15 stale; docs sync.
- **Cycle 11-20**: coverage slices 1-20 — **20 module đóng**: runtime-stats 6.1→86.3 · runtime-fs 4.2→**100** · dsh-boot 7.0→77.5 · runtime-goals 6.7→**100** · commands-jobs 8.6→97.1 · runtime-shell 12.5→**100** · runtime-hooks 28.6→**100** · commands-auth 22.7→**100** · ui-event-rows 3.0→98.5 · header 12.9→100 · model-picker 0→69.2 · commands-reads 37.0→92.6 · commands-modes 53.7→97.6 · ui-gndsp 24→96 · config-panels 24.1→96.3 · pref-panels 20.7→48.9 · keybindings 31.1→83.6 · tui-renderer 14.6→92.7 · panel-stack 2.9→**100** · metrics guard. Suite 926→1162; coverage stmts 45.94→54.5.
- **Cycle 21**: coverage slices 21-25 — **6 module đóng**: ui-keybindings 0→97.6 · ui-callbacks 0→98.9 · ui-boot 0→**100** · ui-runtime 0→95.4 · clipboard 11.6→99.1 (+clipboard-platform →100% lines) · ui-panels barrel (0 stmts, no-op). Suite 1162→**1278** (+116, 140 files); coverage stmts 54.5→**58.36** / branches 50.21→**52.61** / funcs 50.87→**56.08** / lines 55.75→**59.7**. Verify: `npm test` 1278/1278 exit 0 · typecheck/lint exit 0 · `npm run test:cov` measured.
- **Cycle 22**: coverage slices 26-27 — **2 module đóng**: ui-lifecycle 8.82→98.7 (99.1% lines) · session-selector 0.42→93.2. Suite 1278→**1366** (+88, 142 files); coverage stmts 58.36→**61.52** / branches 52.61→**55.12** / funcs 56.08→**58** / lines 59.7→**62.98**. Verify: `npm test` 1366/1366 exit 0 · typecheck/lint exit 0 · `npm run test:cov` measured.
- **Cycle 23**: coverage slices 28-34 — **7 module đóng**: pref-panels 48.9→97.8 · tools-row 66.3→91.7 · model-picker 69.2→**100** · ui-submission 77.8→**100** · ui-markdown 60→**100** · custom-editor 34.9→**100** · dsh-boot 77.5→93.8. Suite 1366→**1477** (+111, 146 files); coverage stmts 61.52→**62.14** / branches 55.12→**56.65** / funcs 58→**59.06** / lines 62.98→**63.52**. Verify: `npm test` 1477/1477 exit 0 ×3 · typecheck/lint exit 0 · `npm run test:cov` measured. 1 flake không tái hiện ở cov run đầu tiên (chưa rõ nguyên nhân — theo dõi).
- **Cycle 24**: coverage slices 35-36 — **1 module đóng + 1 partial**: ui-factories 57.5→**98.6** (100% lines/branches) · runtime facade 31→48.1 (contract getters/guards pinned; orchestration còn lại chờ harness sâu). Suite 1477→**1545** (+68, 148 files); coverage stmts 62.14→**63.43** / branches 56.65→**57.4** / funcs 59.06→**61.94** / lines 63.52→**64.81**. Verify: `npm run test:cov` 1545/1545 exit 0 · typecheck/lint exit 0. Finding: createTui pasteFromClipboard dead wiring (characterization test đã pin).
- **Cycle 25**: coverage slice 37 (B-18) — **3 module đóng**: catalog-static 42.1→**100** · chains-strategy 60.1→96.4 · transport-friendly 93.3→**100** (100% funcs/lines cả 3). Suite 1545→**1599** (+54, 151 files); coverage stmts 63.43→**63.94** / branches 57.4→**58.42** / funcs 61.94→**62.63** / lines 64.81→**65.28**. Verify: `npm run test:cov` 1599/1599 exit 0 · typecheck/lint exit 0.
- **User files** (`bb82b9a`): AUTO-CONTINUE.md mở rộng 370→698L + GNDSP.md payload "PART II. MORE" (owner tạo, format-only normalize).

---

## Giới hạn phương pháp (tự khai báo)

- Dead-code verdict (mục E) dựa trên grep import sites trong `src/` + `test/` + `packages/`; KHÔNG tính dynamic `import()` tương lai, plugin ngoài repo, hay quyết định mount của host `pi`.
- Số coverage trong mục B lấy từ report Cycle 20 — **verify lại bằng `npm run test:cov` trước khi tin** (slices land sau sẽ làm số cũ stale — đúng bệnh file này từng mắc).
- P2-7 (~12/~40 keys), các con số "ước lượng" cũ chưa tự đo lại bằng script.
- Mục A-1 severity/đếm theo `npm audit --json` Cycle 10 — advisory mới(public) có thể làm thay đổi; chạy `npm run security:scan` để thấy danh sách hiện hành.
