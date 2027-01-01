# AUDIT — Báo cáo các chỗ bị che (exception / disable rule)

Ngày tạo: 2026-12-31
Trạng thái verify: `npm run lint` ✅ · `npm run check` ✅ · `npm run typecheck` ✅ · `npm run build` ✅ · `npm run test` 800/800 ✅

---

## 1. TỔNG QUAN

| Loại                                           | Số lượng                |
| ---------------------------------------------- | ----------------------- |
| File-level exceptions trong `vite.config.ts`   | 19 nhóm file            |
| Inline `eslint-disable-next-line` trong source | 9 chỗ                   |
| Inline `oxlint-disable-next-line` trong source | 1 chỗ                   |
| Inline `@ts-nocheck` trong source              | 1 chỗ                   |
| `@ts-ignore` / `@ts-expect-error`              | 0 chỗ                   |
| Override ngưỡng rule                           | 3 nhóm                  |
| **Tổng cộng**                                  | **23+ nhóm/chỗ bị che** |

---

## 2. FILE-LEVEL EXCEPTIONS TRONG `vite.config.ts`

### ignorePatterns (bỏ qua hoàn toàn khỏi lint)

| #   | File                                                        | Dòng  | Ghi chú                                 |
| --- | ----------------------------------------------------------- | ----- | --------------------------------------- |
| 1   | `src/runtime/custom-providers/nvidia-extra.ts`              | ?     | File generated từ API                   |
| 2   | `src/runtime/custom-providers/kilo-models.generated.ts`     | 4,297 | File generated từ Kilo API (data table) |
| 3   | `src/runtime/custom-providers/ofm-kilo-models.generated.ts` | 119   | File generated từ Kilo API              |
| 4   | `src/runtime/custom-providers/ofm-provider/opencode-o2a.ts` | 1,139 | Bắt đầu bằng `// @ts-nocheck`           |

### overrides (tắt rule theo file)

| #   | File                                                         | Dòng  | Rule bị tắt                                      | Rule đó kiểm tra gì                | Lí do tắt                                                       |
| --- | ------------------------------------------------------------ | ----- | ------------------------------------------------ | ---------------------------------- | --------------------------------------------------------------- |
| 5   | `src/runtime/runtime.ts`                                     | 1,492 | `max-lines: off`                                 | Giới hạn 500 dòng/file             | File quá lớn, chưa refactor xong (đã giảm 1,683→1,492 — Tuần 2) |
| 6   | `src/interactive-mode/components/tree-selector.ts`           | 1,801 | `max-lines: off`                                 | Giới hạn 500 dòng/file             | File quá lớn, chưa tách module                                  |
| 7   | `src/interactive-mode/ui.ts`                                 | 61    | `no-sync: off`                                   | Cấm I/O đồng bộ                    | Entry point                                                     |
| 8   | `src/interactive-mode/components/session-selector-search.ts` | ?     | `no-sync: off`                                   | Cấm I/O đồng bộ                    |                                                                 |
| 9   | `src/interactive-mode/ui-helpers.ts`                         | ?     | `no-sync: off`                                   | Cấm I/O đồng bộ                    |                                                                 |
| 10  | `src/cli.ts`                                                 | ?     | `no-sync: off`                                   | Cấm I/O đồng bộ                    | Entry point CLI                                                 |
| 11  | `src/runtime/dsh-boot.ts`                                    | ?     | `no-sync: off`                                   | Cấm I/O đồng bộ                    | File boot khởi động app                                         |
| 12  | `src/interactive-mode/tui-console.ts`                        | ?     | `no-sync: off`                                   | Cấm I/O đồng bộ                    | Console TUI                                                     |
| 13  | `src/interactive-mode/theme/theme.ts`                        | ?     | `no-sync: off`                                   | Cấm I/O đồng bộ                    |                                                                 |
| 14  | `src/interactive-mode/keybindings.ts`                        | ?     | `no-sync: off`                                   | Cấm I/O đồng bộ                    |                                                                 |
| 15  | `src/interactive-mode/utils/version.ts`                      | ?     | `no-sync: off`                                   | Cấm I/O đồng bộ                    |                                                                 |
| 16  | `src/interactive-mode/settings-store.ts`                     | ?     | `no-sync: off`                                   | Cấm I/O đồng bộ                    |                                                                 |
| 17  | `src/interactive-mode/footer-data-provider.ts`               | ?     | `no-sync: off`                                   | Cấm I/O đồng bộ                    |                                                                 |
| 18  | `src/runtime/plugin-patch.ts`                                | ?     | `no-sync: off`                                   | Cấm I/O đồng bộ                    |                                                                 |
| 19  | `src/runtime/custom-providers/ofm-provider/**`               | ?     | `no-sync`, `no-explicit-any`, `no-magic-numbers` | Cấm sync I/O, cấm `any`, cấm số ma | Mã OFM provider, quy ước riêng                                  |

