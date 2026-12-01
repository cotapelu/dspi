## Onboarding Files

`AGENTS.md` (patterns + runtime API) · `ARCH.md` (architecture) ·
`CAUTRUC.md` (file map) · `TODO.md` (backlog) · `AUDIT.md` (verified findings) ·
`README.md` / `README.ja.md` / `README.zh-CN.md` (user docs).

---

## Session 2026-12-01: Full-Read Audit & Documentation Refresh

**Objective:** Đọc lại **toàn bộ `src/`** (168 file `.ts`, mọi dòng), audit thực
chất (không suy đoán), viết lại `AUDIT.md` và đồng bộ toàn bộ tài liệu gốc với
hiện trạng code.

### Completed

- **Full read:** 100% file trong `src/` — bao gồm 2 file scan trước bỏ sót
  (`diff.ts` dead, `highlight.ts` + `stream-highlight.ts` live) — cộng
  `test/` (52 file), `scripts/` (2), config gốc.
- **AUDIT.md v3:** 43 verified findings (1 CRITICAL · 9 HIGH · 18 MEDIUM · 15 LOW),
  thu hồi 7 claim lỗi thời của v2 (H2/H4/M6/M11/L8 đã fix-wire; C1/M10 vẫn còn).
  Mọi claim đều kèm `file:line` + bằng chứng grep/read.
- **Bugs mới phát hiện ngoài v2:**
  - `formatAge()` sai đơn vị → mọi session >1h hiện `0h`
  - Keybinding `app.*` chết trong TreeSelector + ScopedModelsSelector
    (`getKeybindings()` của pi-tui thay vì `getAppKeybindings()`)
  - Route Kilo **trả phí** bị xóa Authorization (wrapper URL-scoped) → login hỏng
  - `/tree` hiện "[compaction: NaN tokens]"; leafId khác không gian id
  - Session search quảng cáo `re:` nhưng chỉ substring; space bị nuốt
  - `wrapFetchForLanes` comment mâu thuẫn implementation (`prior` vs current fetch)
  - Double credential-probe mỗi lần gửi prompt; prompt bị nuốt sau boot fail
  - `cycleModel` guard `busy`-only (comment nói refuse mid-turn, thực tế không)
  - Thiếu token theme `syntaxString` → string trong code không tô màu (im lặng)
  - `spawn("git")` không có error handler → crash tiềm ẩn; hai chủ SIGINT race
- **Dead code map (grep-verified):** ~9.600 dòng (~25%) — cụm OFM pi-extension
  không mount (~5.760), `ui_before_refactor.ts` (2.802), `config-selector.ts`
  (996), `diff.ts` (157), dead exports rải rác. Hệ quả then chốt: guard free-lane
  (payload fingerprint, SSE/fold, DSML scrub, idle watchdog, token-saver) viết
  chuẩn nhưng **không chạy** trên route live.
- **Docs refresh:** README (en/ja/zh-CN), ARCH, CAUTRUC, TODO, GOAL,
  MULTI-RUNTIME, CHANGELOG, DEEPSEEK_AI_FULL_ANALYSIS, PI-TUI-FULL,
  AUTO-CONTINUE — số liệu đã đối chiếu thực tế (168 files / 91 deps / 52 test
  files / 201 tests / ui.ts 953 lines / 40 keybinding actions).

### Verification

- ✅ `find src -name '*.ts' | wc -l` → 168 (root 4 · runtime/ 60 · interactive-mode/ 101 · utils/ 3)
- ✅ `node -p Object.keys(require('./package.json').dependencies).length` → 91
- ✅ `ls test/*.test.ts | wc -l` → 52 (2 helper `.mjs` + `fixtures/`)
- ✅ Mọi importer claim trong AUDIT.md §3 được grep xác minh
- ✅ `AGENTS.md` **giữ nguyên** (rulebook do maintainer sở hữu; câu hỏi scope bị skip → không coi là cho phép ghi đè)

### Updated Documentation

- `AUDIT.md` — viết lại thành v3 (bảng thu hồi + 43 findings + dead-code map + P0/P1/P2)
- `README*` (3 ngôn ngữ) — tính năng/commands/keybindings/known gaps theo hiện trạng
- `ARCH.md`, `CAUTRUC.md` — số liệu lớp/file chính xác; trạng thái live/dead từng file
- `TODO.md` — từ lịch sử refactor → backlog 21 mục P0-P2 từ audit
- `CHANGELOG.md` — dọn bản trùng lặp, thêm mục Unreleased trung thực
- `DEEPSEEK_AI_FULL_ANALYSIS.md` — 91 deps (không phải 77), 33 deferred ids, hai pha boot
- `PI-TUI-FULL.md` — đánh dấu đã-xong (mouse, CancellableLoader, alt-screen search) vs còn-bỏ-ngỏ
- `AUTO-CONTINUE.md` — bản repo-ground: quality gates, layering, audit-driven workflow
- `MULTI-RUNTIME.md` — design doc grounded vào ràng buộc `Runtime` single-session hiện tại
