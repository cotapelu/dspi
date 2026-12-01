# LAZYDSH CODEBASE AUDIT REPORT (v3 — FULL RE-READ)

**Generated**: 2026-12-01 · **Method**: đọc trực tiếp **toàn bộ file `.ts` trong `src/`** (~150 file, mọi dòng) + grep xác minh importer/usage cho từng claim. Không suy đoán từ tên file.
**Scope**: `src/` (runtime · interactive-mode · utils · custom-providers), `test/` (52 file), `scripts/`, config gốc.
**Baseline**: AGENTS.md cập nhật (201/201 tests, 52 files; `ui.ts` 953 dòng; `plugin-patch` 10 service rows).

---

## 0. TỰ KIỂM CHỨNG — claim của audit v2 đã LỖI THỜI (thu hồi)

Audit v2 (và các đợt làm việc sau đó) đã fix/wire một số finding. Kiểm tra lại trên code **hiện tại**:

| Claim trong v2                                        | Trạng thái thực tế (đã đọc code xác minh)                                                                                                                                                          |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **H6** "theme system không hoạt động"                 | ⚠️ **MỘT PHẦN đã fix**: `initTheme(name)` giờ dùng `LIGHT_COLORS` thật, có `default`/`light`. **NHƯNG** auto pair `"light/dark"` vẫn là stub (§2-B8) và user-themes dir vẫn không tồn tại (§2-M6). |
| **H2** dead `ThinkingSelectorComponent`               | ✅ **ĐÃ WIRED**: `openThinkingSelector()` + `/effort` + keybinding `app.thinking.select`. Thu hồi.                                                                                                 |
| **H2** dead `TreeSelectorComponent`                   | ✅ **ĐÃ WIRED** (`openTreeSelector` + `treeEntries`). **Nhưng bản wire có bug thật** (§2-M1, §2-M2, §2-B2).                                                                                        |
| **H4** `{ ...st } as UIContext` unsafe cast           | ✅ **ĐÃ FIX** bằng `createAliasedContext()` (accessor alias vào `st`). Thu hồi. Còn lại type-hole nhỏ `donePromise/finish` (§4-L5).                                                                |
| **M11** test suite phụ thuộc `dist/`                  | ✅ **ĐÃ FIX**: `package.json` có `"pretest": "vp pack"`. Thu hồi.                                                                                                                                  |
| **M6** `BlockLedger` re-lex O(n²)                     | ✅ **ĐÃ FIX** (lex chỉ tail chưa commit). Thu hồi.                                                                                                                                                 |
| **L8** `ToolLog.find/findAny` O(n)**                  | ✅ **ĐÃ FIX** (reverse-index `byCallId`). Thu hồi.                                                                                                                                                 |
| **M9** 12 deps unused                                 | ✅ vẫn đúng, **và thêm**: `diff`/`@types/diff` giờ chỉ được **dead file** `diff.ts` dùng (§5).                                                                                                     |
| **M10** stale exclude paths (`src/providers/...`)     | ⚠️ **VẪN CÒN**: `tsconfig.json:14` + `vite.config.ts:14` vẫn trỏ thư mục ma — chưa sửa.                                                                                                            |
| **C1** `opencode-o2a.ts` `@ts-nocheck`                | ⚠️ **VẪN CÒN** — file 891 dòng **đang live** (import bởi `bun-fetch.ts:21-27`) không có type checking.                                                                                             |
| **§0 v1-retracts** (IIFE có catch, toolLog có clear…) | ✅ vẫn đúng, giữ nguyên.                                                                                                                                                                           |

---

## 1. TỔNG QUAN MỨC ĐỘ

| Severity | Count | Ghi chú                                                                                                                                     |
| -------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| CRITICAL | 1     | `@ts-nocheck` file live 891 dòng                                                                                                            |
| HIGH     | 9     | Paid-Kilo auth hỏng, keybinding chết, fmtAge, double-probe, prompt dropped, ofm-guards không mount, crash git, theme-auto stub, SIGINT race |
| MEDIUM   | 18    | NaN tree, leafId mismatch, search re:, space nuốt, modified=createdAt, guard sai, token thiếu, dead config-selector…                        |
| LOW      | 15    | leak nhỏ, type-holes, deps, docs drift, lint                                                                                                |

**Dead code**: ~9.600 / ~37.800 dòng (**~25%**) — xác minh bằng grep importer (§5).

---

