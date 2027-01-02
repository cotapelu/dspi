# Project State

Snapshot trạng thái dự án (dspi) — cập nhật sau mỗi cycle theo AGENTS.md §14.

## Tổng quan

dspi: TUI Interactive Mode Coding Agent for DeepSeek Harness (DSH). Booting DSH trong chính process, wrap Agent trong Runtime. Không phải DSH plugin; chạy trên Node ≥ 24.9.0.

## Trạng thái hiện tại (verify bằng lệnh thật, 2027-01-02)

- **Suite**: 1485 tests passed, 4 skipped, 1489 total, 144 files, exit 0 (`npm run test:run`, 2027-01-02, verify bằng lệnh thật).
- **`npm run check`** clean: `typecheck` exit 0, `lint` 0 errors/0 warnings (245 files), format pass (2027-01-02).
- **Coverage all-files**: 68.59% stmts / 61.98% branches / 68.93% funcs / 69.92% lines, exit 0 (`npm run test:cov`, v8 provider chạy được — không thiếu `@vitest/coverage-v8` như bản đồ cũ ghi).
- **`npm run security:scan`**: exit 0 (xem TODO.md mục A-1).
- Dependency hiện tại: cordis 4.3.0 · cordis-plugin-loader 1.3.0 · cordis-plugin-group/include ^1.3.0 · mọi `@deepseek-ai/dsh-*` 0.4.0-rc.2 (`@deepseek-ai/dsh-workflow` đã bỏ — không có 0.4.0-rc.2 và không dùng trong repo).

## Việc còn lại (xem TODO.md)

- A-1: security ratchet (36 advisories) — owner quyết (baseline hay fix).
- A-2/A-3: node-pty, vite.config.ts ignorePatterns, pre-commit audit gap — owner quyết.
- B: coverage 68.69% stmts / 62.12% branches / 68.99% funcs / 70.02% lines (target 80%); `runtime-deps.ts` (từ 22.22%) và `runtime-fetch-lanes.ts` hiện 100% stmts/funcs/lines.
- D: product gaps (share, user themes, extension UI, settings rows, LSP, queue injection, /tree jump).

## Liên kết

- TODO.md — danh sách việc còn lại + lịch sử done.
- docs/AGENT_METRICS.md — metrics theo cycle.
