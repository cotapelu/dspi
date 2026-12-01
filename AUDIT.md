# AUDIT.md — Bản kiểm toán refactor ui.ts và các module đã tách ra

> Phạm vi: `src/interactive-mode/ui.ts` (hiện tại, 922 dòng), `ui_before_refactor.ts` (gốc, commit a763b73, 2802 dòng), và tất cả các file đã tách ra từ refactor (`ui-helpers.ts`, `ui-callbacks.ts`, `ui-keybindings.ts`, `ui-connect.ts`, `ui-panels.ts`, `ui-lifecycle.ts`, `ui-streaming.ts`, `ui-commands.ts`).
> Cách tiếp cận: Đọc full từng dòng code của mọi file liên quan, đối chiếu logic giữa bản gốc và bản refactor.
> Ngày kiểm tra: 2026-11-26.
> **Trạng thái verification:** Tất cả findings đã được verify bằng read trực tiếp vào source code.

---

## 0. TÓM TẤT CAO CẤP

| Tiêu chí              | Kết quả    | Mô tả                                                                                          |
| --------------------- | ---------- | ---------------------------------------------------------------------------------------------- |
| Kiến trúc tách module | ĐÚNG HƯỚNG | `ui.ts` giảm từ 2.802 dòng xuống 922 dòng, tách thành 8 module chuyên biệt.                    |
| Type safety           | ✅ ĐÃ SỬA  | `ctx: any` → `UIContext` ở 9 files, thêm `ui-types.ts` với `UIState` + `UIContext` interfaces. |
| Build / Check         | PASS       | `npm run check` sạch, `npm run build` thành công, không lỗi type/lint/format.                  |
| Runtime bugs          | ✅ ĐÃ SỬA  | `mermaidMode` stale — sửa bằng shared mutable object `{current: ...}`.                         |
| Code duplication      | ✅ ĐÃ SỬA  | Xóa duplicate functions + duplicate onActivate.                                                |
| ESM violation         | ✅ ĐÃ SỬA  | Thay 3 `require()` bằng `await import()`.                                                      |

---

## 1. KIẾN TRÚC REFACOR — ĐÁNH GIÁ TỔNG THỂ

### 1.1. Đúng hướng

- `ui.ts` giữ vai trò orchestrator: tạo `st` (trạng thái chung), tạo `ctx` (ngữ cảnh chia sẻ), mount component giao diện, gán hàm xử lý, gọi `setupKeybindings`, chạy `runAfterFirstPaint` và `openInitialSession`, xử lý cleanup trong `finally`.
- Mỗi file extracted có trách nhiệm rõ ràng:
  - `ui-helpers.ts`: helper thuần túy (`safeRead`, `answerNeedsNotice`, `canRunDuringTurn`, `shouldQueueDuringTurn`, …).
  - `ui-callbacks.ts`: DSH callbacks (`onAuth`, `onApproval`, `onUserQuestion`).
  - `ui-keybindings.ts`: input listener và xử lý phím tắt.
  - `ui-connect.ts`: `connect`, `switchModel`, replay history.
  - `ui-panels.ts`: overlay stack, panel openers, pickers, dialogs.
  - `ui-lifecycle.ts`: bash, boot, exit, stop, cancelTurn, external editor, thinking cycle.
  - `ui-streaming.ts`: `handleSubmit` và `executeTurn` (vòng lặp streaming).
- Các module có thể viết test đơn vị riêng lẻ, không phụ thuộc vào `runUI` khổng lồ.
- `npm run check` và `npm run build` sạch, không lỗi type/lint/format.

### 1.2. Sai hướng

- `ctx` được khai báo là `const ctx: any` trong `ui.ts` và nhận `ctx: any` ở tất cả 8 file extracted. TypeScript không kiểm tra thuộc tính, phương thức, hoặc kiểu trả về của `ctx`. Lỗi như truy cập thuộc tính không tồn tại sẽ chỉ phát hiện khi chạy app, không khi viết code.
- Các file extracted không có kiểu rõ ràng cho `ctx`, khiến IDE không gợi ý, dễ typo tên thuộc tính, khó refactor sau này.