## 2. FINDINGS CHI TIẾT

### 2.1 CRITICAL

| ID  | File                                                          | Issue                                                                                                                                                                                                                                                                                                                              | Bằng chứng                   |
| --- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| C1  | `src/runtime/custom-providers/ofm-provider/opencode-o2a.ts:1` | `// @ts-nocheck` — **891 dòng logic phức tạp nhất của phần custom-providers** (mint session id theo thuật toán descending-time của OpenCode v2, `ToolRenameMap`, header/trace shape, tool rename) **không có type checking nào**, và file **đang chạy** (qua `bun-fetch.ts`). Một typo ở `ses_` shape = 403 FreeTierError im lặng. | dòng 1; `bun-fetch.ts:21-27` |

### 2.2 HIGH

| ID  | File                                                                                                              | Issue                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | `src/runtime/runtime.ts:64-99`                                                                                    | **Route `kilo` TRẢ PHÍ bị xóa Authorization → login không bao giờ được.** `wrapFetchForLanes()` xóa header `authorization` cho **mọi** URL chứa `api.kilo.ai/api/gateway`, gồm cả route `KILO_PROVIDER_ID` (có `KILO_API_KEY`). Chính `lane.ts:162-164` mô tả hậu quả: _"a placeholder token is a 401 INVALID_TOKEN there"_. Hook `llm-pi-ai/request-headers` (`runtime.ts:224-226`) chỉ xóa cho `OFM_KILO_PROVIDER_ID` → **bằng chứng ý định chỉ free lane**; wrapper mức fetch lại xóa cả paid. Fix: gate theo provider/route, không theo URL substring.      |
| B2  | `components/tree-selector.ts:988,1243,1318` · `components/scoped-models-selector.ts:309`                          | **Keybinding `app.*` chết hoàn toàn** trong TreeSelector và ScopedModelsSelector: cả hai dùng `getKeybindings()` của **pi-tui** (chỉ biết `tui.*`). Chính repo tự ghi nhận ở `keybindings.ts:288-297`: _"pi-tui's own getKeybindings() only knows the TUI bindings, so app actions must resolve through this manager"`. → Ctrl+D/T/U/L/A/O (tree filters), Ctrl+Left/Right (fold), Ctrl+X (copy), Ctrl+S (save scoped), Ctrl+A (enable all), Alt+Up/Down (reorder) **không bao giờ fire**. Fix: đổi import sang `getAppKeybindings()`.                          |
| B3  | `components/session-selector.ts:57-70`                                                                            | **`formatAge()` sai đơn vị**: `mins` tính theo _phút_ nhưng `hours = Math.floor(mins / 3_600_000)`, `days = Math.floor(mins / 86_400_000)` → **luôn = 0**. Mọi session > 60 phút hiện `0h`; sort "Recent" cũng vô nghĩa. Bản đúng (`formatSessionDate`) tồn tại trong `session-selector-search.ts:36` nhưng không ai dùng.                                                                                                                                                                                                                                      |
| B4  | `interactive-mode/ui-commands.ts:61-90` + `ui-streaming.ts:46-74`                                                 | **Double credential-probe mỗi lần gửi prompt**: `handleSubmit` → `handleSlashCommand` (đã gọi `runtime.credentialSource()` cho plain text) → trả `handled:false` → `handleSubmit` **gọi lại lần nữa** với logic announce/blockPrompt gần trùng lặp. Với provider có `apiKey.check` (đọc env/exec, có thể network) là 2× chi phí mỗi lượt gửi.                                                                                                                                                                                                                   |
| B5  | `interactive-mode/ui-streaming.ts:22-34`                                                                          | **Prompt bị NUỐT sau boot thất bại**: `void ctx.runBusy(runAfterFirstPaint…)` là async; ngay sau đó `if (!ctx.startupFailed) ctx.editor.onSubmit?.(text)` chạy đồng bộ khi `startupFailed` vẫn `true` → resubmit không bao giờ xảy ra, text vừa gõ mất. Bug kéo dài từ trước refactor (`ui_before_refactor.ts:1484-1493`).                                                                                                                                                                                                                                      |
| B6  | `runtime/custom-providers/ofm-provider/**`                                                                        | **~5.760 dòng guard của free lane được viết nhưng KHÔNG MOUNT** (§5). Hệ quả không chỉ là dead code: route `ofm-opencode`/`ofm-kilo` live chỉ có static headers + hook `request-headers`; **thiếu** payload fingerprint (`applyFingerprint`: rename tool khỏi gate slot `read`/`shell`, `<env>` block, tool_choice fix), DSML scrubber, `sseGuard` (đọc body theo _shape_, fix dsh issue #6), idle watchdog (issue #460), `friendlyMessage`/`transportCause`, token-saver, fallback chains → lane live vẫn phơi nhiễm đúng các lỗi mà các guard sinh ra để sửa. |
| B7  | `interactive-mode/footer-data-provider.ts:65-86`                                                                  | **Crash tiềm ẩn**: `spawn("git", …)` **không có `child.on("error")`** → máy không có git (hoặc EACCES/EPERM) → EventEmitter `'error'` không listener → uncaught exception giết TUI. Cũng không `child.kill()` khi `dispose()` → rò process con.                                                                                                                                                                                                                                                                                                                 |
| B8  | `interactive-mode/theme/theme.ts:416-427,477-491` + `components/theme-selector.ts:60-69` + `ui-panels.ts:196-202` | **Theme "auto (follow terminal)" là stub**: `setThemeByName` chỉ nhận `default`/`light`; `initTheme("light/dark")` rơi về palette dark; `waitForTerminalColors/disableAutoSync/rebindTui` là **no-op**. Nhưng picker vẫn hiện "auto (follow terminal)" và báo _"follows terminal"_. Test `theme-settings.test.ts` còn khóa round-trip cặp `"light/dark"` mà không ai parse. Người dùng chọn auto → không bao giờ đổi theme.                                                                                                                                     |
| B9  | `runtime/dsh-boot.ts:165-170` ↔ `interactive-mode/ui.ts:919-921,951`                                              | **Hai chủ sở hữu SIGINT**: `dsh-boot` (`shutdown.interrupt` → dispose → `process.exit(130)`) đăng ký listener **trước** `ui.ts` (`stop()` graceful). Race: `process.exit` có thể cắt trước khi `tui.stop({preserveScreen:true})` chạy → terminal có thể bị bỏ lại ở alt-screen/mouse-capture.                                                                                                                                                                                                                                                                   |

### 2.3 MEDIUM

| ID  | File                                                           | Issue                                                                                                                                                                                                                                                                                                                                                                             |
| --- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1  | `history.ts:185-192` ↔ `components/tree-selector.ts:823`       | `/tree` hiện **"[compaction: NaN tokens]"**: `treeEntries` không set `tokensBefore`, selector đọc `entry.tokensBefore` → `Math.round(undefined/1000)` = NaN. `history-tree.test.ts` không cover.                                                                                                                                                                                  |
| M2  | `interactive-mode/ui-panels.ts:468-492`                        | **`/tree` truyền leafId khác không gian id**: `String(runtime.session.seq)` trong khi id thật là `evt-<index>` (`history.ts:132`) → active-path highlight **không bao giờ đúng**, selection luôn rơi về cuối. `onSelect` cũng chỉ in "Entry evt-N", không nhảy/fork.                                                                                                              |
| M3  | `components/session-selector.ts:84-93,206-209`                 | **Session search quảng cáo `re:` pattern nhưng không hỗ trợ**: header ghi _"type to search · re:pattern"_ nhưng `matches()` chỉ substring/fuzzy thô. Parser thật (`parseSearchQuery`: `re:`, `"phrase"`, tiers) nằm trong `session-selector-search.ts` — **không ai gọi**. "Threaded tree" cũng là tên: `buildSessionTree` luôn flat vì `parentSessionId` không bao giờ được set. |
| M4  | `components/session-selector.ts:475-486`                       | **Không thể gõ dấu cách** khi tìm session: `if (data === " ")` toggle multi-select **trước** khi rơi vào `searchInput.handleInput` → space bị nuốt.                                                                                                                                                                                                                               |
| M5  | `runtime.ts:544`                                               | **`sessions()` ghi `createdAt` vào field `modified`** → mọi session hiển thị tuổi = thời điểm **tạo**; sort "Recent" đặt session tạo-mới-gần-đây lên đầu thay vì session **hoạt động** gần đây. UI (`SessionSelector.sortMode "recent"`) phụ thuộc trường này.                                                                                                                    |
| M6  | `theme/theme.ts:346` ↔ AGENTS.md                               | **User themes (`~/.config/lazydsh/themes/<name>.json`, "validated on load") không tồn tại trong code** — `getAvailableThemes()` hardcode `["default","light"]`, không có loader nào đọc thư mục themes. Doc hứa tính năng không có.                                                                                                                                               |
| M7  | `interactive-mode/ui-lifecycle.ts:186-189`                     | **`cycleModel` guard sai biến**: chỉ check `ctx.busy`, nhưng comment ngay dưới ghi _"Mid-turn switches would race the running request, so they are refused"_. Trong turn `busy=false, running=true` → Ctrl+P đổi model giữa chừng (vào shortcut `Runtime.open` → `selectModel` trên live agent). `suspendToBackground` cùng file check đúng `busy                                 |     | running`.                                                              |
| M8  | `interactive-mode/highlight.ts:154` ↔ `theme/theme.ts:31-72`   | **Thiếu theme token `syntaxString`**: `highlight.ts` dùng `fg.syntaxString(text)` cho mọi string trong code, nhưng `THEME_TOKENS` **không có** token này → `fg` proxy rơi về `\x1b[39m` → **string trong code block không được tô màu, im lặng**. Cùng lớp bug: `diff.ts:97` dùng `fg.toolDiffContext` cũng không tồn tại (file dead).                                            |
| M9  | `components/config-selector.ts` (996 dòng)                     | **Dead**: chỉ được barrel-export qua `components/index.ts:60`, không ai instantiate. `openConfigSelector` (`ui-panels.ts:422-458`) dùng `ctx.select` in namespace rồi báo _"edit it in your profile's patch file"_ — 996 dòng UI chỉnh config chưa bao giờ render. Dòng `ui-panels.ts:457` còn sót `void Promise.resolve().then(() => picker)` vô nghĩa.                          |
| M10 | `interactive-mode/ui-panels.ts:225-247`                        | **`/scoped-models` là tính năng rỗng**: `onPersist` chỉ `add("Scoped Models", …)` — không ghi file, không ảnh hưởng `cycleModel`; cộng keybinding chết (B2) → chọn gì cũng không đổi hành vi Ctrl+P.                                                                                                                                                                              |
| M11 | `interactive-mode/highlight.ts:91,115`                         | **`createRequire` + `require()` đường dẫn động** (`highlight.js/lib/languages/${name}`): bundler không resolve được template; nếu bundle rồi require fail → `catch` trả về **unstyled im lặng**. Rủi ro đóng gói/dist khác dev.                                                                                                                                                   |
| M12 | `model-catalog-runtime.ts:29-35` + `model-selector.ts:210-214` | **Refresh là no-op giả tạo**: `catalogModelRuntime()` **không có** `refresh` (static table), nhưng coordinator trả kết quả rỗng rồi selector báo _"Model catalogs refreshed."_ → thông báo sai với người dùng.                                                                                                                                                                    |
| M13 | `runtime.ts:64-99`                                             | **Comment mâu thuẫn implementation**: block comment nói _"Passthrough defers to the CURRENT globalThis.fetch, so a later monkeypatch (a test stub) is honoured"_ nhưng code gọi `prior` (fetch lúc wrap) → monkeypatch sau đó bị shadow. `lane.ts/bun-fetch.ts` viết đúng ý định này, `runtime.ts` không khớp.                                                                    |
| M14 | `components/session-selector.ts:333-353`                       | `filter()` rebuild toàn bộ list mỗi keystroke, không debounce (component **đang chạy** qua `openSessionPicker`). (Từ v2 M7 — vẫn đúng.)                                                                                                                                                                                                                                           |
| M15 | `ui-types.ts` + 15 module con                                  | **`st` god-state**: ~50 field mutable đọc/ghi tự do từ 15+ module; flags `busy/running/stopping/starting/startupFailed/checkingAuth` tạo state machine ngầm phân tán. Mitigation hiện có: aliased context (đã fix bug snapshot). Chấp nhận được nhưng là nợ thiết kế.                                                                                                             |
| M16 | `interactive-mode/session-share.ts:16-19`                      | **`/share` trả URL giả** `https://share.lazydsh.dev/#<id>` nhưng UI báo như share link thật. Stub chưa được đánh dấu là stub.                                                                                                                                                                                                                                                     |
| M17 | `interactive-mode/footer.ts:206-211`                           | **Footer cost không bao giờ hiện**: synthetic usage entry không carry `cost` → `usageTotals.cost` luôn 0 → "$…" không xuất hiện (trừ khi có subscription). Tính năng cost trình bày như có.                                                                                                                                                                                       |
| M18 | `interactive-mode/history.ts:197-202`                          | **Precedence bug ẩn**: `"goal: " + fieldText(data.objective ?? data.goal)                                                                                                                                                                                                                                                                                                         |     | "changed"`→ luôn trả`"goal: …"`, nhánh `"changed"` không bao giờ chạy. |

### 2.4 LOW

| ID  | File                                                                                                         | Issue                                                                                                                                                                                                                                                                                                                                                                                                    |
| --- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1  | `runtime.ts:531-532`                                                                                         | `messageCounts.set(…)` ghi trùng 2 lần cùng giá trị (redundant).                                                                                                                                                                                                                                                                                                                                         |
| L2  | `runtime.ts:197`                                                                                             | `messageCounts` Map chỉ tăng, không giới hạn — process sống lâu + nhiều session → growth nhỏ.                                                                                                                                                                                                                                                                                                            |
| L3  | `ui-connect.ts:123-129`                                                                                      | Timer auto-clear `pendingStartupConnection` (5 phút) không bị clear khi closing → giữ tham chiếu route qua nhiều lần fail.                                                                                                                                                                                                                                                                               |
| L4  | `ui.ts:792-809`                                                                                              | **`ctx.footer` stale**: `Object.assign(ctx, { …, footer, … })` chạy khi biến local `footer` còn `undefined`; `ensureFooter()` tạo footer sau đó nhưng `ctx.footer` không cập nhật → field khai báo trong `UIContext` nhưng luôn `undefined` (không ai đọc nên chưa gây hại — nhưng type nói dối).                                                                                                        |
| L5  | `ui.ts:325`                                                                                                  | `Object.assign(ctx, { donePromise, finish })` — 2 field **không có trong interface `UIContext`**, chỉ sống nhờ `as unknown as UIContext` cast.                                                                                                                                                                                                                                                           |
| L6  | `interactive-mode/ui-streaming.ts`                                                                           | Transcript session live **không giới hạn** số dòng (chỉ virtualize khi resume, `MAX_HISTORY_ROWS=500`) → session rất dài phình memory, đe dọa target <100MB của AGENTS.md.                                                                                                                                                                                                                               |
| L7  | `ui-panels.ts:612-630`                                                                                       | Ctrl+D (`app.session.delete`) và Ctrl+R (`app.session.rename`) trong session picker **chết** — `openSessionPicker` không truyền `onDelete`/`onRename`.                                                                                                                                                                                                                                                   |
| L8  | `components/custom-editor.ts`                                                                                | `embedWorkingStatus` không ai bật, `setWorkingStatusIndicator` không ai gọi → override `renderTopBorder` chết (tính năng working-status trong border chưa dùng).                                                                                                                                                                                                                                         |
| L9  | `utils/limits.ts:213`                                                                                        | `"User-Agent": "lazydsh/0.1.0"` hardcode, không đọc `packageVersion()` (hiện 0.2.34).                                                                                                                                                                                                                                                                                                                    |
| L10 | `package.json:23-27`                                                                                         | Bin alias `dspi`/`dspio` publish công khai nhưng không xuất hiện ở README/`--help`/mọi doc. (Từ v2 L14.)                                                                                                                                                                                                                                                                                                 |
| L11 | `package.json`                                                                                               | **Deps không dùng**: `zod`, `typebox`, `@opencode/sdk`, `@code-yeongyu/senpi`, `@earendil-works/pi-agent-core`, `@earendil-works/pi-coding-agent`, `@oh-my-pi/pi-coding-agent` (0 import; 50 match "pi-coding-agent" chỉ là comment "ported from…"). `diff`/`@types/diff` chỉ được **dead** `diff.ts` dùng. `@opencode/client` được import bởi 2 file **dead** và **không khai báo** trong package.json. |
| L12 | `tsconfig.json:14` + `vite.config.ts:14`                                                                     | **Stale exclude paths** vẫn trỏ `src/providers/ofm-provider/test/**` (thư mục ma; code thật ở `src/runtime/custom-providers/ofm-provider/`). (Từ v2 M10 — chưa sửa.)                                                                                                                                                                                                                                     |
| L13 | `AGENTS.md` (Architecture)                                                                                   | Kiến trúc liệt kê `src/types.ts` và `theme-settings.ts` — **cả hai không tồn tại**. Mục "Remaining" chỉ còn "theme creator UI", nhưng thực tế còn: auto theme (B8), user themes (M6), scoped persist (M10), tree nav (M2), share thật (M16).                                                                                                                                                             |
| L14 | `cli.ts:156,157,192` · `ui-commands.ts:131` · `ui.ts:957` · `cli-auth.ts:174,244,257,260` · `upgrade.ts:179` | **9 chỗ `console.log`** trong khi `eslint.config.mjs` đặt `no-console: warn` và AGENTS.md yêu cầu `npm run check` **warning-free** → hoặc tắt rule cho entry-point/CLI flows, hoặc điều chỉnh.                                                                                                                                                                                                           |
| L15 | `model-picker.ts:110-121` ↔ `model-selector.ts:461-464`                                                      | **Báo lỗi kép** khi test connection thất bại: `onTestConnectionCallback` đã `host.add("Test Connection", …)`; `ModelSelectorComponent.handleInput` còn `catch` → set `errorMessage` → lỗi hiện 2 nơi (transcript + picker).                                                                                                                                                                              |

---

## 3. DEAD CODE — ~9.600 dòng (~25%)

Xác minh bằng grep **importer** toàn bộ `src/` (không chỉ đặt tên):

```
LIVE (được dùng):
  runtime.ts
    ├─ custom-providers/ofm-provider/bun-fetch.ts     ✅ live (tunnel OpenCode)
    ├─ custom-providers/ofm-provider/fingerprint.ts   ✅ live phần (gatewayHeaders, sessionFor)
    │    └─→ opencode-o2a.ts                          ✅ live (qua bun-fetch; @ts-nocheck C1)
    └─… custom-providers/*-config.ts, *-models.ts     ✅ live (route profiles trong catalog.ts)

DEAD (không importer):
  custom-providers/ofm-provider/index.ts          520 │ pi-extension entry (pi.registerProvider style)
  custom-providers/ofm-provider/catalog.ts        611 │ live-catalog fetch/override
  custom-providers/ofm-provider/chains.ts         499 │ fallback chain routing
  custom-providers/ofm-provider/transport.ts      398 │ SSE guard / sniff / fold
  custom-providers/ofm-provider/lane.ts           279 │ alias restore / error translate
  custom-providers/ofm-provider/kilo.ts           145 │ pi provider streamKilo
  custom-providers/ofm-provider/opencode.ts       111 │ pi provider streamOpencode
  custom-providers/ofm-provider/opencode-sdk.ts   459 │ only referenced by dead index.ts
  custom-providers/ofm-provider/opencode-bridge.ts 321 │ only referenced by dead opencode-sdk
  custom-providers/ofm-provider/disclaimer.ts      79 │
  custom-providers/ofm-provider/saver-store.ts    108 │ token-saver settings
  custom-providers/ofm-provider/saver-stats.ts     44 │
  custom-providers/ofm-provider/chain-store.ts     53 │
  custom-providers/ofm-provider/token-saver/**   ~2.000 │ toàn bộ RTK compaction
  custom-providers/ofm-opencode-sdk-models.ts     114 │ only referenced by dead opencode-sdk
  ─────────────────────────────────────────────────────
  ui_before_refactor.ts                          2.802 │ backup, tự ghi "không import vào bất kỳ file nào"
  components/config-selector.ts                    996 │ chỉ tồn tại trong barrel index.ts
  interactive-mode/diff.ts                         157 │ word-level diff; không importer; CỒN token `toolDiffContext` không tồn tại trong THEME_TOKENS
  ─────────────────────────────────────────────────────
  Dead exports rải rác (không ai gọi):
    presentation.ts StartupBanner 22 · SecretInput 11
    components/skill-invocation-message.ts 79 · custom-message.ts 152 · custom-entry.ts 85
    components/bordered-loader.ts 54 · visual-truncate.ts VisualLinePreview ~40 · trim-blanks.ts 31
    components/index.ts (barrel) 69 · tui-renderer.ts createInteractiveTuiReference 29
    custom-providers/merge-rosters.ts 38 · kilo-row-to-model.ts 61 (script generator KHÔNG import)
    session-selector-search.ts phần chưa dùng ~230 (parseSearchQuery/matchSession/filterAndSortSessions/buildSessionTree/flattenSessionTree)
  ─────────────────────────────────────────────────────
  TOTAL ≈ 9.600 dòng (~25% của ~37.800)
```

**Hệ quả:**

1. **B6 là hệ quả nặng nhất**: guard tinh vi của free lane (fingerprint payload, SSE/fold, DSML scrub, idle watchdog, error translation, token-saver, chains) không chạy trên route live — rủi ro im lặng, không phải chỉ "code thừa".
2. Phần lớn audit v1/v2 "phân tích" các file chết như code đang chạy → kết luận sai. **Quy tắc: grep importer trước khi phân tích.**
3. Cần quyết định: **mount** (biến `ofm-provider` thành plugin/patch thật qua `pluginPatch`) hoặc **xóa**. Hiện trạng "viết chuẩn nhưng không gắn" là tệ nhất.

---

## 4. SECURITY ASSESSMENT (giữ nguyên từ v2, đã re-verify)

lazydsh là **TUI local chạy dưới quyền user đã khởi động nó**. Với threat model đó:

| Vấn đề                       | Đánh giá đúng                                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `/file ../../etc/passwd`     | Không phải vulnerability — user đã có quyền đọc; tương đương `!cat` luôn khả dụng. Có thể cảnh báo UX nếu path ngoài cwd. |
| `findBun()` quét PATH        | Chỉ nguy hiểm khi PATH **đã bị** chiếm — lúc đó cả hệ thống đã thỏa hiệp. Hành vi chuẩn tìm runtime.                      |
| `--patch` không validate     | File do chính user chỉ định; user cũng chạy mã tự do qua bash tool.                                                       |
| `/export` path traversal     | Ghi tại vị trí user đã có quyền ghi.                                                                                      |
| `shell: true` (upgrade, win) | Arg nội bộ, không chứa user input.                                                                                        |

**Security-adjacent thật (LOW)**: `OFM_DEBUG_SHAPE=1` log request/response body (`bun-fetch.ts:214,230`); `/bug` gửi env paths lên GitHub issue (`bug-report.ts:38-42`); `wrapFetchForLanes` global mutation ảnh hưởng test/code cùng process (M13, reliability hơn security).

---

## 5. TEST COVERAGE — khoảng trống thật (đã cập nhật)

201 tests/52 file **tập trung pure helpers + replay paths**. Các vùng **0 test** và **đang có bug**:

| Module live chưa có test               | Bug tương ứng chưa bị bắt                              |
| -------------------------------------- | ------------------------------------------------------ |
| `components/session-selector.ts`       | B3 (formatAge), M3 (re: search), M4 (space)            |
| `components/tree-selector.ts`          | B2 (keybindings), M1 (NaN)                             |
| `components/scoped-models-selector.ts` | B2 (keybindings)                                       |
| `theme/theme.ts` ThemeController       | B8 (auto pair)                                         |
| `ui-streaming.ts` / `ui-commands.ts`   | B4 (double probe), B5 (dropped prompt)                 |
| `ui-lifecycle.ts`                      | M7 (cycleModel guard)                                  |
| `ui-connect.ts` / `ui-callbacks.ts`    | 0 trực tiếp                                            |
| `footer.ts`                            | M17 (cost)                                             |
| `runtime.ts` wrapFetchForLanes         | B1 (paid Kilo auth) — **regression-test đáng có nhất** |
| ofm guards (nếu mount — B6)            | 0 (token-saver/chains/transport/fingerprint)           |

Lưu ý: test hiện có thể test **persistence** mà không test **hiệu lực** (theme-settings round-trip cặp "light/dark" — B8) → pass cho tính năng chưa hoạt động.

---

## 6. ĐIỂM LÀM TỐT (ghi nhận — đã verify)

- **Layering rõ và được lint enforce**: `eslint.config.mjs` `no-restricted-imports` chặn `runtime/ → interactive-mode/` và `utils/ → runtime/, interactive-mode/`. Contract `interfaces.ts` types-only.
- **`createAliasedContext()`** (`ui-context.ts`) fix đúng bug latent snapshot-spread của `{...st} as UIContext`; `UI_STATE_KEYS satisfies` chống drift field.
- **Two-phase boot** (launcher trước <500ms → 33 deferred rows → `waitForRuntimeServices` + timeout 5s/row) — đúng target first-paint, có recovery khi plugin fail (editor vẫn submittable).
- **safeRead/safe\*** proxy guards cho giai đoạn first paint; `pending-runtime` chống truy cập sớm.
- **Tool UI một engine replay-safe** (`detail.ts`); ToolLog reverse-index O(1); `mapWithConcurrency` bounded I/O cho session listing; history virtualized khi resume.
- Bash mode thuần + testable (`bash-mode.ts`), interrupt state machine (`interrupt.ts`).
- `captureConsole` → file log (không phá chat area); OSC133 semantic zones; `ApprovalGrants` session-scoped đúng thiết kế.
- Toàn bộ `src/` **không có** TODO/FIXME/HACK/XXX; chỉ 2 file `@ts-nocheck` (1 dead, 1 live-C1).

---

## 7. ƯU TIÊN SỬA

### P0 — crash / sai chức năng người dùng chạm ngày

1. **B7**: `footer-data-provider` — thêm `child.on("error")` + kill trong `dispose()`.
2. **B1**: `wrapFetchForLanes` — gate xóa Authorization theo **provider** (`OFM_KILO_PROVIDER_ID`) thay vì URL substring; cho paid `kilo` giữ `KILO_API_KEY`; sửa comment cho khớp code (M13).
3. **B2**: đổi `getKeybindings()` → `getAppKeybindings()` trong `tree-selector.ts` + `scoped-models-selector.ts` (1 dòng import mỗi file) — hồi sinh ~10 keybinding.
4. **B3**: `formatAge` — `hours = Math.floor(diffMs/3_600_000)`, `days = Math.floor(diffMs/86_400_000)` + test.
5. **B4**: bỏ nhánh credential check trong `ui-streaming.ts:46-74` (đã có ở `handleSlashCommand`).
6. **B5**: `await` `runBusy` rồi mới resubmit trong `handleSubmit` startupFailed path.
7. **B9**: thống nhất một chủ sở hữu SIGINT (ưu tiên graceful `stop()`; `dsh-boot` chỉ force-exit sau timeout).

### P1 — đúng nhưng không gấp

8. **B6**: quyết định số phận `ofm-provider` — mount (fingerprint payload + sseGuard + DSML + watchdog + token-saver) hoặc xóa; viết regression test cho guard đã mount.
9. **B8 + M6**: implement auto pair (`initTheme(pair)` + DA1 `waitForTerminalColors`) **hoặc** bỏ hàng "auto" khỏi picker; đọc `~/.config/lazydsh/themes/*.json` hoặc bỏ khỏi AGENTS.md.
10. **M1 + M2**: `tokensBefore` trong `treeEntries`; truyền `evt-<index>` leafId thật cho tree selector.
11. **M3 + M4**: dùng `parseSearchQuery`/`filterAndSortSessions` thật cho SessionSelector; chỉ nuốt space khi search rỗng (hoặc đổi key multi-select).
12. **M5**: `modified` = thời điểm event cuối.
13. **M7**: guard `ctx.busy || ctx.running` cho `cycleModel`.
14. **M8**: thêm token `syntaxString` (+ xóa/đổi `toolDiffContext` trong dead `diff.ts`); test rằng string được tô màu.
15. **M9 + M10**: xóa `config-selector.ts` 996 dòng hoặc wire thật; `/scoped-models` persist vào settings hoặc ẩ khỏi menu.

### P2 — dọn dẹp

16. **C1**: gỡ `@ts-nocheck` ở `opencode-o2a.ts` theo từng function (ưu tiên `gatewayHeaders`, `mintSessionIdentifier`, `ToolRenameMap` đang live).
17. Xóa dead code §3 (`ui_before_refactor.ts` 2.802, `diff.ts`, `ofm-opencode-sdk-models.ts`, dead exports rải rác) sau quyết định B6.
18. Stub → thật hoặc ẩn: `/share` (M16), `/tree` selection (M2), footer cost (M17).
19. L13: đồng bộ AGENTS.md (xóa `types.ts`/`theme-settings.ts` không tồn tại; ghi đúng remaining).
20. L12: sửa stale exclude paths (`tsconfig` + `vite.config`); L11: xóa deps chắc chắn unused; L14: xử lý `no-console` cho entry-point flows.
21. Bổ sung test cho bảng §5 (ưu tiên: formatAge, keybinding resolution, auto theme, wrapFetchForLanes regression, credential probe count).

---

_End of Audit Report v3 — mọi claim đã được đọc-code/grep xác minh; các claim lỗi thời của v2 được liệt kê thu hồi ở §0; §3 phát hiện dead code ~25% và hậu quả B6 (guard không mount) là vấn đề kiến trúc cần quyết định trước._
