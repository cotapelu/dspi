# Changelog

All notable changes to this project will be documented in this file. See [standard-version](https://github.com/conventional-changelog/standard-version) for commit guidelines.

### [Unreleased]

### Documentation

- **Audit v3 + docs refresh**: đọc lại toàn bộ `src/` (168 file) và viết lại
  `AUDIT.md` (43 verified findings: 1 CRITICAL · 9 HIGH · 18 MEDIUM · 15 LOW,
  ~25% dead code được grep-xác minh); đồng bộ README (en/ja/zh-CN), ARCH,
  CAUTRUC, TODO, GOAL, MULTI-RUNTIME, DEEPSEEK_AI_FULL_ANALYSIS, PI-TUI-FULL,
  AUTO-CONTINUE với hiện trạng code (168 files · 91 dependencies · 52 test files ·
  201 tests · `ui.ts` 953 lines · 40 keybinding actions).

### Bug Fixes (đã xác nhận trong audit, theo dõi ở `TODO.md` P0)

- Paid Kilo route bị xóa Authorization header (`wrapFetchForLanes` URL-scoped)
  → route `kilo` không bao giờ đăng nhập được — `AUDIT.md` B1
- Keybinding `app.*` chết trong Tree/Scoped selectors (dùng pi-tui
  `getKeybindings()` thay vì app manager) — `AUDIT.md` B2
- `formatAge()` sai đơn vị → session >1h hiển thị `0h` — `AUDIT.md` B3
- Footer git spawn thiếu error handler (crash khi không có git) — `AUDIT.md` B7
- Theme "auto (follow terminal)" là stub; user-themes dir chưa implement — `AUDIT.md` B8/M6

### [0.2.34](https://github.com/nuskey8/lazydsh/compare/v0.2.30...v0.2.34) (2026-11-27)

### Bug Fixes

- test failure for effort command with new EffortsInfo type ([6e7792c](https://github.com/nuskey8/lazydsh/commit/6e7792c6e2c3588f451da374d20c4947811545ca))

### Features (tích lũy qua 0.2.30–0.2.34)

- Two-phase boot: `ui.ts` tách 8 module (2802 → 953 dòng), `UIState`/`UIContext`
  type-safe, aliased-context factory
- Wire: thinking selector (`/effort`), tree selector (`/tree`), config namespaces
  (`/config`), session import (`/import`), resource reload (`/reload`), extension
  widget shortcuts
- Custom free lanes `ofm-kilo` / `ofm-opencode` (keyless) + Bun-worker TLS tunnel
- Session multi-delete, model test connection, bash tool cards, footer git watcher

### [0.2.30](https://github.com/nuskey8/lazydsh/compare/v0.2.29...v0.2.30) (2026-11-27)

### Features

- `/export` session ZIP, `/effort` reasoning effort command, boot progress events

---

_Ghi chú: các bản 0.2.31–0.2.33 trước đây ghi trùng nội dung "test failure for
effort command" đã được gộp vào 0.2.34 — đây là các bản patch lặp lại cùng một
fix trên nhánh phát hành._