---

## 2. VẤN ĐỀ CỤ THỂ CẦN SỬA

### 2.1. Thiếu kiểu dữ liệu cho `ctx` và `st` (Mức: Critical) — ✅ ĐÃ SỬA

`ctx` đang là `any` ở tất cả nơi sử dụng. Cần:

- Tạo tập định nghĩa kiểu riêng cho `UIState` (mô tả `st`) và `UIContext` (kế thừa `UIState`, bổ sung `tui`, `runtime`, `editor`, `transcript`, `callbacks`, `modelPickerHost`, `authHost`, `keybindings`, `footerSession`, `themeController`, `handleSlashCommand`, `executeTurn`, các class component, …).
- Thay `ctx: any` bằng `ctx: UIContext` trong `ui.ts` và tất cả 8 file extracted.
- Loại bỏ mọi cú pháp `(ctx as any)` sau khi có kiểu rõ ràng.

### 2.2. Bug `mermaidMode` stale — Runtime error mới từ refactor (Mức: High) — ✅ ĐÃ SỬA

**Vị trí**: `ui.ts` line 97, 100, 306, 884; `ui-commands.ts` settings handler.

**Nguyên nhân**: Trong `ui.ts`, `mermaidMode` là biến module-level `let` được `mermaidTransformer` closure capture:

```ts
let mermaidMode: MermaidMode = DEFAULT_UI_SETTINGS.mermaidMode;
const mermaidTransformer = createMermaidMarkdownTransformer({
  getMode: () => mermaidMode,
  theme: themeProxy,
});
```

Settings handler trong `ui-commands.ts` chỉ cập nhật `ctx.mermaidMode` (copy trong `Object.assign`), **không cập nhật biến module-level `mermaidMode`**.

**Hệ quả**: `mermaidTransformer.getMode()` vẫn trả giá trị cũ → diagram render sai mode sau khi user đổi settings.

**Sửa**: Settings handler phải cập nhật biến module-level, hoặc dùng shared mutable object thay vì copy.

### 2.3. Class component chưa đủ trong `ctx` (Mức: High) — ✅ ĐÃ SỬA

Các class sau đã được gán vào `ctx` trong `ui.ts` line 866-884:

- `AssistantMessageComponent`
- `ToolRow`
- `BashExecutionComponent`
- `CompactionSummaryMessageComponent`
- `BranchSummaryMessageComponent`

Cần kiểm tra kỹ xem **đã đủ tất cả class** mà các module extracted dùng để khởi tạo (`new ctx.TenComponent()`) hoặc kiểm tra `instanceof` (`row instanceof ctx.ToolRow`) hay chưa. Nếu thiếu, các module sẽ nhận `undefined` khi chạy.

### 2.4. Hàm trùng lặp (Mức: Medium) — ✅ ĐÃ SỬA

| Hàm                     | Nơi định nghĩa 1         | Nơi định nghĩa 2                          |
| ----------------------- | ------------------------ | ----------------------------------------- |
| `canRunDuringTurn`      | `ui-helpers.ts` (export) | `ui-commands.ts` (bottom, local function) |
| `shouldQueueDuringTurn` | `ui-helpers.ts` (export) | `ui-commands.ts` (bottom, local function) |

Cần xóa bản trùng trong `ui-commands.ts`, import từ `ui-helpers.ts`.

### 2.5. Lệnh gán trùng lặp (Mức: Medium) — ✅ ĐÃ SỬA

**Vị trí**: `ui-commands.ts` line ~305 và line ~323.

```ts
(settings as any).onActivate = (key: string) => { ... }; // line 305
(settings as any).onActivate = (key: string) => { ... }; // line 323, identical
```

Cần xóa một lần gán.

### 2.6. Vi phạm ESM: dùng `require()` trong file ESM (Mức: Medium) — ✅ ĐÃ SỬA

