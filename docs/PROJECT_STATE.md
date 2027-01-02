# Project State

Snapshot trạng thái dự án (dspi) — cập nhật sau mỗi cycle theo AGENTS.md §14.

## Tổng quan

dspi: TUI Interactive Mode Coding Agent for DeepSeek Harness (DSH). Booting DSH trong chính process, wrap Agent trong Runtime. Không phải DSH plugin; chạy trên Node ≥ 24.9.0.

## Trạng thái hiện tại (verify bằng lệnh thật, 2027-01-02)

- **Suite**: 1838 tests passed, 13 skipped, 1851 total, 154 passed + 5 skipped files, exit 0 (`npm vp test --coverage`, 2027-01-02, verify bằng lệnh thật).
- **`npm run check`** clean: `typecheck` exit 0, `lint` 0 errors/0 warnings (247 files), format pass (462 files, 2027-01-02).
- **Coverage all-files**: 78.71% stmts / 71.42% branches / 77.1% funcs / 80.17% lines, exit 0 (`npm vp test --coverage`, v8 provider).
- **Coverage Cycle 39**: `external-editor.ts` 100/97.67/100/100 · `user-message-selector.ts` 98.59/95.23/100/100 · `first-time-setup.ts` 100/86.84/100/100.
- **Coverage settings trio**: `settings-submenu.ts` 100/100/100/100 · `commands-settings.ts` 100/90/100/100 · `settings-panels.ts` 100/100/100/100 (Cycle 38).
- **Coverage `runtime-auth.ts`**: 98.52% stmts / 96.47% branches / 97.87% funcs / 98.29% lines (từ 46.32%) — Cycle 37.
- **Coverage `ui-runtime-services.ts`**: 98.86% stmts / 96.55% branches / 97.5% funcs / 99.37% lines (từ 0%) — Cycle 36.
- **Coverage `model-selector.ts`**: 99% stmts / 91.08% branches / 100% funcs / 98.93% lines (từ 0%); **`model-selector-render.ts`**: 97.5% stmts / 95.16% branches / 100% funcs / 100% lines (từ 1.2%) — Cycle 35 + 3 bug fix UI stale.
- **Coverage `loop-mode-driver.ts`**: 94.82% stmts / 91.54% branches / 95.12% funcs / 96.93% lines (Cycle 34 + 2 bug fix `sameReservation`/`stop`).
- **Coverage `runtime.ts`**: 72.63% stmts / 47.88% branches / 80.5% funcs / 76.14% lines; **`vibe-mode.ts`**: 80.55% stmts; **`health.ts`**: 58.88% stmts.
- **`npm run security:scan`**: exit 0 (xem TODO.md mục A-1).
- Dependency hiện tại: cordis 4.3.0 · cordis-plugin-loader 1.3.0 · cordis-plugin-group/include ^1.3.0 · mọi `@deepseek-ai/dsh-*` 0.4.0-rc.2 (`@deepseek-ai/dsh-workflow` đã bỏ — không có 0.4.0-rc.2 và không dùng trong repo).

## Việc còn lại (xem TODO.md)

- A-1: security ratchet (36 advisories) — owner quyết (baseline hay fix).
- A-2/A-3: node-pty, vite.config.ts ignorePatterns, pre-commit audit gap — owner quyết.
- B: coverage 78.71% stmts / 71.42% branches / 77.1% funcs / 80.17% lines (lines đạt 80%; stmts còn thiếu 1.29%); external-editor/user-message-selector/first-time-setup vừa đóng ở Cycle 39; còn `tree-selector.ts` (295 uncov), `scoped-models-selector.ts` (114), `ui-commands.ts` (106), `runtime.ts` (104), `extension-ui-context.ts` (102 · 0%), `ui-streaming.ts` (94), `session-panels.ts` (91), `session-selector-search.ts` (78).
- D: product gaps (share, user themes, extension UI, settings rows, LSP, queue injection, /tree jump).

## Liên kết

- TODO.md — danh sách việc còn lại + lịch sử done.
- docs/AGENT_METRICS.md — metrics theo cycle.
