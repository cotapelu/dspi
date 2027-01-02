# Project State

Snapshot trạng thái dự án (dspi) — cập nhật sau mỗi cycle theo AGENTS.md §14.

## Tổng quan

dspi: TUI Interactive Mode Coding Agent for DeepSeek Harness (DSH). Booting DSH trong chính process, wrap Agent trong Runtime. Không phải DSH plugin; chạy trên Node ≥ 24.9.0.

## Trạng thái hiện tại (verify bằng lệnh thật, 2027-01-02)

- **Suite**: 1480 tests (1476 passed, 4 timeout-failed), 143 files, exit 1 (`npm test`).
- **`npm run check`** exit 2 (format/parse failed trên file in-progress `src/interactive-mode/components/tree-selector-list.ts`).
- **`npm run typecheck`** exit 2 (226 syntax errors, cùng file).
- **Coverage all-files**: chưa đo lần này (đo bị chặn: `npm run test:cov` exit 1 do 4 test timeout; lần đo thực tế Cycle 27: 67.4% stmts / 61.11% branches / 67.41% funcs / 68.74% lines).
- **`npm run security:scan`**: exit 0 (xem TODO.md mục A-1).
- Dependency hiện tại: cordis 4.3.0 · cordis-plugin-loader 1.3.0 · cordis-plugin-group/include ^1.3.0 · mọi `@deepseek-ai/dsh-*` 0.4.0-rc.2 (`@deepseek-ai/dsh-workflow` đã bỏ — không có 0.4.0-rc.2 và không dùng trong repo).

## Việc còn lại (xem TODO.md)

- A-1: security ratchet (36 advisories) — owner quyết (baseline hay fix).
- A-2/A-3: node-pty, vite.config.ts ignorePatterns, pre-commit audit gap — owner quyết.
- B: coverage target 80% chưa đạt (67.4% stmts / 61.11% branches / 67.41% funcs / 68.74% lines).
- D: product gaps (share, user themes, extension UI, settings rows, LSP, queue injection, /tree jump).

## Liên kết

- TODO.md — danh sách việc còn lại + lịch sử done.
- docs/AGENT_METRICS.md — metrics theo cycle.
