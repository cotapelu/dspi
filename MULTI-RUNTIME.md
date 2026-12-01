# MULTI-RUNTIME.md — Controller for N Top-Level Agents (design doc)

> Trạng thái: **CHƯA TRIỂN KHAI** — design doc. Viết lại 2026-12-01 sau full-read
> audit: mọi ràng buộc bên dưới đã đối chiếu với code hiện tại (`runtime.ts`,
> `ui.ts`, `ui-context.ts`).

## Goal

Run and manage N top-level agents in one process via interactive mode, with
mouse-click pane selection and input routing to the active agent.

## Highest Boundary

- `Runtime` is the highest app-level class passed to the UI.
- Use a **pool of `Runtime` instances**, not Agent/subagent objects.

## Ràng buộc thực tế của code hiện tại (quan trọng cho thiết kế)

| Hiện trạng (đã verify)                                                                                                              | Hệ quả cho multi-runtime                                                              |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `Runtime` giữ **một** `handle` duy nhất; `open()` gọi `this.close()` trước khi tạo session mới (`runtime.ts:446-460`)               | Pool cần mỗi Runtime một process/context riêng, hoặc nới `close()` thành "deactivate" |
| Handlers dùng chung `ctx.on(...)` (`approval/request`, `user-questions/request`, `llm-pi-ai/request-headers`) lọc qua `owns(agent)` | Đã hỗ trợ nhiều agent cùng ctx — điểm mở tiếp theo của kiến trúc                      |
| `UIState`/`UIContext` là **một** bộ state cho một session (`route`, `stats`, `toolLog`, transcript…)                                | Cần per-pane state container thay vì `st` dạng phẳng                                  |
| `ui.ts` giữ các closure (`footer`, `queue`, `liveAssistant`) gắn tới một phiên                                                      | Cần tách transcript/queue/status thành component per-pane                             |
| `stats()`/`refreshStats()` ghi vào `st.stats` chung                                                                                 | Footer per-pane cần stats fan-out theo session id                                     |
| `messageCounts` memo + `ofmOpencodeSessionIds` map là per-Runtime instance state                                                    | Mỗi Runtime trong pool giữ bộ nhớ riêng — chấp nhận được (bounded)                    |
| `pending-runtime` proxy assume **một** runtime attach (`plugin.ts`)                                                                 | Boot path cần biết pool size trước khi tạo proxy                                      |

## Architecture (đề xuất)

### 1. Runtime Pool

- `Runtime[]` (N instances); mỗi instance owns handle/session/model.
- Tất cả share one `Context`; handlers filter qua `owns(agent)` — **đã có sẵn**.
- `Runtime.close()` cần tách thành `deactivate()` (giữ session, nhả handle) để
  switch pane không đóng hội thoại.

### 2. Controller UI

- N panes (transcript + status) + global status bar.
- Mouse click selects the active pane (pi-tui `MouseRegion` đã dùng ở nhiều
  component — header, thinking block, tool row).

### 3. Input Routing

- Prompt goes to the active runtime's session.
- `/switch <id>` hoặc keybinding làm fallback.

### 4. Lifecycle

- Spawn/dispose/cancel per runtime — `ActivitySet` + `abortActivities()` mỗi
  instance đã cho phép cancel độc lập.

### 5. Coordination (same directory)

- `coord.json` (task, owner, status, paths).
- File claim locks.
- Serialized submit + check/test + commit.

## Minimal Implementation Order

1. **Per-pane state first** — tách `UIState` thành map `sessionId → PaneState`
   (đây là tiền đề cho mọi bước sau; không làm bước này, mọi thứ khác sẽ xung đột
   trên `st` dùng chung).
2. Monitor only (status + output tail) + click select.
3. Input routing to active runtime.
4. Lifecycle controls (`deactivate` thay `close`).
5. Coordination (claim + submit).

## Constraints

- Same process, multiple Runtime.
- Same directory → serialize writes.
- Extend UI/runtime pool only; do not touch the agent loop.
- Không phá vỡ overlay stack (`showPanel`/`dismissPanel`) — panel ownership
  hiện gắn với `st.selecting`/`st.decision` dạng phẳng.
- Không phá vỡ single-SIGINT invariant đang được sửa (AUDIT.md B9).

## Verification Plan

- Unit: per-pane state reducer, input routing, `deactivate`/`activate` cycle.
- Boot: `test/runtime.test.ts` mở rộng cho pool (2 runtimes, cùng ctx).
- Manual: click pane → gõ prompt → đúng pane nhận; cancel pane A không ảnh hưởng pane B.
