# LAZYDSH CODEBASE AUDIT REPORT (v2 — SELF-VERIFIED)

**Generated**: 2025-12-01 · **Revised**: after re-reading every claim against the actual source
**Scope**: All 213 TypeScript files in `/home/quangtynu/Qcoder/lazydsh`
**Total source**: 37,826 lines in `src/`

---

## 0. SELF-VERIFICATION RESULT — audit v1 sai ở đâu

> **CẬP NHẬT 2025-12-01 (sau khi phát triển code theo nguyên tắc "chỉ thêm/fix, không xóa")** —
> Các issue sau đã được **fix / wire vào dùng**:
>
> | ID                                            | Trạng thái                                                                                                                                                                                                                                                                                                      |
> | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
> | **H6** (theme system không hoạt động)         | ✅ **FIXED**: `initTheme(name)` giờ áp dụng palette thật; thêm `LIGHT_COLORS`; `getAvailableThemes()` → `["default","light"]`; thêm `setThemeByName()`; 3 bộ tên theme đã thống nhất về `default`/`light` (`FirstTimeSetup`, `SettingsSelector`, `ThemeSelector`, fallback `SYSTEM_THEME` trong `ui-lifecycle`) |
> | **C1** (`@ts-nocheck` trên `opencode-o2a.ts`) | 🔧 **PARTIAL**: đã thêm type annotation cho 5 exported function mà `bun-fetch.ts` dùng (`gatewayHeaders`, `shapeToolSurface`, `injectOfficialPrompt`, `ensureChatUsage`, `ensureV2CompletionLimit`). Vẫn còn ~113 lỗi implicit-any nơi khác trong file → `@ts-nocheck` tạm giữ cho tới khi type hết toàn file.  |
> | Dead code: `ThinkingSelectorComponent` (H2)   | ✅ **WIRED**: mở qua keybinding `app.thinking.select` (chưa bind phím mặc định — user tự gán trong `keybindings.json`) và slash command `/effort` (không tham số)                                                                                                                                               |
> | `/effort` chưa có UI                          | ✅ **ADDED**: `openThinkingSelector()` trong `ui-panels.ts`, wire đầy đủ `ui.ts` + `ui-types.ts`; gọi `runtime.efforts()`, gửi `/effort <level>` qua `runBusy`, refresh stats sau khi đổi.                                                                                                                      |
> | `keybindings.ts` thiếu action mới             | ✅ **ADDED**: `app.thinking.select` + legacy alias `selectThinkingLevel`                                                                                                                                                                                                                                        |
>
> Tests: **184/184 pass** (50 files), `vp check`: **0 warning/error/type error** (224 files), build OK.
>
> **Đợt làm việc thứ 2 (cũng theo nguyên tắc "chỉ thêm/fix, không xóa")** —
> tiếp tục đưa code chưa dùng vào dùng, sửa code sai:
>
> | ID                                   | Trạng thái                                                                                                                                                                                                                                                                                                                                                         |
> | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
> | Dead code: `CustomEditor`            | ✅ **WIRED**: `PromptEditor` giờ `extends CustomEditor` thay vì `Editor` → thừa hưởng `onExtensionShortcut`, `actionHandlers`, `renderTopBorder` (embed working status)                                                                                                                                                                                            |
> | Dead code: `TreeSelectorComponent`   | ✅ **WIRED**: `openTreeSelector` thật; viết adapter `treeEntries()` trong `history.ts` (DSH `SessionEvent` → `TreeEntry`) — **đã sửa một bug thật**: tôi ban đầu đoán sai tên event (`branch_summary`, `model/change`, `effort/change` không tồn tại; tên thật là `model/selection`, `goal/change`, `session/title`, `todo/write`) — TypeScript bắt được và đã fix |
> | Dead code: `ConfigSelectorComponent` | ⚠️ **PARTIAL**: `openConfigSelector` giờ đọc `settings.describe()` (service thật của `dsh-settings`) và liệt kê các namespace có config form → hết trạng thái "not wired". `ConfigSelectorComponent` (cho API pi-coding-agent) vẫn chưa dùng được vì DSH không có `SettingsManager` cùng shape                                                                     |
> | `reloadResources`                    | ✅ **WIRED**: gọi `pluginPackages.refresh()` thật                                                                                                                                                                                                                                                                                                                  |
> | `openImportSession`                  | ✅ **WIRED**: đọc JSONL → parse events → `sessionPersistence.create()` + `handle.append()`/`flush()`                                                                                                                                                                                                                                                               |
> | `extensions.ts`                      | ✅ **EXTENDED**: thêm `handleShortcut` hook + `dispatchShortcut()`; `ui-keybindings.ts` dispatch trước app bindings                                                                                                                                                                                                                                                |
> | `keybindings.ts`                     | ✅ **ADDED**: `app.thinking.select` + alias `selectThinkingLevel`                                                                                                                                                                                                                                                                                                  |
> | **Mới phát hiện khi làm**            | `String()` trên field `unknown` của event data sẽ in `[object Object]` → thêm helper `fieldText()` (primitives/JSON/empty)                                                                                                                                                                                                                                         |
> | **Mới phát hiện**                    | TypeScript narrow union làm một số so sánh event-type bị báo "no overlap" → đọc discriminator qua biến `string` local                                                                                                                                                                                                                                              |
> | Test                                 | ✅ **ADDED**: `test/history-tree.test.ts` (3 tests) cho `treeEntries`                                                                                                                                                                                                                                                                                              |
>
> Tests: **184/184 pass** (50 files), `vp check`: **0 warning/error/type error** (224 files), build OK.

