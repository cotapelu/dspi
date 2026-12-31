# TODO.md — Danh sách việc cần làm (căn cứ vào toàn bộ code `src/` + `test/`)

Tất cả mục dưới đây được tái kiểm chứng sau khi grep lại **cả `src/` lẫn `test/`**. Phiên bản trước bị lệch: nó đánh dấu "dead code" chỉ dựa trên điểm import trong `src/`, bỏ sót test/ consumers — sửa lại ở P0/P1-16/P1-13.

---

## P0 — Dead code, phân loại lại (không xóa hàng loạt)

### P0-A. Runtime-dead nhưng test-live — KHÔNG xóa khi chưa cập nhật test

Các file này không bao giờ được mount trong dspi (lane `ofm-provider/` là pi-extension port tách biệt, TUI dùng đường `llm-pi-ai` của `catalog.ts`), nhưng **là nguồn nuôi của test suite hiện tại (800/800 xanh)**:

| File                                          | Test consumer                                                                                |
| --------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `ofm-provider/catalog.ts`                     | `test/ofm-catalog.test.ts`                                                                   |
| `ofm-provider/catalog-static.ts`              | transitive qua `catalog.ts`                                                                  |
| `ofm-provider/chains.ts`                      | `test/ofm-chains.test.ts`                                                                    |
| `ofm-provider/chains-strategy.ts`             | transitive qua `chains.ts:323` re-export                                                     |
| `ofm-provider/transport.ts`                   | `test/ofm-transport.test.ts`                                                                 |
| `ofm-provider/transport-friendly.ts`          | transitive qua `transport.ts:481` re-export                                                  |
| `ofm-provider/opencode-bridge.ts`             | `test/ofm-bridge.test.ts`                                                                    |
| `ofm-provider/opencode-o2a.ts`                | `test/opencode-o2a.test.ts` (cũng là file `@ts-nocheck`)                                     |
| `ofm-provider/fingerprint.ts`                 | `test/ofm-fingerprint.test.ts`                                                               |
| `ofm-provider/bun-fetch.ts`                   | `test/bun-fetch.test.ts`, `test/ofm-bun-fetch.test.ts`                                       |
| `ofm-provider/opencode-sdk.ts`                | `test/ofm-opencode-sdk.test.ts`                                                              |
| `custom-providers/ofm-opencode-sdk-models.ts` | `test/ofm-opencode-sdk.test.ts` (đồng thời trùng lặp data 100% với `ofm-opencode-models.ts`) |

Xóa nhóm này ⇒ phải sửa/xoá luôn các test tương ứng, và đó là quyết định của người giữ repo, không phải việc cơ học.

### P0-B. Dead hoàn toàn (không ai import — src lẫn test) — ứng viên xóa an toàn

Sau mỗi lần xóa phải chạy `npm run check && npm test`.