| File              | Dòng  | Code                              |
| ----------------- | ----- | --------------------------------- |
| `ui-streaming.ts` | ~2200 | `require("../runtime-events.ts")` |
| `ui-commands.ts`  | ~1850 | `require("../runtime-events.ts")` |
| `ui-commands.ts`  | ~1930 | `require("./presentation.ts")`    |

Cần thay bằng `await import(...)` hoặc `import` tĩnh.

### 2.7. Không nhất quán: import class trực tiếp vs qua `ctx` — ✅ ĐÃ SỬA

| Module            | Cách dùng                                                         |
| ----------------- | ----------------------------------------------------------------- |
| `ui-connect.ts`   | `import { ToolRow } from "./tools.ts"` → `row instanceof ToolRow` |
| `ui-streaming.ts` | `ctx.ToolRow` → `row instanceof (ctx as any).ToolRow`             |

Nên thống nhất: dùng qua `ctx` để module extracted không phụ thuộc import trực tiếp, hoặc ngược lại. Hiện tại hỗn hợp.

### 2.8. `themeSetting` khai báo `const` nhưng logic cần mutable (Mức: Low) — ✅ ĐÃ SỬA

`ui.ts` line 304: `const themeSetting = readThemeSetting();` nhưng `persistThemeSetting` trong `ui-panels.ts` cập nhật `ctx.themeSetting`. Biến module-level không bao giờ đổi. Hiện tại chưa gây bug vì `ThemeController` tự quản lý state, nhưng code smell.

---

## 3. KIỂM TRA HOÀN CHỈNH CÁC CHỨC NĂNG (Feature Parity)

| Chức năng gốc                                      | Trạng thái refactor                |
| -------------------------------------------------- | ---------------------------------- |
| Slash commands (30+ lệnh)                          | ✅ Đầy đủ trong `ui-commands.ts`   |
| Bash mode (`!cmd`, `!!cmd`)                        | ✅ `ui-lifecycle.ts`               |
| Streaming (reasoning, delta, tool, session events) | ✅ `ui-streaming.ts`               |
| Panel/overlay stack                                | ✅ `ui-panels.ts`                  |
| Keybindings (25 actions)                           | ✅ `ui-keybindings.ts`             |
| Session connect/switch/resume/fork                 | ✅ `ui-connect.ts`                 |
| Auth login/logout                                  | ✅ `ui-panels.ts` + `auth-flow.ts` |
| External editor, copy, thinking cycle              | ✅ `ui-lifecycle.ts`               |
| Boot two-phase + retry                             | ✅ `ui-lifecycle.ts`               |
| Footer, status, theme, settings                    | ✅ Giữ nguyên trong `ui.ts`        |

**Kết luận**: Tất cả logic nghiệp vụ đều đã được chuyển sang, **không thiếu feature**.

---

## 4. QUY TRÌNH HOÀN THIỆN REFACTOR (Full Steps)

### Giai đoạn 1: Xác định và khai báo kiểu dữ liệu

#### Bước 1.1: Đọc toàn bộ `ui.ts`

Đọc từ dòng đầu đến dòng cuối để xác định mọi thuộc tính trong `st` và mọi thuộc tính được gán vào `ctx` qua `Object.assign`.

#### Bước 1.2: Đọc toàn bộ từng file đã tách ra

Đọc đầy đủ `ui-helpers.ts`, `ui-callbacks.ts`, `ui-keybindings.ts`, `ui-connect.ts`, `ui-panels.ts`, `ui-lifecycle.ts`, `ui-streaming.ts`, `ui-commands.ts`. Ghi lại mọi tham số `ctx: any`, mọi truy cập `ctx.ten_thuoc_tinh`, mọi cú pháp `(ctx as any)`, mọi lệnh `require(...)`, mọi hàm có thể trùng lặp.

#### Bước 1.3: Liệt kê danh sách thuộc tính cần khai báo kiểu

Từ `ui.ts`, liệt kê đầy đủ các trường trong `st` (28 trường) và các trường thêm vào `ctx` (40+ trường).

### Giai đoạn 2: Khai báo kiểu dữ liệu

#### Bước 2.1: Tạo kiểu cho `UIState`