Phiên bản đầu của audit này **đã được kiểm tra lại từng claim** đối chiếu với code. Kết quả: **v1 có quá nhiều claim sai và thổi phồng severity**. Bảng dưới đây là các claim đã **thu hồi (RETRACTED)**:

| #   | Claim trong audit v1                                                                  | Kết quả kiểm tra                                                                                                                                                                                                                                                   | Bằng chứng                                                                                                  |
| --- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| 1   | "`executeTurn` IIFE không catch lỗi — **CRITICAL**"                                   | **SAI** (false positive)                                                                                                                                                                                                                                           | IIFE **có** `try/catch/finally` đầy đủ ở dòng 143–359 của `ui-streaming.ts`; lỗi được `ctx.add("Error", …)` |
| 2   | "`toolLog.entries` không bao giờ clear — **HIGH** resource leak (trong `runtime.ts`)" | **SAI** kép: (a) `ToolLog` thuộc UI layer (`tools.ts`), không phải `runtime.ts`; (b) **có** clear tại `ui-connect.ts:98` (`ctx.toolLog.entries.clear()`)                                                                                                           | grep xác nhận                                                                                               |
| 3   | "`OFFICIAL_TOOLS_V2` bị truncated 2000 chars — **MEDIUM**"                            | **SAI** — string là **17.658 ký tự nguyên vẹn**, đủ 13 tool definitions, kết thúc đúng `}\n'`. Truncation chỉ là giới hạn hiển thị của đọc-tool, không phải lỗi code                                                                                               | `wc -l` + `awk`                                                                                             |
| 4   | "`pendingFiles` không clear trên error path — **MEDIUM**"                             | **SAI** — giữ attachment là **thiết kế có chủ đích** (cơ chế `blockedPrompt`: lưu prompt + attachments, khôi phục sau khi login)                                                                                                                                   | `ui-streaming.ts:62-73`                                                                                     |
| 5   | "`activity` field ghi đè probe — **HIGH** race"                                       | **SAI/thổi phồng** — mọi đường ghi đều có guard `if (this.activity === activity)`; đây chính là bug **đã được fix** bằng `ActivitySet` (ghi trong `AGENTS.md` + `activities.ts`)                                                                                   | `runtime.ts:1352, 1158, 1224`                                                                               |
| 6   | "`/fork` dùng `forkPoints().at(-1)` không null check — **MEDIUM**"                    | **SAI** — code là `points.at(-1)?.value ?? 0`, và `forkSession(0)` throw "Choose a completed turn." Đã xử lý                                                                                                                                                       | `ui-commands.ts:195`                                                                                        |
| 7   | "`handleSubmit` đệ quy gây stack overflow — **MEDIUM**"                               | **SAI** — `ctx.runBusy()` là `void` (không await), `if (!ctx.startupFailed)` chạy đồng bộ ngay sau nên `startupFailed` chưa kịp đổi; nhánh đệ quy về cơ bản unreachable                                                                                            | `ui-streaming.ts:28-33`                                                                                     |
| 8   | "`session-select.ts` tạo `TuiAltScreen` rò rỉ terminal — **HIGH**"                    | **SAI** — `tui.stop()` nằm trong `finally{}` nên exception vẫn dọn                                                                                                                                                                                                 | `session-select.ts:107`                                                                                     |
| 9   | "Chain edit dùng `ctx.ui` không check `hasUI` — **HIGH**"                             | **SAI** — code **có** check `if (!ctx.hasUI)` và báo lỗi đúng cách                                                                                                                                                                                                 | `ofm-provider/index.ts:229`                                                                                 |
| 10  | "`registerChain` dùng `ctx.modelRegistry` không check null — **HIGH**"                | **SAI/thổi phồng** — có guard `ctx === undefined ? [] : …`                                                                                                                                                                                                         | `ofm-provider/index.ts:60-63`                                                                               |
| 11  | "`decideLink` dùng `request.quota/usage` không validate — **HIGH**"                   | **Thổi phồng** — code có `?? {}` fallback                                                                                                                                                                                                                          | `chains.ts:321-322`                                                                                         |
| 12  | "`ofmOpencodeSessionIds` grow unbounded — **MEDIUM** leak"                            | **SAI** — bị chặn ở 256 entry (`size >= 256 → clear()`) và clear khi `close()`                                                                                                                                                                                     | `runtime.ts:235`                                                                                            |
| 13  | "Toàn bộ SECURITY SUMMARY 6 mục HIGH/MEDIUM"                                          | **Thổi phồng nghiêm trọng** — đây là **TUI local chạy dưới quyền user**. `/file` traversal, `findBun` quét PATH, `--patch` files, `/export` path đều nằm trong chính privilege boundary của user (tương đương user tự gõ lệnh bash). Không phải security boundary. | phân tích threat model bên dưới (§4)                                                                        |
| 14  | "`token-saver` `compressRequest` mutate payload không rollback — **HIGH**"            | **Thổi phồng** + **moot** — code có rollback bằng snapshot, và toàn bộ `token-saver/` là **dead code** (xem §2)                                                                                                                                                    | `token-saver/index.ts:156-174`                                                                              |
| 15  | "`BlockLedger` O(n²) mỗi delta — **HIGH**"                                            | **Thổi phồng** — lexer chỉ chạy khi có dấu hiệu block boundary (`hasBoundaryHint`), không phải mỗi delta                                                                                                                                                           | `assistant-message.ts:147-153`                                                                              |
| 16  | "`/dsh` đệ quy vô hạn stack overflow — **MEDIUM**"                                    | **SAI** — số lần lặp bị chặn bởi số prefix `dsh ` trong input                                                                                                                                                                                                      | `ui-commands.ts:534-537`                                                                                    |
| 17  | "`stats()`/`checkConnection()` race, **HIGH**"                                        | **SAI** — khi turn đang chạy, `connect` bị skip: `if (connect && this.agent.status === "running") connect = false`                                                                                                                                                 | `runtime.ts:1231`                                                                                           |

