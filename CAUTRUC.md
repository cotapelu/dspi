# CAUTRUC.md — dspi File Map (3 layers + contracts)

**Trạng thái: CẬP NHẬT (2026-12-31, kiểm chứng lại toàn bộ)** — đã viết lại lại sau khi đọc toàn bộ cây `src/` (288 file `.ts`, không có `.tsx`) và `vite.config.ts`. Thay thế hoàn toàn các phiên bản cũ.

---

## Quy tắc phân tầng

```
interactive-mode/  →  runtime/contract.ts, runtime-events.ts, utils/*, runtime/*
runtime/           →  runtime/contract.ts, runtime-events.ts, utils/*   (không bao giờ imports interactive-mode/)
utils/*            →  không imports local gì
root (cli, plugin, contracts) → có thể reference cả 2 tầng
```

Quy tắc này được áp dụng bởi eslint `no-restricted-imports` trong `vite.config.ts` → `lint.overrides` cho `runtime/**` và `utils/**`; chỉ `interactive-mode/**` được phép nhập cả 2 tầng.

---

## Root (7 files)

| File                  | Vai trò                                                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cli.ts`              | parse args, viết temp patch file, `ensureProfile` + `runProfile`, các lệnh `ask/resume/login/logout/upgrade`, `--version`, `--list`                           |
| `plugin.ts`           | app plugin: tạo `Runtime` (hoặc pending proxy), chạy TUI hoặc command runners, hook `afterFirstPaint`, phân phối deferred plan                                |
| `runtime/contract.ts` | contract: `Route`, `RuntimeOptions`, `Callbacks`, `RunResult`, `CredentialSource`, `ApprovalRequest`, `QuestionResult`, `ModelRuntime`, `AutocompleteItem`, … |
| `runtime-events.ts`   | contract: `RuntimeEvent` union, `eventText`, `reasoningText`, `contentText`, `isAuthFailure`                                                                  |
| `vite.config.ts`      | quy tắc lint/overrides, ngưỡng coverage, điểm vào đóng gói (`pack.entry`)                                                                                     |
| `cli-help.ts`         | văn bản trợ giúp CLI                                                                                                                                          |

(`types.ts` đã bị xóa — contract nằm trong `runtime/contract.ts`.)

---

## runtime/ (~109 files) — DSH bridge + boot + custom providers

### Base (20+ files)

| File                                                                                                | Vai trò                                                                                                          |
| --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `runtime.ts`                                                                                        | lớp `Runtime`: sessions, models, auth, tools, stats, events (~1685 lines, God Object — đang được tách theo miền) |
| `contract.ts`                                                                                       | kiểu hợp đồng chung + xuất lại giá trị DSH (`SessionId`, `dshCachePath`, …)                                      |
| `contract-ui.ts`                                                                                    | kiểu bề mặt hẹp cho TUI (`TuiHost`, `CatalogModel`, `SelectionInfo`, …)                                          |
| `dsh-boot.ts`                                                                                       | hợp thành profile, boot 2 giai đoạn, tắt/shutdown process                                                        |
| `deferred.ts`                                                                                       | `RUNTIME_SERVICE_NAMES` (16 dịch vụ sẵn sàng), chọn hàng bị hoãn (38 ids), kích hoạt                             |
| `plugin-patch.ts`                                                                                   | thêm các dịch vụ bên ngoài dsh-base (connection, upload, workspace, schedule, present, file references, …)       |
| `telemetry-patch.ts`                                                                                | tắt OTel                                                                                                         |
| `catalog.ts`                                                                                        | bảng provider + model, kiểm tra route, provider patch                                                            |
| `provider.ts`                                                                                       | chuẩn hóa id provider                                                                                            |
| `native-commands.ts`                                                                                | đăng ký lệnh DSH gốc (`/export`, `/effort`)                                                                      |
| `preferences.ts`                                                                                    | `$DSH_HOME/dspi-model.json`                                                                                      |
| `pending-runtime.ts`                                                                                | proxy ném lỗi trước khi các plugin hoãn gắn xong                                                                 |
| `upgrade.ts`                                                                                        | tự nâng cấp (npm/pnpm/yarn/bun/vp)                                                                               |
| `provider-catalog.ts`                                                                               | xuất lại chung: `builtinProviders`, `getBuiltinModels`, `getBuiltinProviders`                                    |
| `activities.ts`                                                                                     | `ActivitySet` — một AbortController cho mỗi đơn vị công việc hủy được                                            |
| `approvals.ts`                                                                                      | `ApprovalGrants` + `resolveApprovalOutcome` — phân quyền "luôn cho phép" phiên                                   |
| `runtime-hooks.ts`                                                                                  | facade hook                                                                                                      |
| `hook-host.ts`, `hook-manifest.ts`                                                                  | `HookHost`: một facade trên bề mặt mở rộng của DSH                                                               |
| `custom-deferred.ts`                                                                                | kích hoạt plugin do người dùng viết (Phase 3 boot)                                                               |
| `loop-mode.ts`, `loop-mode-core.ts`, `loop-mode-driver.ts`, `loop-mode-manifest.ts`, `vibe-mode.ts` | chế độ vòng lặp và vibe                                                                                          |
| `runtime-utils.ts`, `runtime-validation.ts`                                                         | tiện ích và validation chia sẻ                                                                                   |

### Domain modules (`runtime-*.ts`, một module cho mỗi dịch vụ DSH)

`runtime-action-cards.ts`, `runtime-auth.ts`, `runtime-auth-credentials.ts`, `runtime-auth-probe.ts`, `runtime-compaction.ts`, `runtime-commands.ts`, `runtime-fs.ts`, `runtime-fs-validation.ts`, `runtime-goals.ts`, `runtime-hooks.ts`, `runtime-mcp.ts`, `runtime-plugin-manager.ts`, `runtime-run.ts`, `runtime-run-types.ts`, `runtime-session-ref.ts`, `runtime-sessions.ts`, `runtime-session.ts`, `runtime-shell.ts`, `runtime-stats.ts`, `runtime-telemetry.ts`, `runtime-token-meter.ts`, `runtime-utils.ts`, `runtime-validation.ts`, `runtime-exports.ts`, `runtime-fetch-lanes.ts` (một module cho mỗi dịch vụ DSH) + `runtime-services.ts` (14 wrapper class đã gom: approval, userQuestions, deepSeekAccount, officeKit, mcpResources, configEditor, pluginRecommendations, sessionLogDeepSeek, schedule, computerUse, pluginMarket, ptc, loop, vibe).

### custom-providers/ (12 files — khai báo route)

`types.ts` (`PiAiProviderProfile`) · `kilo-config.ts` · `kilo-models.generated.ts` (tạo sẵn, ~200 models) · `nvidia-extra.generated.ts` (tạo bởi `gen:nvidia-extra`) · `kilo-row-to-model.ts` **(chết)** · `merge-rosters.ts` **(chết)** · `index.ts` · `ofm-kilo-config.ts` · `ofm-kilo-models.generated.ts` · `ofm-opencode-config.ts` · `ofm-opencode-models.ts` · `ofm-opencode-sdk-models.ts` **(chết — chỉ dùng bởi đường dẫn SDK chưa mount)**.

### custom-providers/ofm-provider/ (~35 + 2 README — cổng transport miễn phí)

| File                                                                                                                                                                        | Dòng   | Trạng thái                                                                                                                                                                                                                                                          |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun-fetch.ts`                                                                                                                                                              | 372    | ✅ sống — cổng TLS qua worker Bun cho lane OpenCode                                                                                                                                                                                                                 |
| `fingerprint.ts`                                                                                                                                                            | 463    | ✅ sống một phần (`gatewayHeaders`, `sessionFor`); `applyFingerprint` **chết**                                                                                                                                                                                      |
| `opencode-o2a.ts`                                                                                                                                                           | 1139   | ✅ sống qua `bun-fetch.ts` — **`@ts-nocheck`**                                                                                                                                                                                                                      |
| `index.ts` · `catalog.ts` · `chains.ts` · `chain-store.ts` · `lane.ts` · `transport.ts` · `kilo.ts` · `opencode.ts` · `disclaimer.ts` · `saver-store.ts` · `saver-stats.ts` | 2.245  | ❌ chết — điểm vào pi-extension không bao giờ được mount. Cả cây dead (thêm `catalog-static`, `chains-strategy`, `transport-friendly`, `chain-commands-*`, `chain-registry`, `saver-commands`) ≈ 3.588 dòng (chưa gồm `token-saver/` ~2.312 và `opencode-sdk*` 683) |
| `opencode-sdk.ts` · `opencode-bridge.ts`                                                                                                                                    | 683    | ❌ chết — đường dẫn dịch vụ cục bộ cũ                                                                                                                                                                                                                               |
| `token-saver/**` (19)                                                                                                                                                       | ~2.300 | ❌ chết — cổng compact RTK                                                                                                                                                                                                                                          |
| `README.md` · `README.vi.md`                                                                                                                                                | —      | tài liệu port (có tiếng Việt)                                                                                                                                                                                                                                       |