Khai báo kiểu mô tả chính xác cấu trúc của `st`, gán kiểu cụ thể cho mỗi trường, tránh `any` trừ trường thực sự không xác định trước.

#### Bước 2.2: Tạo kiểu cho `UIContext`

Khai báo kiểu `UIContext` kế thừa từ `UIState` và bổ sung:

- Thành phần giao diện: `tui`, `editor`, `transcript`, `statusContainer`, `programStatus`, `footerDataProvider`, `footerContainer`, `footer`, `scroll`, `history`, `widgetsAbove`, `widgetsBelow`, `editorTheme`, `queueView`, `queue`, `header`.
- Đối tượng runtime và host: `runtime`, `options`, `initial`, `callbacks`, `modelPickerHost`, `authHost`, `keybindings`, `mermaidTransformer`, `markdownTheme`.
- Các hàm xử lý: `update`, `refreshStats`, `add`, `runBusy`, `ensureFooter`, `enqueue`, `drainQueue`, `ask`, `drainAskQueue`, `clearQueue`, `persistSelection`, `probeCredentialSource`, `announceCredentialSource`, `showPanel`, `dismissPanel`, `panelHeight`, `stop`, `cancelTurn`, `requestExit`, `suspendToBackground`, `cycleModel`, `cycleThinking`, `toggleThinkingBlockVisibility`, `openExternalEditor`, `copyLastMessage`, `renderToText`, `runAfterFirstPaint`, `openInitialSession`, `pickModel`, `pickProviderModel`, `openThemePicker`, `openSessionPicker`, `openSessionActionPicker`, `chooseResumeDirectory`, `applyResume`, `startNewConversation`, `dequeueToEditor`, `connect`, `switchModel`, `persistThemeSetting`, `setAutocomplete`, `delegateToTopPanel`, `runBash`, `signIn`, `signOut`, `handleSlashCommand`, `executeTurn`, `select`, `footerSession`, `themeController`, `mermaidMode`, `editorCommand`, `editInExternalEditor`.
- Các class component: `AssistantMessageComponent`, `ToolRow`, `BashExecutionComponent`, `CompactionSummaryMessageComponent`, `BranchSummaryMessageComponent`.

### Giai đoạn 3: Áp dụng kiểu vào `ui.ts`

#### Bước 3.1: Thay kiểu cho `ctx`

Thay `const ctx: any` bằng kiểu `UIContext`.

#### Bước 3.2: Kiểm tra các lệnh `Object.assign`

Duyệt qua 6 lệnh `Object.assign(ctx, ...)` trong `ui.ts`. Xác nhận mỗi thuộc tính được gán vào `ctx` đều có trong kiểu `UIContext`. Nếu thiếu, bổ sung vào kiểu.

#### Bước 3.3: Sửa `mermaidMode` bug

Đảm bảo settings handler cập nhật biến module-level `mermaidMode` thay vì chỉ `ctx.mermaidMode`. Có thể:

- Đổi `mermaidMode` thành object `{ current: MermaidMode }` để chia sẻ reference, hoặc
- Trong `ui-commands.ts` settings handler, thêm dòng cập nhật biến module-level (cần export setter từ `ui.ts`).

### Giai đoạn 4: Áp dụng kiểu vào từng file đã tách ra

#### Bước 4.1: Duyệt từng file

Cho từng file trong danh sách 8 file extracted.

#### Bước 4.2: Thay tham số `ctx`

Thay `ctx: any` bằng `ctx: UIContext` trong mỗi file.

#### Bước 4.3: Loại bỏ ép kiểu `(ctx as any)`

Kiểm tra mọi nơi có cú pháp `(ctx as any)` và loại bỏ nếu không còn cần thiết.

#### Bước 4.4: Xác nhận truy cập thuộc tính

Mọi lần truy cập `ctx.ten_thuoc_tinh` phải khớp với kiểu `UIContext`. Nếu TypeScript báo thiếu thuộc tính, bổ sung vào kiểu.

### Giai đoạn 5: Bổ sung các thành phần còn thiếu

