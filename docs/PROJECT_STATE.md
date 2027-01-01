# Project State

Snapshot trạng thái dự án (dspi) — cập nhật sau mỗi cycle theo AGENTS.md §14.

## Tổng quan

dspi: TUI Interactive Mode Coding Agent for DeepSeek Harness (DSH). Booting DSH trong chính process, wrap Agent trong Runtime. Không phải DSH plugin; chạy trên Node ≥ 24.9.0.

## Trạng thái hiện tại (verify bằng lệnh thật, 2027-01-01)

- **Suite**: 1622/1622 tests, 151 files, exit 0 (`npm test`).
- **`npm run check`** exit 0 (format + lint + type, 461 files).
- **`npm run typecheck`** exit 0.
- **Coverage all-files** (`npm run test:cov`): 64.79% stmts / 58.95% branches / 64.7% funcs / 66.19% lines.
- **`npm run security:scan`**: exit 1 — 36 advisories moderate+ mới (xem TODO.md mục A-1).
- Dependency hiện tại: cordis 4.3.0 · cordis-plugin-loader 1.3.0 · cordis-plugin-group/include ^1.3.0 · mọi `@deepseek-ai/dsh-*` 0.4.0-rc.2 (`@deepseek-ai/dsh-workflow` đã bỏ — không có 0.4.0-rc.2 và không dùng trong repo).

## Việc còn lại (xem TODO.md)

- A-1: security ratchet (36 advisories) — owner quyết (baseline hay fix).
- A-2/A-3: node-pty, vite.config.ts ignorePatterns, pre-commit audit gap — owner quyết.
- B: coverage target 80% chưa đạt (64.79% stmts / 58.95% branches / 64.7% funcs / 66.19% lines).
- D: product gaps (share, user themes, extension UI, settings rows, LSP, queue injection, /tree jump).
- E: dead code (ofm-provider tree, opencode-sdk server/turn) — owner quyết.

## Liên kết

- TODO.md — danh sách việc còn lại + lịch sử done.
- docs/AGENT_METRICS.md — metrics theo cycle.
