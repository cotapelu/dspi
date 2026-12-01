# TODO.md — Trạng thái công việc & Backlog

> Cập nhật: 2026-12-01 · Nguồn: `AUDIT.md` v3 (đọc lại toàn bộ code) + git history
> **TRẠNG THÁI: refactor ui.ts hoàn tất; backlog hiện tại = 43 verified findings trong AUDIT.md v3**

---

## ✅ ĐÃ HOÀN THÀNH (lịch sử)

### Refactor `ui.ts` 2802 → 953 dòng (8 module extracted)

| ID   | Việc                                                                                                             | Trạng thái |
| ---- | ---------------------------------------------------------------------------------------------------------------- | ---------- |
| R0-1 | Tạo `ui-types.ts` (`UIState` + `UIContext`), loại bỏ `ctx: any`                                                  | ✅ DONE    |
| R0-2 | Tách 8 module: helpers, callbacks, keybindings, connect, panels, lifecycle, streaming, commands                  | ✅ DONE    |
| R0-3 | `createAliasedContext()` thay cast `{...st} as UIContext` (fix bug snapshot)                                     | ✅ DONE    |
| R0-4 | `mermaidMode` shared-object (fix stale settings)                                                                 | ✅ DONE    |
| R0-5 | Xóa hàm trùng lặp (`canRunDuringTurn`, `onActivate`), `require()` → `import()`                                   | ✅ DONE    |
| R0-6 | `ToolLog` reverse-index (find/findAny O(1))                                                                      | ✅ DONE    |
| R0-7 | `BlockLedger` freeze + lex tail (streaming O(block))                                                             | ✅ DONE    |
| R0-8 | `pretest: vp pack` (test không còn phụ thuộc build thủ công)                                                     | ✅ DONE    |
| R0-9 | Wire: thinking-selector, tree-selector, config-namespaces, import session, reload resources, extension shortcuts | ✅ DONE    |

**Kết quả kiểm chứng:** `npm run check` 0 warning · 201/201 tests (52 files) · build sạch.

---

## 🔴 BACKLOG HIỆN TẠI (từ AUDIT.md v3)

### P0 — Crash / sai chức năng người dùng chạm ngay (7 mục)

| ID  | Việc                                                                                                                              | File                                                              |
| --- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| 1   | Footer git: thêm `child.on("error")` + kill trong `dispose()`                                                                     | `footer-data-provider.ts:65-86`                                   |
| 2   | `wrapFetchForLanes`: gate xóa Authorization theo **provider** (OFM free lane), cho paid `kilo` giữ key; sửa comment cho khớp code | `runtime.ts:64-99`                                                |
| 3   | Tree/Scoped selectors: `getKeybindings()` → `getAppKeybindings()`                                                                 | `tree-selector.ts:988,1243,1318`; `scoped-models-selector.ts:309` |
| 4   | `formatAge()`: sửa divisor (`diffMs/3_600_000`, `diffMs/86_400_000`) + test                                                       | `session-selector.ts:57-70`                                       |
| 5   | Bỏ credential-probe trùng ở `handleSubmit`                                                                                        | `ui-streaming.ts:46-74`                                           |
| 6   | `handleSubmit` boot-fail: `await` retry rồi mới resubmit prompt                                                                   | `ui-streaming.ts:22-34`                                           |
| 7   | Thống nhất chủ sở hữu SIGINT (graceful `stop()` trước, force-exit sau timeout)                                                    | `dsh-boot.ts:165-170` ↔ `ui.ts:919-921`                           |

### P1 — Đúng nhưng không gấp (8 mục)

| ID  | Việc                                                                                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 8   | Quyết định số phận `ofm-provider`: mount guard (fingerprint payload, sseGuard, DSML scrub, idle watchdog, token-saver) hoặc xóa ~5.760 dòng |
| 9   | Theme: implement auto pair + DA1 **hoặc** bỏ hàng "auto"; đọc `themes/*.json` **hoặc** bỏ khỏi docs                                         |
| 10  | `/tree`: `tokensBefore` trong `treeEntries`; leafId cùng không gian `evt-<index>`                                                           |
| 11  | Session selector: dùng `parseSearchQuery` thật (`re:`, phrase); đừng nuốt space                                                             |
| 12  | `sessions()`: `modified` = thời điểm event cuối                                                                                             |
| 13  | `cycleModel`: guard `busy \|\| running`                                                                                                     |
| 14  | Thêm token theme `syntaxString` (hoặc đổi tên); test string được tô màu                                                                     |
| 15  | `config-selector.ts` (996 dòng): wire thật hoặc xóa; `/scoped-models` persist vào settings                                                  |

### P2 — Dọn dẹp & hoàn thiện (6 mục)

| ID  | Việc                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------ |
| 16  | Gỡ `@ts-nocheck` ở `opencode-o2a.ts` (891 dòng đang live)                                                                |
| 17  | Xóa dead code §3 AUDIT.md (`ui_before_refactor.ts` 2.802, `diff.ts`, dead exports) sau quyết định mục 8                  |
| 18  | Stub → thật hoặc ẩn: `/share` URL, `/tree` selection, footer cost                                                        |
| 19  | Đồng bộ AGENTS.md (bỏ `types.ts`/`theme-settings.ts` không tồn tại)                                                      |
| 20  | Sửa stale exclude paths (`tsconfig`/`vite.config`); xóa deps unused; xử lý `no-console`                                  |
| 21  | Test cho vùng 0 test: formatAge, keybinding resolution, auto theme, wrapFetchForLanes regression, credential-probe count |

---

## 📝 GHI CHÚ KỸ THUẬT QUAN TRỌNG

1. **Thứ tự P0 1-7 đã xếp theo rủi ro chạm phải** — mục 1-4 ảnh hưởng trực tiếp
   hằng ngày (crash, login, phím tắt, hiển thị tuổi session).
2. **Mọi fix phải kèm regression test** — audit phát hiện các bug sống ở đúng
   những vùng 0 test (session-selector, tree-selector, theme controller).
3. **Không xóa code khi chưa grep importer** — AUDIT.md v2 đã bỏ sót bước này và
   phân tích ~11.000 dòng dead code như code đang chạy.
4. **Không yên tâm với test persistence** — `theme-settings.test.ts` pass cho
   cặp `"light/dark"` mà không ai parse (tính năng auto chưa tồn tại).