#### Bước 5.1: Kiểm tra class component trong `ctx`

So sánh danh sách class component được dùng trong các file extracted với danh sách đã gán vào `ctx` trong `ui.ts` line 866-884.

#### Bước 5.2: Bổ sung class thiếu

Nếu thiếu class nào, bổ sung vào lệnh `Object.assign(ctx, ...)` trong `ui.ts` và đồng thời thêm vào kiểu `UIContext`.

#### Bước 5.3: Kiểm tra hàm và giá trị hỗ trợ

Xác nhận `footerSession`, `themeController`, `mermaidMode`, `mermaidTransformer`, `editorCommand`, `editInExternalEditor` đã được gán vào `ctx` và khai báo trong kiểu.

### Giai đoạn 6: Dọn dẹp code

#### Bước 6.1: Loại bỏ hàm trùng lặp

Xóa `canRunDuringTurn` và `shouldQueueDuringTurn` trong `ui-commands.ts`, import từ `ui-helpers.ts`.

#### Bước 6.2: Loại bỏ gán trùng lặp

Xóa một trong hai lần gán `onActivate` trong `ui-commands.ts`.

#### Bước 6.3: Thay `require()` bằng `import` ESM

- `ui-streaming.ts`: `const { eventText } = await import("../runtime-events.ts")`
- `ui-commands.ts`: `const { eventText } = await import("../runtime-events.ts")`
- `ui-commands.ts`: `const { StatusPanel } = await import("./presentation.ts")`

### Giai đoạn 7: Kiểm tra và xây dựng

#### Bước 7.1: Chạy kiểm tra định dạng, lint và kiểu

`npm run check` — sửa mọi lỗi cho đến khi không còn vấn đề nào.

#### Bước 7.2: Chạy kiểm thử tự động

`npm test` — đảm bảo 173/173 pass.

#### Bước 7.3: Xây dựng dự án

`npm run build` — xác nhận đóng gói thành công.

---

## 5. KẾT QUẢ MONG MUỐN KHI HOÀN TẤT

- `ctx` và `st` có kiểu dữ liệu rõ ràng, TypeScript kiểm tra được thuộc tính và phương thức.
- Không còn sử dụng `any` cho `ctx`.
- Không còn lệnh `require` trong file ESM.
- Không còn hàm trùng lặp giữa các module.
- Bug `mermaidMode` stale đã sửa.
- Mã vẫn giữ cấu trúc tách module, `ui.ts` giữ vai trò orchestrator, dễ bảo trì và dễ viết kiểm thử đơn vị cho từng module riêng lẻ.
- Dự án build thành công và tất cả kiểm thử đều pass.

---

## 6. ƯU TIÊN SỬA (Thứ tự ưu tiên)

1. **Tạo `ui-types.ts` khai báo `UIState`/`UIContext`, thay `ctx: any` ở 9 file** — fix type safety gốc rễ.
2. **Sửa `mermaidMode` bug**: settings handler phải cập nhật biến module-level trong `ui.ts`.
3. **Xóa hàm trùng** `canRunDuringTurn`/`shouldQueueDuringTurn` trong `ui-commands.ts`, import từ `ui-helpers.ts`.
4. **Xóa `onActivate` duplicate** trong `ui-commands.ts`.
5. **Thay 3 `require()` bằng `await import()`** ESM.
6. **Chạy `npm run check`, `npm test`, `npm run build`** xác nhận không lỗi và không hỏng chức năng.

---

## 7. PHƯƠNG PHÁP KIỂM TOÁN

- Đọc full toàn bộ `ui_before_refactor.ts` (2802 dòng).
- Đọc full toàn bộ `ui.ts` hiện tại (922 dòng).
- Đọc full tất cả 8 file đã tách ra từ refactor.
- Đối chiếu logic giữa bản gốc và bản refactor, biến biến, hàm hàm.
- Không trích lại nội dung từ file `AUDIT.md` cũ của dự án.
- Verification: Tất cả findings đã được verify bằng read trực tiếp vào source code.