| #           | File                                                                                                                                                                                                                                     | Ghi chú                                                                                                    |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| P0-B1       | `ofm-provider/index.ts`                                                                                                                                                                                                                  | pi-extension entry (`pi.registerProvider`, `pi.registerCommand('ofm')`) — không có import site nào         |
| P0-B2       | `ofm-provider/kilo.ts`                                                                                                                                                                                                                   | provider impl, không có consumer                                                                           |
| P0-B3       | `ofm-provider/opencode.ts`                                                                                                                                                                                                               | provider impl, không có consumer                                                                           |
| P0-B4       | `ofm-provider/opencode-sdk-server.ts`                                                                                                                                                                                                    | chỉ được `opencode-sdk.ts` dùng (transitively dead)                                                        |
| P0-B5       | `ofm-provider/opencode-sdk-turn.ts`                                                                                                                                                                                                      | chỉ được `opencode-sdk.ts` dùng (transitively dead)                                                        |
| P0-B6       | `ofm-provider/chain-commands-add.ts`                                                                                                                                                                                                     | chỉ được `index.ts` dùng                                                                                   |
| P0-B7       | `ofm-provider/chain-commands-dispatch.ts`                                                                                                                                                                                                | chỉ được chain-commands khác dùng                                                                          |
| P0-B8       | `ofm-provider/chain-commands-edit.ts`                                                                                                                                                                                                    | chỉ được `index.ts` dùng                                                                                   |
| P0-B9       | `ofm-provider/chain-commands-remove.ts`                                                                                                                                                                                                  | chỉ được `index.ts` dùng                                                                                   |
| P0-B10      | `ofm-provider/chain-commands-set.ts`                                                                                                                                                                                                     | chỉ được `index.ts` dùng                                                                                   |
| P0-B11      | `ofm-provider/chain-registry.ts`                                                                                                                                                                                                         | chỉ được chain-commands dùng                                                                               |
| P0-B12      | `ofm-provider/chain-store.ts`                                                                                                                                                                                                            | chỉ được chain-commands + `index.ts` dùng                                                                  |
| P0-B13      | `ofm-provider/disclaimer.ts`                                                                                                                                                                                                             | chỉ được `index.ts` dùng                                                                                   |
| P0-B14      | `ofm-provider/saver-commands.ts`                                                                                                                                                                                                         | chỉ được `index.ts` dùng                                                                                   |
| P0-B15      | `ofm-provider/saver-stats.ts`                                                                                                                                                                                                            | chỉ được kilo.ts/opencode.ts dùng (dead chuỗi)                                                             |
| P0-B16      | `ofm-provider/saver-store.ts`                                                                                                                                                                                                            | chỉ được `index.ts` + kilo/opencode dùng                                                                   |
| P0-B17..B36 | `ofm-provider/token-saver/**` (20 file: index, applyFilter, autodetect, constants, hitLine, prompts, registry, filters/buildOutput, dedupLog, find, gitDiff, gitLog, gitStatus, grep, ls, readNumbered, searchList, smartTruncate, tree) | chỉ được kilo.ts/opencode.ts + saver-commands dùng                                                         |
| P0-B37      | `custom-providers/index.ts`                                                                                                                                                                                                              | re-export kilo-config, không có consumer nào (src lẫn test)                                                |
| P0-B38      | `custom-providers/kilo-row-to-model.ts`                                                                                                                                                                                                  | không có consumer                                                                                          |
| P0-B39      | `custom-providers/merge-rosters.ts`                                                                                                                                                                                                      | không có consumer                                                                                          |
| P0-B40      | `interactive-mode/components/skill-invocation-message.ts`                                                                                                                                                                                | chỉ re-export qua barrel, không consumer thật                                                              |
| P0-B41      | `interactive-mode/presentation.ts` `SecretInput` (L271-277)                                                                                                                                                                              | không có consumer nào; `LoginDialog` tự có `handleSecretInput`                                             |
| P0-B42      | `interactive-mode/components/session-selector-render.ts`                                                                                                                                                                                 | **toàn file không ai import** (cả `src/` lẫn `test/`) — chứa `formatAge`, `renderList`, `renderSessionRow` |
| P0-B43      | `components/session-selector-search.ts` `formatSessionDate` (L48)                                                                                                                                                                        | không có consumer nào (bản `formatAge` ở `session-selector-header.ts:23` mới là bản live)                  |

### P0-C. Quyết định sản phẩm — không tự ý xóa

- Toàn bộ cây `ofm-provider/` là port của pi-extension "Our Free Model" (chạy trong host `pi`, dspi dùng đường `llm-pi-ai` khác). Giữ hay xóa cần quyết định của chủ repo, đồng thời cập nhật test tương ứng (P0-A).
- `/share` placeholder (P2-1), user themes (P2-2), extension UI (P1-13), LSP (P2-5): xem các phần bên dưới.

---

## P1 — Chất lượng code cần xử lý