---

## interactive-mode/ (~115 top-level + 43 components + 1 theme + 5 utils)

### Điều phối (ui.ts + các module đã tách)

| File                                                                                                             | Vai trò                                                                                                                                                              |
| ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ui.ts`                                                                                                          | điều phối: layout, lệnh, overlay, streaming, queue, keybindings (~61 lines, đã tách từ 2.802 lines)                                                                  |
| `ui-types.ts`                                                                                                    | định nghĩa kiểu `UIState` + `UIContext`                                                                                                                              |
| `ui-context.ts`                                                                                                  | `createAliasedContext()` — truy cập alias vào `st` (sửa lỗi chụp ảnh spread)                                                                                         |
| `ui-helpers.ts`                                                                                                  | tiện ích thuần khiết: `safeRead`, `safeSessionId`, `safeLeafId`, `answerNeedsNotice`, `canRunDuringTurn`, `shouldQueueDuringTurn`, `shortenHome`, `displayDirectory` |
| `ui-callbacks.ts`                                                                                                | callback DSH: `createCallbacks` (onAuth, onApproval, onUserQuestion)                                                                                                 |
| `ui-keybindings.ts`                                                                                              | trình nghe input + khớp phím (`setupKeybindings`)                                                                                                                    |
| `ui-connect.ts`                                                                                                  | `connect`, `switchModel`, `replayHistory` (virtualize > 500 dòng)                                                                                                    |
| `ui-panels.ts`                                                                                                   | xếp chồng overlay, hàm mở panel, picker, dialog (20+ hàm)                                                                                                            |
| `ui-lifecycle.ts`                                                                                                | bash, boot, exit, stop, cancelTurn, trình chỉnh sửa bên ngoài, chu kỳ thinking (15 hàm)                                                                              |
| `ui-streaming.ts`                                                                                                | `handleSubmit` + `executeTurn` (vòng lặp streaming)                                                                                                                  |
| `ui-submission.ts`                                                                                               | cổng submit: khởi động thất bại, guard bận, hàng chờ giữa lượt, kiểm tra chứng thực, in editor                                                                       |
| `ui-markdown.ts`, `ui-event-rows.ts`, `ui-gndsp.ts`                                                              | markdown, dòng sự kiện, điều khiển `/gndsp`                                                                                                                          |
| `ui-runtime.ts`, `ui-runtime-services.ts`, `ui-factories.ts`, `ui-initial-state.ts`, `ui-boot.ts`, `ui-shell.ts` | các module tách ra từ `ui.ts`                                                                                                                                        |

### Các module top-level khác

| File                                                                                                                                   | Vai trò                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auth-flow.ts`                                                                                                                         | luồng đăng nhập/đăng xuất (`AuthHost`, dùng chung bởi CLI)                                                                                          |
| `presentation.ts`                                                                                                                      | gutter editor, bảng trạng thái, queue view, transcript, thông báo; `StartupBanner`/`SecretInput` **chết**                                           |
| `tui-renderer.ts`                                                                                                                      | `createInteractiveTui` (styling tìm kiếm, mở URL, chọn sao chép, chuột); `createInteractiveTuiReference` **chết**                                   |
| `tools.ts`, `detail.ts`                                                                                                                | dòng công cụ + engine vẽ duy nhất (diff/args/output)                                                                                                |
| `bash-execution.ts`, `bash-mode.ts`                                                                                                    | thẻ bash (`!`/`!!`) + phân tích/context thuần khiết                                                                                                 |
| `history.ts`                                                                                                                           | chơi lại ngày志 session thành dòng + `treeEntries` (dùng cho `/tree`)                                                                               |
| `approval.ts`, `question.ts`, `interrupt.ts`                                                                                           | panel phê duyệt/câu hỏi, máquina trạng thái Ctrl+C                                                                                                  |
| `highlight.ts`, `stream-highlight.ts`                                                                                                  | trình tải ngữ pháp highlight.js + trình bổ sung streaming tăng dần                                                                                  |
| `block-ledger.ts`                                                                                                                      | băng_records markdown hoàn thành để lưu trữ                                                                                                         |
| `model-*.ts` (7)                                                                                                                       | selector, catalog adapter + bộ làm mới, chu kỳ, tìm kiếm, luồng picker                                                                              |
| `session-select.ts`, `session-selector.ts`, `session-selector-search.ts`                                                               | picker trước TUI; selector trực tiếp (trình phân tích tìm kiếm cấp bậc đã nối: `parseSearchQuery`, đã kiểm tra trong `test/session-search.test.ts`) |
| `picker.ts`, `autocomplete.ts`                                                                                                         | picker tìm kiếm, hoàn thành `@file` / `/command`                                                                                                    |
| `footer.ts`, `footer-data-provider.ts`                                                                                                 | footer + dữ liệu trạng thái git/provider/mo-rộng                                                                                                    |
| `keybindings.ts`, `keybinding-hints.ts`                                                                                                | cấu hình (38 hành động `app.*` + di chuyển tên cũ) + văn bản gợi ý                                                                                  |
| `theme.ts`, `theme/theme.ts`, `theme/theme-colors.ts`                                                                                  | facade + thẻ, bộ điều khiển, bảng màu, định dạng thông báo                                                                                          |
| `settings-selector.ts`, `settings-store.ts`                                                                                            | panel cài đặt + prefs đã lưu                                                                                                                        |
| `settings-items-*.ts` (10)                                                                                                             | các dòng cài đặt theo mục (general, appearance, keybindings, model, images, skills, steering, transport, thinking, editor, terminal)                |
| `changelog.ts`, `show-changelog.ts`, `bug-report.ts`, `session-share.ts`                                                               | panels (session-share trả về URL ch placeholder — `AUDIT.md` v4 F-1)                                                                                |
| `clipboard.ts`, `external-editor.ts`, `open-url.ts`, `program-status.ts`, `tui-console.ts`                                             | tích hợp OS (OSC 7501, chụp console)                                                                                                                |
| `cli-auth.ts`, `command-runner.ts`                                                                                                     | auth CLI (terminal `AuthHost`) + runner lệnh ask/login/logout                                                                                       |
| `extensions.ts`                                                                                                                        | đăng ký widget + gửi phím tắt                                                                                                                       |
| `crash-handler.ts`, `terminal-lost.ts`, `program-resume.ts`, `program-status.ts`                                                       | phục hồi crash, mất terminal, OSC 7577                                                                                                              |
| `extension-ui-context.ts`, `extension-ui-types.ts`, `extension-widgets.ts`, `extension-dialog-stack.ts`, `extension-terminal-input.ts` | bề mặt UI mở rộng                                                                                                                                   |

