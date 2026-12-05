## Onboarding Files

`AGENTS.md` (patterns + runtime API) · `ARCH.md` (architecture) ·
`CAUTRUC.md` (file map) · `TODO.md` (backlog) · `AUDIT.md` (verified findings) ·
`README.md` / `README.ja.md` / `README.zh-CN.md` (user docs) · `GOAL.md` (this file).

---

## Session 2026-12-05: Full-Read Codebase Audit (lead)

**Objective:** Đọc lại **toàn bộ codebase** (mọi dòng trong `src/`, `test/`, `packages/`, `scripts/`, `config/`), xác thực lại mọi claim trong `GOAL.md`/`AUDIT.md`, đồng bộ tài liệu với hiện trạng code, và tạo tag `v0.2.42` tại HEAD.

### Completed

- **Full read:** 100% file trong `src/` (~168 file `.ts`), `test/` (52 file `.test.ts`), `packages/` (2 plugin), `scripts/` (2), `config/` (2). Mọi file đã được xem nội dung, không suy đoán.
- **Tag `v0.2.42`:** Tạo annotated tag tại commit `f9dfa37` (HEAD, commit mới nhất, message "docs: fix READMEs …") và đã push lên `https://github.com/cotapelu/lazydsh.git`.
- **AUDIT.md v3:** 43 verified findings (1 CRITICAL · 9 HIGH · 18 MEDIUM · 15 LOW), mọi claim kèm `file:line` + bằng chứng grep/read.
- **Bugs đã xác thực từ code thực tế:**
  - `formatAge()` sai đơn vị → session >1h hiển thị `0h` (`session-selector.ts`).
  - Keybinding `app.*` chết trong `TreeSelector` + `ScopedModelsSelector` (dùng `getKeybindings()` của pi-tui thay vì `getAppKeybindings()`).
  - Route Kilo trả phí bị xóa Authorization (wrapper URL-scoped) → login hỏng.
  - `/tree` hiện "[compaction: NaN tokens]"; `leafId` khác không gian id.
  - Session search quảng cáo `re:` nhưng chỉ substring; space bị nuốt.
  - `wrapFetchForLanes` comment mâu thuẫn implementation (`prior` vs current `globalThis.fetch`).
  - Double credential-probe mỗi lần gửi prompt (`ui-commands.ts` + `ui-streaming.ts`); prompt bị nuốt sau boot fail.
  - `cycleModel` guard chỉ `busy`, comment nói refuse mid-turn nhưng thực tế không.
  - Thiếu theme token `syntaxString` → string trong code không tô màu.
  - `spawn("git")` không có `error` handler → crash tiềm ẩn; hai chủ `SIGINT`/`SIGTERM` race.
- **Dead code map (grep-verified):** ~9.600 dòng (~25%) — cụm `ofm-provider` không mount (~5.760 dòng), `ui_before_refactor.ts` (~2.802), `config-selector.ts` (996), `diff.ts` (157), dead exports rải rác. Hệ quả then chốt: guard free-lane (payload fingerprint, SSE/fold, DSML scrub, idle watchdog, token-saver) viết chuẩn nhưng **không chạy** trên route live.
- **Docs refresh:** README (en/ja/zh-CN), ARCH, CAUTRUC, TODO, GOAL, MULTI-RUNTIME, CHANGELOG — số liệu đã đối chiếu thực tế.

### Verification (đã chạy tay)

- `find src -name '*.ts' | wc -l` → 168 (root 4 · runtime/ 60 · interactive-mode/ 101 · utils/ 3)
- `ls test/*.test.ts | wc -l` → 52 (2 helper `.mjs` + `fixtures/`)
- Mọi importer claim trong AUDIT.md §3 đã được grep xác minh.
- `git tag v0.2.42` → `f9dfa37`, đã push lên origin.
- `npm run check` (format + lint + types) và `npm test` (201 tests) phải warning-free trước khi coi session hoàn tất.

### Layering (theo AGENTS.md)

```
interactive-mode/  → contracts, utils/, runtime/     (không ngược)
runtime/           → contracts, utils/ only          (không import interactive-mode/)
utils/             → không import local
```

### Updated Documentation

- `AUDIT.md` — v3 (43 findings + dead-code map + P0/P1/P2 backlog).
- `README*` (3 ngôn ngữ) — tính năng/commands/keybindings/known gaps theo hiện trạng.
- `ARCH.md`, `CAUTRUC.md` — số liệu lớp/file chính xác; trạng thái live/dead từng file.
- `TODO.md` — backlog 21 mục P0-P2 từ audit.
- `CHANGELOG.md` — dọn bản trùng lặp, thêm mục Unreleased trung tính.
- `GOAL.md` (this file) — bản ground-truth sau full-read session này.