| #     | File                                                                                       | Dòng     | Vấn đề                                                                                                                                                                                                                                        | Bằng chứng                                                                                            |
| ----- | ------------------------------------------------------------------------------------------ | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| P1-1  | `ofm-provider/opencode-o2a.ts`                                                             | 1, 39-71 | `@ts-nocheck` (L1), biến `var` dùng **trước khi khai báo** (`SHIFT_24` dùng L39 trước khi gán L64, `MULTIPLIER_16777216` dùng L39 trước L69); port thô từ JS                                                                                  | 1,139 dòng                                                                                            |
| P1-2  | `runtime/runtime.ts`                                                                       | 1-1685   | God Object: 1685 dòng (tắt `max-lines`), ~100 public members, logic đã trích ra 20+ domain module nhưng class vẫn giữ mọi getter/delegator                                                                                                    | L185-1684                                                                                             |
| P1-3  | `components/tree-selector.ts`                                                              | 1-1801   | God Object: 1,801 dòng (tắt `max-lines`), cần tách thành component con                                                                                                                                                                        | 1,801 dòng                                                                                            |
| P1-4  | `runtime/runtime-auth.ts`                                                                  | 193      | Non-null assertion `this.agent.model.current()!.provider` có thể throw khi chưa có model                                                                                                                                                      | L193                                                                                                  |
| P1-5  | `runtime/runtime-auth-credentials.ts`                                                      | 201      | Non-null assertion `builtinProviders().find(...)!.auth.apiKey!` có thể throw                                                                                                                                                                  | L201                                                                                                  |
| P1-6  | `runtime/runtime-session.ts`                                                               | 20-23    | `DEFAULT_REASONING_EFFORTS` hardcoded `'ofm-kilo'`/`'nvidia'` → `'high'` — không linh hoạt                                                                                                                                                    | L20-23                                                                                                |
| P1-7  | `runtime/runtime-stats.ts`                                                                 | 70-158   | Quá nhiều lớp delegating: `getStats` → `collectStatsData` → `gatherStatsParts` → `buildStatsSnapshot` → `makeStatsObject` → `baseStatsObject`                                                                                                 | L70-158                                                                                               |
| P1-8  | `interactive-mode/ui-commands.ts`                                                          | 1-431    | ~431 dòng, gần giới hạn `max-lines` (500)                                                                                                                                                                                                     | 431 dòng                                                                                              |
| P1-9  | `interactive-mode/ui-streaming.ts`                                                         | 1-430    | ~430 dòng, gần giới hạn (500)                                                                                                                                                                                                                 | 430 dòng                                                                                              |
| P1-10 | `interactive-mode/cli-auth.ts`                                                             | 198      | `eslint-disable-next-line @typescript-eslint/no-base-to-string`                                                                                                                                                                               | L198                                                                                                  |
| P1-11 | `interactive-mode/commands.ts`                                                             | 113      | Comment tiếng Việt ("Ước lượng tần suất sử dụng cao → thấp") — lệch ngôn ngữ                                                                                                                                                                  | L113                                                                                                  |
| P1-12 | `interactive-mode/presentation.ts`                                                         | 1        | Import từ `@earendil-works/pi-tui/dist/utils.js` (dist internals, không phải public API)                                                                                                                                                      | L1                                                                                                    |
| P1-13 | `extension-ui-context.ts`                                                                  | 1-389    | **Không phải zero consumer**: có 1 consumer — workspace example plugin `packages/plugin-auto-save` (`config/custom-plugins.json` → `"ui": true`, plugin dùng `extUi.notify()`). Vấn đề thật: chưa có production plugin, chỉ example auto-save | `ui-runtime.ts:324`, `custom-deferred.ts:129,163,188`, `packages/plugin-auto-save/src/index.ts:30-44` |
| P1-14 | `utils/constants.ts`                                                                       | 12-13    | TODO: ~50 literal chưa tập trung                                                                                                                                                                                                              | L12-13                                                                                                |
| P1-15 | `utils/metrics.ts`                                                                         | 244-250  | Đăng ký 4 metric `process_memory_bytes` cùng tên, khác labels — rủi ro cardinality explosion                                                                                                                                                  | L244-250                                                                                              |
| P1-16 | `session-selector-render.ts` / `session-selector-search.ts` / `session-selector-header.ts` | —        | `formatAge` trùng y hệt 2 chỗ (`session-selector-header.ts:23`, `session-selector-render.ts:19`) — bản render dead; ngoài ra toàn `session-selector-render.ts` dead (P0-B42) và `formatSessionDate` unused (P0-B43)                           | grep xác nhận 0 consumer                                                                              |

---

## P2 — Gaps sản phẩm (chưa implement / placeholder)

| #     | File                      | Dòng  | Vấn đề                                                                                                                                              |
| ----- | ------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| P2-1  | `session-share.ts`        | 16-18 | `/share` trả về **placeholder URL** `https://share.dspi.dev/#...` — chưa upload thực                                                                |
| P2-2  | `theme/theme.ts`          | —     | User themes (`~/.config/dspi/themes/*.json`) documented nhưng **chưa implement**                                                                    |
| P2-3  | `extension-ui-context.ts` | 1-389 | `"ui": true` có 1 consumer example (`plugin-auto-save`), chưa có production plugin; cần quyết định sản phẩm + ví dụ thật                            |
| P2-4  | `trust-selector.ts`       | 1-155 | Ghi trực tiếp vào `workspaceRegistry` — **chưa có validation layer**                                                                                |
| P2-5  | `runtime.ts`              | 1133  | LSP **blocked** — profile không ship `dsh-lsp-stdio` row; getter ném lỗi rõ                                                                         |
| P2-6  | `src/runtime/`            | —     | `QueueManager` (steer/followUp + compaction flush) **blocked upstream** (DSH chưa expose mid-turn injection)                                        |
| P2-7  | `settings-items-*.ts`     | —     | Nhiều persisted keys chỉ là `info` rows ("Stored only — …"), ~12 keys có live reader (số liệu tham chiếu ARCH/TODO cũ, chưa tự đếm lại từng reader) |
| P2-8  | `config-panels.ts`        | 19-21 | `/config` là namespace directory browser, **không phải editor**                                                                                     |
| P2-9  | `session-panels.ts`       | 59-98 | `/tree` display-only (jump-to-entry cần DSH session-branch API)                                                                                     |
| P2-10 | `startup-checks.ts`       | 54-88 | Release check advisory-only; mạng lỗi ⇒ nuốt lỗi, không crash (design chấp nhận được, nhưng cần test phủ)                                           |