### components/ (43)

```
assistant-message · auth-url · base-panel · block-ledger · branch-summary-message ·
builtin-header · compaction-summary-message · config-selector · config-selector-model ·
countdown-timer · custom-editor (sống qua `PromptEditor`; đường `embedWorkingStatus`
không dùng) · dynamic-border · extension-confirm · extension-custom ·
extension-editor · extension-input · extension-selector (được động nhập bởi
`extension-ui-context.ts`) · first-time-setup · header · index (barrel — sống,
`settings-selector.ts` nhập `DynamicBorder`) · loaded-resources · login-dialog ·
markdown-transform · mermaid · oauth-selector · osc · provider-brand ·
scoped-models-selector · session-selector-search · settings-submenu ·
show-images-selector · skill-invocation-message (chết) · startup-notices ·
status-container · status-indicator · theme-selector · thinking-selector ·
tree-selector · trust-selector · user-message-selector · user-message ·
visual-truncate · welcome

(Ghi chú: `model-selector`, `session-selector`, `todo-hud`, `subagent-hud` không nằm
trong `components/` — chúng ở `interactive-mode/` root: `model-*.ts`, `session-selector*.ts`,
`todo-hud.ts`, `subagent-hud.ts`.)
```

Các file đã xóa (không còn trong cây): `bordered-loader`, `custom-entry`, `custom-message`, `config-selector` (phiên bản cũ 996L), `trim-blanks`, `diff.ts`, `src/constants.ts`, `startup-notices.ts` (phiên bản cũ), `welcome.ts`, `builtin-header.ts`, `loaded-resources.ts` (những lần này từng được đánh dấu sai là "chết" nhưng **vẫn còn trong cây** — cần xóa nếu không dùng).