---

## 3. INLINE DISABLE COMMENTS TRONG SOURCE CODE

### `eslint-disable-next-line` — 9 chỗ

| #   | File                                   | Dòng | Rule bị tắt                            | Rule đó kiểm tra gì                                 |
| --- | -------------------------------------- | ---- | -------------------------------------- | --------------------------------------------------- |
| 1   | `src/interactive-mode/cli-auth.ts`     | 198  | `@typescript-eslint/no-base-to-string` | Cấm `.toString()` trên giá trị không chắc là string |
| 2   | `src/interactive-mode/ui-lifecycle.ts` | 396  | `no-control-regex`                     | Cấm regex kiểm tra ký tự điều khiển                 |
| 3   | `src/interactive-mode/utils/ansi.ts`   | 21   | `no-control-regex`                     | Cùng trên                                           |
| 4   | `src/interactive-mode/theme/theme.ts`  | 173  | `no-control-regex`                     | Cùng trên                                           |
| 5   | `src/interactive-mode/theme/theme.ts`  | 176  | `no-control-regex`                     | Cùng trên                                           |
| 6   | `src/interactive-mode/theme/theme.ts`  | 178  | `no-control-regex`                     | Cùng trên                                           |
| 7   | `src/interactive-mode/theme/theme.ts`  | 180  | `no-control-regex`                     | Cùng trên                                           |
| 8   | `src/interactive-mode/theme/theme.ts`  | 182  | `no-control-regex`                     | Cùng trên                                           |
| 9   | `src/interactive-mode/theme/theme.ts`  | 184  | `no-control-regex`                     | Cùng trên                                           |

### `oxlint-disable-next-line` — 1 chỗ

| #   | File                                    | Dòng | Rule bị tắt                     | Rule đó kiểm tra gì                                   |
| --- | --------------------------------------- | ---- | ------------------------------- | ----------------------------------------------------- |
| 10  | `src/interactive-mode/config-panels.ts` | 154  | `dspi/panel-dismiss-in-finally` | Không được gọi `dismissPanel()` trong block `finally` |

### `@ts-nocheck` — 1 chỗ

| #   | File                                                        | Dòng | Rule bị tắt   | Rule đó kiểm tra gì                                                 |
| --- | ----------------------------------------------------------- | ---- | ------------- | ------------------------------------------------------------------- |
| 11  | `src/runtime/custom-providers/ofm-provider/opencode-o2a.ts` | 1    | `@ts-nocheck` | Tắt toàn bộ type checking cho file (1,139 dòng, port từ code JS cũ) |

### `@ts-ignore` / `@ts-expect-error`

- **0 chỗ** — không có.

---

## 4. OVERRIDE NGẪN RULE (không tắt hoàn toàn, chỉ thay số)

| Scope                     | Rule                     | Mặc định | Giá trị hiện tại                                       | Ý nghĩa                           |
| ------------------------- | ------------------------ | -------- | ------------------------------------------------------ | --------------------------------- |
| `src/interactive-mode/**` | `max-lines-per-function` | 30       | 50                                                     | Cho phép hàm dài hơn ở UI         |
| `src/runtime/**`          | `no-restricted-imports`  | —        | Cấm import `**/interactive-mode/**`                    | Ngăn runtime import UI (tách lớp) |
| `src/utils/**`            | `no-restricted-imports`  | —        | Cấm import `**/runtime/**` và `**/interactive-mode/**` | Ngăn utils import runtime/UI      |

---

## 5. HAI "VÙI LỒNG" LỚN NHẤT (cần xử lý tiếp theo)

| File                                               | Dòng  | Vấn đề                                                                       |
| -------------------------------------------------- | ----- | ---------------------------------------------------------------------------- |
| `src/runtime/runtime.ts`                           | 1,492 | Đang bị tắt `max-lines`; đã đạt target <1500L (Tuần 2), tách tiếp theo slice |
| `src/interactive-mode/components/tree-selector.ts` | 1,801 | Đang bị tắt `max-lines`, cần tách thành component con                        |

---

## 6. CHÚ THÍCH

- `no-sync`: cấm gọi I/O đồng bộ (`fs.readFileSync`, `fs.writeFileSync`, …) để không block event loop.
- `no-control-regex`: cấm regex kiểm tra ký tự điều khiển (control char), vì có thể gây ReDoS.
- `no-base-to-string`: cấm `.toString()` ngầm trên giá trị không chắc là string.
- `dspi/panel-dismiss-in-finally`: luật nội bộ dspi, không được gọi `dismissPanel()` trong block `finally`.
- `max-lines`: giới hạn 500 dòng/file để tránh God Object.
- `max-lines-per-function`: giới hạn 30-50 dòng/hàm để tránh hàm quá dài.
- `no-explicit-any`: cấm kiểu `any` trong TypeScript.
- `no-magic-numbers`: cấm số ma không tên trong code.