---

## P3 — Test coverage gaps (đã `ls` xác nhận không tồn tại)

| #     | File                                                                                                                                                                                                                                               |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P3-1  | `test/dsh-boot.test.ts` — không tồn tại (entry point pack)                                                                                                                                                                                         |
| P3-2  | `runtime.ts` God Object — chỉ có `runtime.test.ts` tích hợp qua child process                                                                                                                                                                      |
| P3-3  | `test/runtime-mcp.test.ts` — không tồn tại                                                                                                                                                                                                         |
| P3-4  | `test/runtime-run.test.ts` — không tồn tại                                                                                                                                                                                                         |
| P3-5  | `runtime-sessions.ts`, `runtime-session.ts`, `runtime-session-ref.ts` — không có test                                                                                                                                                              |
| P3-6  | `runtime-auth.ts` — chỉ test gián tiếp (`auth-flow`, `cli-auth`, `credential-probe`)                                                                                                                                                               |
| P3-7  | `test/ui-shell.test.ts` — không tồn tại                                                                                                                                                                                                            |
| P3-8  | `ui.ts` — không có test                                                                                                                                                                                                                            |
| P3-9  | `ui-boot.ts`, `ui-callbacks.ts`, `ui-event-rows.ts`, `ui-factories.ts`, `ui-gndsp.ts`, `ui-initial-state.ts`, `ui-keybindings.ts`, `ui-lifecycle.ts`, `ui-lifecycle-bash.ts`, `ui-markdown.ts`, `ui-panels.ts`, `ui-submission.ts` — không có test |
| P3-10 | `ofm-provider/` + generated files — chỉ phủ phầnialmente qua `ofm-*` test; nhiều module transitively-live chưa test trực tiếp (`catalog-static`, `chains-strategy`, `transport-friendly`)                                                          |

---

## P4 — Docs cần đồng bộ

| #    | File      | Vấn đề                                                                                                                                          |
| ---- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| P4-1 | `ARCH.md` | Ghi `runtime.ts` 2195 dòng — thực tế **1685** (verified `wc -l`)                                                                                |
| P4-2 | `ARCH.md` | Ghi 33 deferred entries — thực tế **38** (`deferred.ts` L18-66, verified bằng đếm tay)                                                          |
| P4-3 | `ARCH.md` | Ghi `runtime-approval.ts`/`runtime-vibe.ts` — thực tế tên là `approvals.ts`/`vibe-mode.ts`                                                      |
| P4-4 | `ARCH.md` | Số file `custom-providers/` không khớp thực tế (còn `kilo-row-to-model.ts`, `merge-rosters.ts`, `ofm-opencode-sdk-models.ts`, `ofm-provider/*`) |

---

## Khuyến nghị thứ tự thực hiện

1. **Bước 0 (an toàn):** chạy `npm run check && npm test` để chốt trạng thái xanh hiện tại làm baseline.
2. **Tuần 1 — dọn dead code P0-B:** xóa từng nhóm nhỏ, chạy test sau mỗi nhóm; không đụng P0-A.
3. **Tuần 2 — refactor God Object:** `runtime.ts` và `tree-selector.ts`; đồng thời (P1-16) xóa hẳn `session-selector-render.ts` + `formatSessionDate`.
4. **Tuần 3 — gaps sản phẩm:** `/share` (P2-1), trust validation (P2-4), quyết định user themes (P2-2) và extension-UI production story (P1-13/P2-3).
5. **Tuần 4 — test gaps:** ưu tiên `dsh-boot.ts`, `runtime-mcp.ts`, `runtime-run.ts`, `ui-shell.ts`; `npm run test:cov` sau mỗi module.
6. **Tuần 5 — docs (P4) + coverage thresholds** (hiện statements 38 / branches 34 / functions 35 / lines 39 — quá thấp; tăng dần).

---

## Giới hạn phương pháp (tự khai báo)

- Dead-code verdict dựa trên grep import sites trong `src/` + `test/` + `packages/`; KHÔNG tính dynamic `import()` tương lai, plugin ngoài repo, hay quyết định mount của host `pi`.
- P2-7 (~12/~40 keys), P1-15 và các con số "ước lượng" chưa tự đo lại bằng script; các số lớn (số dòng, số entries, coverage thresholds, tồn tại/mất test files) đã được verify trực tiếp.