### theme/ (1)

`theme.ts` — tổng hợp (~498 lines): đăng ký `THEME_TOKENS`, lớp `Theme` + proxy, `ThemeController`, bảng màu (`default`, `light`), định dạng thông báo.

### interactive-mode/utils/ (5)

`ansi.ts` (stripAnsi) · `format.ts` (`formatTokens` re-export) · `models-are-equal.ts` (modelsAreEqual) · `truncate.ts` (truncateTail) · `version.ts` (`packageVersion`).

---

## utils/ (10 files)

| File            | Vai trò                                                                          |
| --------------- | -------------------------------------------------------------------------------- |
| `cache.ts`      | `TTLCache` với TTL, LRU eviction, cache-aside                                    |
| `constants.ts`  | hằng số chung (timeout, giới hạn, mã thoát, quyền file, hình học UI, API GitHub) |
| `format.ts`     | `formatDuration`, `formatTokens`                                                 |
| `health.ts`     | điểm trạng thái HTTP (`/health/live`, `/health/ready`)                           |
| `limits.ts`     | `AccountLimits`, `parseLimits`, đọc sử dụng tài khoản theo provider              |
| `logger.ts`     | logger JSON có định cấu trúc với ID tương quan                                   |
| `metrics.ts`    | số liệu Prometheus (counter, gauge, histogram)                                   |
| `resilience.ts` | retry, circuit breaker, timeout, bulkhead                                        |
| `stats.ts`      | `SessionStats`, `latestRequestStats`                                             |
| `index.ts`      | barrel xuất ra tất cả utils                                                      |