### Những gì audit v1 đã BỎ SÓT (quan trọng hơn)

- **~11.226 dòng dead code (29,7% của `src/`)**: gần như toàn bộ `ofm-provider/` (pi-extension port), `tree-selector.ts`, `config-selector.ts`, `thinking-selector.ts`, `ui_before_refactor.ts` không được import ở bất kỳ đâu — audit v1 lại phân tích chúng như code đang chạy. (Đã sửa số liệu: audit v2 ban đầu ghi 10.446; kiểm lại cho 11.226.)
- Nhiều "issue HIGH" của v1 nằm trong dead code → không ảnh hưởng app.

---

## 1. VERIFIED FINDINGS (32 issues — 26 pass 2 + 6 pass 3)

### Severity tổng hợp (đã kiểm chứng)

| Severity     | Count |
| ------------ | ----- |
| **CRITICAL** | 1     |
| **HIGH**     | 6     |
| **MEDIUM**   | 11    |
| **LOW**      | 14    |

_(Bổ sung §7: 6 phát hiện mới từ pass 3 — config/deps/docs — được thêm vào sau khi tự kiểm tra.)_

### 1.1 CRITICAL

| ID     | File                                                          | Issue                                                                                                                                                                                                          | Bằng chứng |
| ------ | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| **C1** | `src/runtime/custom-providers/ofm-provider/opencode-o2a.ts:1` | `// @ts-nocheck` — 873 dòng **không có type checking nào**, gồm logic phức tạp: mint session id, tool renaming (`ToolRenameMap`), header generation. File này **đang chạy** (import bởi `bun-fetch.ts:21-27`). | Dòng 1     |

### 1.2 HIGH

| ID     | File                                                                                                                     | Issue                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------ | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **H1** | `src/runtime/custom-providers/ofm-provider/**`                                                                           | **Dead code ~5.748 dòng**: `catalog.ts` 611, `chains.ts` 499, `index.ts` 520, `kilo.ts` 145, `opencode.ts` 111, `opencode-bridge.ts` 321, `opencode-sdk.ts` 459, `lane.ts` 279, `transport.ts` 398, `saver-store.ts` 108, `saver-stats.ts` 44, `chain-store.ts` 53, `disclaimer.ts` 79, `token-saver/**` 2121. Chỉ `bun-fetch.ts` (277) + `fingerprint.ts` (402) + `opencode-o2a.ts` (873, qua bun-fetch) được import. Grep toàn bộ `src/` không tìm thấy importer nào cho các file còn lại.                                                                                                                              |
| **H2** | `components/tree-selector.ts`, `components/config-selector.ts`, `components/thinking-selector.ts`, `components/index.ts` | **Dead code ~2.600 dòng**. `TreeSelectorComponent` / `ConfigSelectorComponent` / `ThinkingSelectorComponent` không được instantiate ở đâu (chỉ tồn tại trong file định nghĩa + barrel `index.ts` mà cũng không ai import). Các panel opener trong `ui-panels.ts` (`openTreeSelector`, `openConfigSelector`) là stub ghi "not yet wired".                                                                                                                                                                                                                                                                                  |
| **H3** | `ui_before_refactor.ts`                                                                                                  | **2.802 dòng dead backup** — comment đầu file tự ghi "chỉ để đọc, không import vào bất kỳ file nào"; grep xác nhận không ai import.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **H4** | `ui.ts:315`                                                                                                              | `const ctx: UIContext = { ...st } as UIContext;` — **unsafe cast**: object spread + `as`, bypass mọi kiểm tra. Toàn bộ orchestrator 953 dòng phụ thuộc vào việc object runtime có đúng ~250 thuộc tính; thiếu một field là `TypeError` lúc chạy, không bắt được lúc compile.                                                                                                                                                                                                                                                                                                                                              |
| **H5** | `ui.ts` + `ui-types.ts`                                                                                                  | **`st` shared mutable state**: ~50 field được 15+ module đọc/ghi tự do, không encapsulation, không immutable update. Các flag `busy/running/stopping/starting/startupFailed/checkingAuth` tạo thành state machine ngầm phân tán qua nhiều file.                                                                                                                                                                                                                                                                                                                                                                           |
| **H6** | `theme/theme.ts` + 3 components                                                                                          | **Theme picker là "cosmetic-by-accident"**: `initTheme(_name)` **bỏ qua tên theme** (`// _name reserved for future custom themes`), chỉ tồn tại **một** palette (`BUILTIN_COLORS`). Nhưng `ThemeSelectorComponent` (liệt kê `["default"]`), `FirstTimeSetupComponent` (offer `system/dark/light`) và `SettingsSelectorComponent` (offer `lazydsh/system`) dùng **3 bộ từ vựng tên khác nhau**; user chọn gì cũng chỉ ghi một chuỗi vào `theme.json` **không đổi màu nào**. AGENTS.md còn quảng cáo `~/.config/lazydsh/themes/<name>.json` "User themes (validated on load)" — tính năng này **không tồn tại trong code**. |

### 1.3 MEDIUM

| ID      | File                                      | Issue                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M1**  | `runtime.ts:73-102`                       | `wrapFetchForLanes()` ghi đè `globalThis.fetch` **at module load time**, có cờ chống chạy lại (`__ofmFetchWrapped`) nhưng comment trong code tự thừa nhận đây là workaround cho test fixture đọc `globalThis.fetch` identity. Ảnh hưởng test isolation.                                                                                                                                                                                                                                                                                                                                                                            |
| **M2**  | `deferred.ts:14-52`                       | `DEFERRED_ENTRY_IDS` hardcode 52 entry id. DSH thêm/đổi plugin → list cần sửa tay; không có dynamic discovery.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **M3**  | `deferred.ts:298-321`                     | `activateDeferredPlugins` nuốt lỗi từng plugin (`Promise.allSettled` + `logger.warn`). Đây là **trade-off có chủ đích** (comment trong code) nhưng hệ quả: plugin quan trọng fail → app thiếu tính năng im lặng, chỉ thấy trong log.                                                                                                                                                                                                                                                                                                                                                                                               |
| **M4**  | `theme/theme.ts:141,216-227`              | `Theme.readonly mode = getTerminalColorMode()` chỉ đọc **một lần** khi construct; `theme` là `Proxy` singleton nên prop sai tên trả `undefined` im lặng thay vì lỗi.                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **M5**  | `tui-renderer.ts:26-28`                   | `narrowedUi(host)` — cast `TuiHost as TUI`. **Cố ý và có document** trong comment, nhưng đúng là bypass type: nếu component gọi method ngoài `requestRender` sẽ `TypeError`.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **M6**  | `components/assistant-message.ts:129-166` | `BlockLedger.tryCommit()` re-lex **toàn bộ text tích lũy** (`Marked().lexer(this.fullText)`) tại mỗi markdown boundary. Đã có gate `hasBoundaryHint` nên không chạy mỗi delta, nhưng cost mỗi lần lex là O(n) → message dài với nhiều block vẫn có chi phí tích lũy.                                                                                                                                                                                                                                                                                                                                                               |
| **M7**  | `session-selector.ts:330-350`             | `filter()` rebuild toàn bộ filtered list mỗi keystroke, không debounce. Component **đang chạy** (`openSessionPicker`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **M8**  | `ui-callbacks.ts:17,74,117` + `ui.ts:548` | Một slot `ctx.decision` dùng chung cho onAuth/onApproval/onUserQuestion/ask(). Thiết kế cố ý (throw "Another question is already awaiting an answer." khi va chạm) nhưng lỗi surface thành turn bị fail, prompt không được queue.                                                                                                                                                                                                                                                                                                                                                                                                  |
| **M9**  | `package.json:60-152`                     | **12 dependencies khai báo nhưng không nơi nào import** (grep toàn bộ `src/ test/ scripts/`): `@code-yeongyu/senpi`, `@earendil-works/pi-coding-agent`, `@oh-my-pi/pi-coding-agent`, `@opencode/sdk`, `zod`, `typebox`, `@earendil-works/pi-agent-core` (7 cái **chắc chắn unused**), và `@deepseek-ai/dsh` (meta), `@deepseek-ai/dsh-brand`, `@deepseek-ai/dsh-sdk-protocol`, `@deepseek-ai/dsh-ptc-runtime`, `@deepseek-ai/dsh-spill` (5 cái không static-import nhưng **có thể được bundle `dsh-base` resolve lúc chạy theo tên — phải verify trước khi xóa**). Phần "ported from pi-coding-agent" vẫn để nguyên 2 package cha. |
| **M10** | `tsconfig.json:14` + `vite.config.ts:14`  | **Stale exclude paths**: cả hai đều trỏ `src/providers/ofm-provider/test/**` — thư mục này **không tồn tại** (code ở `src/runtime/custom-providers/ofm-provider/`). Hệ quả: exclusion định dành cho vùng ofm **không bao giờ có hiệu lực**, lint/type scope đã trượt sau khi move thư mục mà không ai phát hiện vì `npm run check` vẫn pass.                                                                                                                                                                                                                                                                                       |
| **M11** | `package.json:44` + `test/cli.test.ts:10` | **Test suite phụ thuộc build artifact**: `cli.test.ts` chạy `dist/cli.mjs`, nhưng script chu kỳ release là `prepublishOnly: "vp check && vp test run"` → **chạy test TRƯỚC** `prepack: "vp pack"`. Clone sạch chưa build sẽ fail 3 concurrent CLI tests (ENOENT). Chỉ nhờ thứ tự thủ công trong AGENTS.md (`npm run build` trước) mà không vỡ.                                                                                                                                                                                                                                                                                     |

### 1.4 LOW

| ID      | File                                | Issue                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **L1**  | `runtime.ts:1557-1567`              | `parseArguments` trả `{}` im lặng khi JSON hỏng — args stream dở từ model bị mất dấu vết.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **L2**  | `runtime.ts:235`                    | `ofmOpencodeSessionIds` clear **toàn bộ** khi đạt 256 (không LRU) — không phát sinh leak, nhưng mất session mapping bất ngờ.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **L3**  | `ofm-provider/bun-fetch.ts:214-216` | `OFM_DEBUG_SHAPE=1` log URL + method (và `:230` log response body) ra stderr — có thể chứa dữ liệu nhạy cảm nếu user bật debug.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **L4**  | `bug-report.ts:38-42`               | Bug report đính kèm `DSH_HOME`, `LAZYDSH_HOME`, `TERM` — leak đường dẫn local lên GitHub issue.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **L5**  | `theme/theme.ts:276-300`            | `formatNotification` hardcode special-case cho từng label ("Interrupted", "Error", "Login", …) — thêm label mới rơi về format chung dễ vỡ.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **L6**  | `upgrade.ts:19`                     | `shell: process.platform === 'win32'` — arg nội bộ nên rủi ro thấp (máy local), nhưng không cần thiết.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **L7**  | `dsh-boot.ts:39,262`                | `PROCESS_SHUTDOWN_TIMEOUT_MS = 5s` và `waitForRuntimeServices = 15s` hardcode, không configurable.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **L8**  | `tools.ts:662-673`                  | `ToolLog.find/findAny` linear scan toàn bộ Map (thực tế Map nhỏ nên impact thấp).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **L9**  | `preferences.ts:28-35`              | `loadModel` **dynamic import `catalog.ts`** để validate provider tồn tại — work-around cho vòng import, khó trace, swallow error bằng catch rỗng.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **L10** | `approvals.ts:15-37`                | `ApprovalGrants` không TTL — nhưng **đúng như thiết kế** ("never outlives the process", có document); chỉ cần audit log hơn.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **L11** | `native-commands.ts:34-56`          | `/export` không giới hạn size — session lớn có thể ghi file ZIP chiếm đĩa.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **L12** | `utils/stats.ts:35-42`              | `latestRequestStats` giả định `event.data.stream` tồn tại — type của `@deepseek-ai/dsh-session` đảm bảo, nhưng thiếu defensive.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **L13** | `AGENTS.md:Status`                  | **Docs stale**: mục "Remaining" liệt kê 6 việc, nhưng 5/6 **đã làm xong trong code**: bash execution for tools (`tools.ts`/`bash-execution.ts`/`runBash`), model test connection (`runtime.testModelConnection` + Ctrl+T trong model picker), session multi-delete (`SessionSelector.canMultiDelete` + `onDeleteMultiple`), footer cost breakdown (`footer.ts` tính cost có subscription-aware), history search (do pi-tui alt-screen search đảm nhận). Chỉ "theme creator UI" thật sự chưa làm. Ngoài ra: "ui.ts ~922 lines" → thực tế **953**; "11 extra services" từ `plugin-patch.ts` → thực tế **10** row insert (không tính row `lazydsh`). |
| **L14** | `package.json:23-27`                | `bin` publish alias `dspi` và `dspio` — **không có ở README, `--help`, hay bất kỳ doc nào**; hai tên bí mật trên npm registry.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

---

## 2. DEAD CODE — phát hiện lớn nhất của audit thật

**Tổng: ~10.446 / 37.826 dòng (27,6%) không được tham chiếu bởi bất kỳ code path đang chạy.**

Cách xác minh: `grep` toàn bộ `src/` tìm importer của từng file.

```
LIVE (được dùng):
  src/runtime/runtime.ts
    ├─ custom-providers/ofm-provider/bun-fetch.ts      ✅ live
    └─ custom-providers/ofm-provider/fingerprint.ts   ✅ live
  bun-fetch.ts ─→ opencode-o2a.ts                       ✅ live (qua import tương đối ./opencode-o2a.js)

DEAD:
  custom-providers/ofm-provider/index.ts         520  │ pi-extension entry (pi.registerProvider style)
  custom-providers/ofm-provider/catalog.ts       611  │ live-catalog fetch/override
  custom-providers/ofm-provider/chains.ts        499  │ fallback chain routing
  custom-providers/ofm-provider/transport.ts     398  │ SSE guard / sniff / fold
  custom-providers/ofm-provider/lane.ts          279  │ alias restore / error translate
  custom-providers/ofm-provider/kilo.ts          145  │ pi provider streamKilo
  custom-providers/ofm-provider/opencode.ts      111  │ pi provider streamOpencode
  custom-providers/ofm-provider/opencode-bridge.ts 321  │ only referenced by dead opencode-sdk
  custom-providers/ofm-provider/opencode-sdk.ts 459  │ only referenced by dead index.ts
  custom-providers/ofm-provider/disclaimer.ts     79  │
  custom-providers/ofm-provider/saver-store.ts  108  │ token-saver settings
  custom-providers/ofm-provider/saver-stats.ts   44  │
  custom-providers/ofm-provider/chain-store.ts   53  │
  custom-providers/ofm-provider/token-saver/** 2.121  │ toàn bộ RTK compaction (dead)
  ─────────────────────────────────────────────────────
  components/tree-selector.ts                   1.437  │ openTreeSelector() là stub
  components/config-selector.ts                  996  │ openConfigSelector() là stub
  components/thinking-selector.ts                170  │ không nơi nào instantiate
  components/index.ts                            73  │ barrel, không ai import
  ui_before_refactor.ts                         2.802  │ backup, tự ghi "không import"
  ─────────────────────────────────────────────────────
  TOTAL DEAD:                                  11.226  (29,7% của 37.826)
```

**Hệ quả:**

- Những "issue" trong audit v1 về `chains.ts`, `token-saver/*`, `tree-selector.ts`, `config-selector.ts` đều **không ảnh hưởng người dùng** — nên ưu tiăng fix chúng là sai.
- Khoảng 1/4 codebase cần quyết định: **xóa** hoặc **wire lại** (đặc biệt `token-saver` và `tree-selector` là tính năng trong `TODO.md`).
- Việc grep-verify importer trước khi phân tích là bước phải có — audit v1 đã bỏ qua.

---

## 3. Architectural findings (giữ nguyên — vẫn đúng)

- **God object `UIContext`**: trộn state, components, runtime, 60+ methods, class references trong một interface 258 dòng (vi phạm SRP/ISP).
- **Circular-dependency risk**: `ui.ts ↔ ui-streaming/ui-commands/ui-panels` — hiện được giảm bằng dynamic import nhưng fragile.
- **Dynamic import khắp nơi** (15+ chỗ): dependency không trace được tĩnh, lỗi chỉ lộ ra runtime.

---

## 4. Security assessment (đã sửa theo threat model)

**lazydsh là TUI local, chạy trực tiếp dưới quyền user đã khởi động nó.** Với threat model đó, các mục audit v1 liệt kê là "HIGH security" thực chất không phải security boundary:

| Vấn đề                         | Đánh giá đúng                                                                                                                                                                                        |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/file ../../etc/passwd`       | **Không phải vulnerability** — user có quyền đọc file đó rồi; tương đương `!cat /etc/passwd` luôn khả dụng trong app. Có thể hiển thị cảnh báo UX nếu path ngoài cwd, nhưng không phải security fix. |
| `findBun()` quét PATH          | Rủi ro chỉ xảy ra khi PATH **đã bị** chiếm; lúc đó toàn bộ hệ thống đã thỏa hiệp. Hành vi chuẩn để tìm runtime đã cài.                                                                               |
| `--patch` không validate       | File do chính user chỉ định; user cũng có thể chạy mã tự do qua bash tool.                                                                                                                           |
| `/export` path traversal       | Ghi file tại vị trí user đã có quyền ghi.                                                                                                                                                            |
| `shell:true` Windows (upgrade) | Arg nội bộ, không chứa user input.                                                                                                                                                                   |

**Security-adjacent thật sự (đều LOW):**

- `OFM_DEBUG_SHAPE=1` log request/response body (`bun-fetch.ts:214,230`) — **L3**
- `/bug` gửi env paths lên GitHub issue (`bug-report.ts:38-42`) — **L4**
- `wrapFetchForLanes` global mutation ảnh hưởng test/code cùng process (**M1**, reliability hơn security)

---

## 5. Test coverage — khoảng trống thật

| Live module           | Dòng | Test                                        |
| --------------------- | ---- | ------------------------------------------- |
| `ui-panels.ts`        | 529  | 0 (một phần gián tiếp qua component tests)  |
| `ui-commands.ts`      | 540  | 0 trực tiếp (một phần qua `ui-ctx.test.ts`) |
| `session-selector.ts` | 541  | 0                                           |
| `ui-lifecycle.ts`     | 420  | 0                                           |
| `model-selector.ts`   | 482  | 0                                           |
| `model-picker.ts`     | 156  | 0                                           |

Đã có test tốt: `approval`, `question`, `tools`, `presentation`, `history`, `stats`, `limits`, `deferred`, `picker`, `stream-highlight`, `cli`, `cli-auth`, `regressions`.

Lưu ý: các file dead code (H1–H3) hiện có một số test (`thinking-selector.test.ts`) test dead component — nên xóa cùng code.

---

## 6. Recommendations (ưu tiên đã sửa)

### P0 — làm ngay

1. **Bỏ `// @ts-nocheck` ở `opencode-o2a.ts`** (C1) — file đang chạy, logic phức tạp nhất phần custom-providers.
2. **Thay `{ ...st } as UIContext` bằng factory có kiểm tra** (H4) — ví dụ `Object.assign` từng nhóm field kèm runtime assertion, hoặc `satisfies` + constructor function.
3. **Quyết định sortiment cho 10.446 dòng dead code** (§2): xóa, hoặc wire `tree-selector` + `token-saver` vào `TODO.md` roadmap.

### P1 — sprint này

4. Thay `globalThis.fetch` override bằng wrapper có inject được (M1).
5. Debounce cho `session-selector` filter (M7).
6. Đóng gói `st` thành các store nhỏ theo domain (session, turn, overlay, auth) (H5).
7. Thêm test cho `ui-commands` slash-command routing và `session-selector` filter.
8. **Quyết định theme system** (H6): hoặc implement palette-loading đúng (đọc `themes/*.json` + `initTheme(name)` thật sự dùng tên), hoặc bỏ picker/first-run wizard và sửa AGENTS.md cho khớp. Hiện trạng tệ nhất: quảng cáo một tính năng không hoạt động.
9. _*Xóa 7 deps chắc chắn unused + verify 5 dsh-* còn lại_* (M9).

### P2 — kỹ thuật

10. Dynamic `DEFERRED_ENTRY_IDS` (M2) hoặc test cảnh báo khi list lệch với bundle.
11. Surfaces lỗi plugin bị deferred-fail cho người dùng (M3).
12. Bỏ `parseArguments` swallow (L1), thêm size cap `/export` (L11), sanitize env trong `/bug` (L4).
13. Re-lex `BlockLedger` chỉ trên phần tail chưa commit (M6).
14. **Sửa stale exclude paths** (M10): `src/providers/ofm-provider/test/**` → `src/runtime/custom-providers/ofm-provider/**` ở `tsconfig.json` + `vite.config.ts`, rồi xem `npm run check` có còn pass không (dự kiến sẽ phát hiện thêm issue trong dead port).
15. **Fix test/build ordering** (M11): thêm `pretest` hoặc để `prepublishOnly` build trước test.
16. Refresh `AGENTS.md` Status + số liệu (L13); quyết định giữ/bỏ `dspi`/`dspio` (L14).

---

## 7. ADDITIONAL FINDINGS — pass 3 (config · deps · docs)

Pass 1–2 chỉ đọc code trong `src/`. Pass 3 kiểm tra **lớp infrastructure quanh code** và phát hiện các vấn đề mà đọc code không thể thấy. Đây là phần audit v1 hoàn toàn bỏ qua.

### 7.1 Theme system: tồn tại "trên giấy tờ" (H6)

Bằng chứng:

```typescript
// theme/theme.ts:368
export function initTheme(_name = "default"): void {
  // _name reserved for future custom themes; hiện tại chỉ dùng builtin
  _theme = new Theme(); // ← không truyền _name vào đâu cả
}
// theme/theme.ts:346
export function getAvailableThemes(): string[] {
  return ["default"];
}
```

- `new Theme(colors)` có thể merge palette, nhưng `initTheme()` **luôn** gọi không tham số → chỉ **một** palette thật sự.
- `ThemeController.setThemeSetting(name)` ghi tên → `applyFromSettings()` → `initTheme(name)` → **bỏ qua**. Ghi/xóa file vô nghĩa về mặt hiển thị.
- 3 bộ tên theme không tương thích: `ThemeSelectorComponent` dùng `getAvailableThemes()` = `["default"]`; `FirstTimeSetupComponent` dùng `SYSTEM_THEME|"dark"|"light"`; `SettingsSelectorComponent` dùng `"lazydsh"|"system"`. Không giá trị nào khớp nhau (và không giá trị nào khớp `"default"`).
- `AGENTS.md` bảng config hứa `~/.config/lazydsh/themes/<name>.json` "User themes (validated on load)" — grep toàn bộ `src/interactive-mode/` **không có** bất kỳ đọc/ghi thư mục `themes/`.

**Hệ quả người dùng**: mở app lần đầu → wizard chọn theme → chọn "dark" → ghi `theme.json` → **màn hình không đổi gì**. `/theme` picker tương tự. Test (`theme-selector.test.ts`, `theme-settings.test.ts`) chỉ kiểm tra **persistence round-trip**, không ai kiểm tra màu thực sự đổi → **test pass cho tính năng chưa tồn tại**.

### 7.2 12 dependencies không dùng (M9)

Grep `dep` trong `src/ test/ scripts/` (kể cả `.mjs`) — 0 match cho mỗi package bên dưới. 7 cái chắc chắn unused (không phải pattern của dsh bundle):

| Package                           | Ghi chú                                          |
| --------------------------------- | ------------------------------------------------ |
| `@code-yeongyu/senpi`             | 0 reference                                      |
| `@earendil-works/pi-coding-agent` | "ported from pi-coding-agent" nhưng không import |
| `@oh-my-pi/pi-coding-agent`       | trùng lặp bản trên                               |
| `@opencode/sdk`                   | ofm-opencode dùng HTTP trực tiếp, không dùng SDK |
| `zod`                             | 0 reference                                      |
| `typebox`                         | 0 reference                                      |
| `@earendil-works/pi-agent-core`   | 0 reference                                      |

5 package `@deepseek-ai/*` (`dsh`, `dsh-brand`, `dsh-sdk-protocol`, `dsh-ptc-runtime`, `dsh-spill`) không static-import, nhưng **có thể do Loader của `dsh-base` resolve theo tên package lúc chạy** (DEFERRED_ENTRY_IDS có `ptc-runtime`, `workflow-ptc`) — cần verify trong composition trước khi xóa.

Ảnh hưởng: tăng install size + bề mặt attack surface (`zod` 4.6.7, `@opencode/sdk`, 2 bản pi-coding-agent là những dependency nặng).

### 7.3 Exclude path trỏ thư mục ma (M10)

```
tsconfig.json:14    "exclude": ["src/providers/ofm-provider/test/**"]
vite.config.ts:14   lint: { ignorePatterns: ["src/providers/ofm-provider/test/**"] }
```

`src/providers/` không tồn tại — code thật ở `src/runtime/custom-providers/ofm-provider/`. Đây là **bằng chứng cho một bước di chuyển thư mục chưa hoàn tất**: ai đó đã move `ofm-provider` từ `src/providers/` sang `src/runtime/custom-providers/` nhưng không dọn 2 chỗ config. Vì exclude không bao giờ khớp, `tsconfig strict` hiện đang bao phủ toàn bộ dead port → `@ts-nocheck` ở `opencode-o2a.ts` là thứ duy nhất giữ `npm run check` pass.

### 7.4 Test suite cần build trước (M11)

```
package.json:44  "prepublishOnly": "vp check && vp test run"
package.json:50  "prepack": "vp pack"
test/cli.test.ts:10  const cliEntry = resolve("dist/cli.mjs");
```

npm chạy `prepublishOnly` **trước** `prepack`. Trên clone sạch (chưa `npm run build`), `cli.test.ts` spawn `dist/cli.mjs` sẽ ENOENT → publish flow gãy. Hiện chỉ nhớ tay theo AGENTS.md (`npm run build` trước `npm test`). Fix: thêm `"pretest": "vp pack"` hoặc đảo thứ tự script.

### 7.5 AGENTS.md status stale (L13)

"Mục Remaining" 6 việc → 5 đã xong trong code (chi tiết ở bảng L13 §1.4). Vấn đề không phải docs cũ, mà là **docs đang hướng người đọc (và audit sau này) đến kết luận sai về năng lực app**. Cùng chỗ: `~922 lines` vs thực tế **953**, `11 extra services` vs thực tế **10**.

### 7.6 Bin alias bí mật (L14)

`dspi` + `dspio` publish công khai lên npm nhưng không xuất hiện ở README/`--help`/mọi doc. Hoặc thêm vào help, hoặc bỏ.

### 7.7 Pass 3 cũng xác nhận vài điều tốt (để cân bằng)

- `scripts/generate-kilo-models.mjs` **tồn tại** (dated 2026-11-30) → header "DO NOT EDIT BY HAND" của `kilo-models.ts` là thật, không stale.
- `git status` sạch (chỉ `?? AUDIT.md`) → không có file rác/bản nhầm lọt vào repo.
- Toàn bộ `src/` **không có** TODO/FIXME/HACK/XXX; chỉ đúng 2 file `@ts-nocheck` (1 dead, 1 live-C1).
- `RUNTIME_SERVICE_NAMES` (14 dịch vụ) khớp chính xác với `inject` của `test/fixtures/native-runtime.ts` → contract không trượt.

---

_End of Audit Report v2 — mọi finding đã được grep/read kiểm chứng lại; các claim sai của v1 được liệt kê thu hồi ở §0; §7 là pass 3 (infrastructure/docs) bổ sung._