---

## Phân giải so với kế hoạch ban đầu

| Kế hoạch nói                                                | Nghĩa quyết                                                                             |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `plugin.ts` ở root **và** `runtime/`                        | Root (điểm vào wiring)                                                                  |
| `runtime-events.ts` ở root **và** `runtime/`                | Root (contract)                                                                         |
| `history.ts` ở cả 2 tầng                                    | `interactive-mode/` (vẽ dòng)                                                           |
| `stats.ts`/`limits.ts` ở FE BE nhập                         | `utils/`                                                                                |
| theme files nằm phẳng `interactive-mode/`                   | `interactive-mode/theme/` (tránh trùng tên với facade `theme.ts`)                       |
| `dsh-boot`/`deferred`/`plugin-patch`/`telemetry-patch` ở FE | `runtime/` (không có pi-tui; mặt boot)                                                  |
| `command-runner.ts` ở `runtime/`                            | `interactive-mode/` (chạy auth TUI cho lệnh CLI)                                        |
| alias `@/` imports                                          | nhập tương đối (tsconfig NodeNext + test resolve hook hoạt động với chúng)              |
| merge 2 `session-selector-search.ts`                        | **mở** — trình phân tích tìm kiếm cấp bậc đã port vẫn chưa được selector trực tiếp dùng |

---

## Lệnh kiểm thử

```bash
find src -name '*.ts' | wc -l        # 288
find src/runtime -name '*.ts' | wc -l  # 109 (kể cả custom-providers/)
ls src/interactive-mode/components    # 43
ls test/*.test.ts                     # 100 (+ test/scripts/proc-rss.test.ts = 101 test files, 800/800 pass)
```

---

## Lệnh chạy

```bash
npm run check    # format + lint + types — phải sạch
npm test         # vitest — phải xanh
npm run build    # vite-plus đóng gói → dist/
node dist/cli.mjs --version
node dist/cli.mjs --list   # providers/models mà không cần session
DEBUG=dspi:* npm start     # nhật ký plugin
# Chẩn đoán runtime: $DSH_HOME/cache/dspi/tui.log (chụp console)
```
