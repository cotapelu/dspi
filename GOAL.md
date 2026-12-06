## Onboarding Files

`AGENTS.md` (patterns + runtime API) · `ARCH.md` (architecture) ·
`CAUTRUC.md` (file map) · `TODO.md` (backlog) · `AUDIT.md` (verified findings) ·
`README.md` / `README.ja.md` / `README.zh-CN.md` (user docs) · `GOAL.md` (this file).

---

## Session 2026-12-05: Full-Read Codebase Audit (lead)

**Objective:** Đọc lại **toàn bộ codebase** (mọi dòng trong `src/`, `test/`, `packages/`, `scripts/`, `config/`), xác thực lại mọi claim trong `GOAL.md`/`AUDIT.md`, đồng bộ tài liệu với hiện trạng code, và tạo tag `v0.2.42` tại HEAD.

### Completed

- **Full read:** 100% file trong `src/` (~168 file `.ts`), `test/` (52 file `.test.ts`), `packages/` (2 plugin), `scripts/` (2), `config/` (2). Mọi file đã được xem nội dung, không suy đoán.
- **Tag `v0.2.42`:** Tạo annotated tag tại commit `f9dfa37` (HEAD, commit mới nhất, message "docs: fix READMEs …") và đã push lên `https://github.com/cotapelu/lazydsh.git`.
- **AUDIT.md v3:** 43 verified findings (1 CRITICAL · 9 HIGH · 18 MEDIUM · 15 LOW), mọi claim kèm `file:line` + bằng chứng grep/read.
- **Bugs đã xác thực từ code thực tế:**
  - `formatAge()` sai đơn vị → session >1h hiển thị `0h` (`session-selector.ts`).
  - Keybinding `app.*` chết trong `TreeSelector` + `ScopedModelsSelector` (dùng `getKeybindings()` của pi-tui thay vì `getAppKeybindings()`).
  - Route Kilo trả phí bị xóa Authorization (wrapper URL-scoped) → login hỏng.
  - `/tree` hiện "[compaction: NaN tokens]"; `leafId` khác không gian id.
  - Session search quảng cáo `re:` nhưng chỉ substring; space bị nuốt.
  - `wrapFetchForLanes` comment mâu thuẫn implementation (`prior` vs current `globalThis.fetch`).
  - Double credential-probe mỗi lần gửi prompt (`ui-commands.ts` + `ui-streaming.ts`); prompt bị nuốt sau boot fail.
  - `cycleModel` guard chỉ `busy`, comment nói refuse mid-turn nhưng thực tế không.
  - Thiếu theme token `syntaxString` → string trong code không tô màu.
  - `spawn("git")` không có `error` handler → crash tiềm ẩn; hai chủ `SIGINT`/`SIGTERM` race.
- **Dead code map (grep-verified):** ~9.600 dòng (~25%) — cụm `ofm-provider` không mount (~5.760 dòng), `ui_before_refactor.ts` (~2.802), `config-selector.ts` (996), `diff.ts` (157), dead exports rải rác. Hệ quả then chốt: guard free-lane (payload fingerprint, SSE/fold, DSML scrub, idle watchdog, token-saver) viết chuẩn nhưng **không chạy** trên route live.
- **Docs refresh:** README (en/ja/zh-CN), ARCH, CAUTRUC, TODO, GOAL, MULTI-RUNTIME, CHANGELOG — số liệu đã đối chiếu thực tế.

### Verification (đã chạy tay)

- `find src -name '*.ts' | wc -l` → 168 (root 4 · runtime/ 60 · interactive-mode/ 101 · utils/ 3)
- `ls test/*.test.ts | wc -l` → 52 (2 helper `.mjs` + `fixtures/`)
- Mọi importer claim trong AUDIT.md §3 đã được grep xác minh.
- `git tag v0.2.42` → `f9dfa37`, đã push lên origin.
- `npm run check` (format + lint + types) và `npm test` (201 tests) phải warning-free trước khi coi session hoàn tất.

### Layering (theo AGENTS.md)

```
interactive-mode/  → contracts, utils/, runtime/     (không ngược)
runtime/           → contracts, utils/ only          (không import interactive-mode/)
utils/             → không import local
```

### Updated Documentation

- `AUDIT.md` — v3 (43 findings + dead-code map + P0/P1/P2 backlog).
- `README*` (3 ngôn ngữ) — tính năng/commands/keybindings/known gaps theo hiện trạng.
- `ARCH.md`, `CAUTRUC.md` — số liệu lớp/file chính xác; trạng thái live/dead từng file.
- `TODO.md` — backlog 21 mục P0-P2 từ audit.
- `CHANGELOG.md` — dọn bản trùng lặp, thêm mục Unreleased trung tính.
- `GOAL.md` (this file) — bản ground-truth sau full-read session này.

> **Sau session audit:** user đã xóa `AUDIT.md`/`TODO.md` (file cũ) và giao
> phát triển code. Toàn bộ backlog P0-P2 cùng các bug còn lại được xử lý trong
> session kế tiếp — xem mục dưới.

---

## Session 2026-12-05 (continued): Audit Backlog Execution

**Objective:** user: "mấy file đó cũ tao xóa — giờ mày phát triển code app đi".
Thực thi toàn bộ 10 bug đã xác thực trong session audit (AUDIT.md đã xóa, dùng
lại danh sách trong GOAL.md), red-green theo AUTO-CONTINUE.md v1.1.

### Fixed (10 bugs, 8 commits trên `main`, chưa push)

1. **P0 — paid Kilo mất Authorization**: `wrapFetchForLanes` (runtime.ts) strip
   header cho MỌI url `api.kilo.ai/api/gateway`, nhưng route paid `kilo` và lane
   free `ofm-kilo` dùng chung base URL → paid route mất credential mọi request.
   Free lane tự strip ở 2 chỗ khác (request-headers hook provider-scoped +
   `streamKilo` compose `fetchWithoutHeader`) nên strip global đã bỏ. Đồng thời
   passthrough giờ defer đúng `globalThis.fetch` hiện tại như comment đã mô tả.
   Verify: `test/ofm-auth.test.ts` + `test/kilo-auth.test.ts` (real profile) pass.
2. **`formatAge()` sai đơn vị** (session-selector.ts): `hours = mins/3_600_000` →
   session >1h hiện `0h`. Fix `mins/60` + test.
3. **Keybinding `app.*` chết**: TreeSelector (4 chỗ), ScopedModelsSelector,
   ExtensionSelector dùng `getKeybindings()` của pi-tui (chỉ biết TUI bindings) →
   fold/unfold/reorder/enable-all/... là phím chết; help line của tree không hiện
   key. Chuyển sang `getAppKeybindings()`.
4. **`/tree` `[compaction: 0k tokens]`**: `treeEntries()` không map
   `shadowedTokenCount`; fix projection + ui-panels + test.
5. **`leafId` khác không gian id**: openTreeSelector truyền session seq vào
   `currentLeafId` (entry id là `evt-<index>`) → anchor không bao giờ match. Truyền `null`.
6. **Session search quảng cáo `re:` nhưng chỉ substring**: search module đã có
   sẵn `parseSearchQuery`/`matchSession` (regex + phrase + fuzzy tiered) nhưng
   selector không dùng — tự viết lại `matches()`. Wire vào shared module; sort
   tier ascending (best-first); xóa `matches`/`fuzzyMatchFallback` chết.
7. **Double credential-probe mỗi prompt**: block probe nằm ở cả ui-commands.ts
   và ui-streaming.ts (router trả unhandled → submit probe lại). Chỉ giữ probe ở
   submit path.
8. **Prompt bị nuốt sau boot fail**: resubmit chạy synchronous ngay sau
   `void runBusy()` — lúc đó `busy`=true và `startupFailed` chưa đánh lại → prompt
   LUÔN bị drop kể cả retry đầu. Resubmit giờ chờ retry settle: thành công → gửi
   draft; thất bại tiếp → error row + giữ draft.
9. **`cycleModel` guard chỉ `busy`**: comment nói refuse mid-turn nhưng turn đang
   stream owns `running` (không `busy`) → switch lọt. Guard `busy || running`.
10. **Thiếu theme token `syntaxString`** → string trong code block không tô màu.
    Thêm token + màu dark `#98c379` / light `#2e8b57`.

Cộng thêm 2 phát hiện lân cận trong session:

- `spawn('git')` không có `error` handler (footer-data-provider) → ENOENT thành
  uncaught crash. Thêm handler + test (mock child_process).
- Hai chủ SIGINT/SIGTERM: dsh-boot install raw handlers mọi launch, TUI cũng có
  handlers riêng → trên một Ctrl+C cả hai chạy, watchdog 5s của boot có thể
  `process.exit()` giữa lúc TUI đang restore terminal. Boot giờ chỉ install
  handlers khi `!interactive` (ask/login/logout); interactive exit qua
  `ctx.appExit → shutdown.shutdown` (graceful, một chủ).

### Gates

- Tests: **211/211 pass** (55 files; +10 test mới: session-selector age +
  session-search re:/phrase, history-tree compaction tokens, footer git-spawn).
- `npm run check`: warning-free. `npm run build`: dist OK, smoke `--version`/`--list`.
- Đã de-flake `test/goal-hook.test.ts` ("proposal arriving mid-turn"): timer 400ms
  flip local `running` flag → trên máy tải nặng proposal tới sau timer → premise
  đọc 'after-unwind' ngẫu nhiên. Flip giờ theo submit settling (đúng lifetime nó
  mô phỏng). Đây là flake có sẵn, không phải regression của session này.

### Verification

- Mọi bug được grep/read xác minh trên HEAD `0e5c37e` trước khi sửa (file:line).
- Boot tests real profile (ofm-auth, kilo-auth) pass sau fix P0.
- 8 commits conventional, mỗi commit pre-commit hook chạy đủ fmt+lint+check+build+test.

### Chưa làm (chờ user)

- Push 10 commits lên origin; tag release (SemVer: fixes + 1 feat → PATCH/minor bump).
- Dead code (~25%: ofm-provider không mount ~5.760 dòng, ui_before_refactor.ts
  ~2.802, config-selector.ts 996) — xóa là thay đổi lớn, cần quyết định user.
- Theme creator UI (AGENTS.md: còn lại picker 2 palette).

---

## Session 2026-12-05 (continued): Discovery Cycle — Dependency Security (§7.1.2)

**Objective:** queue rỗng sau backlog execution; gates green → proactive analysis.
Bộ kiểm chuẩn của stack (§7.1.1): `npm audit`, `npm outdated`, secret scan,
coverage attempt.

### Fixed

- **`chore(deps): remove 3 unused dependencies carrying 31 of 34 audit CVEs`**
  (`0947573`): npm audit = 34 vulns (5 critical/14 high/15 moderate). Gần như toàn
  bộ cây CVE đến từ 3 direct dependencies **không import ở bất kỳ đâu**
  (grep-zero trong src/, test/, packages/, scripts/, config/):
  - `@code-yeongyu/senpi` (critical) + senpi-codemode → cross-spawn/minimatch;
  - `@earendil-works/pi-coding-agent` (critical);
  - `@oh-my-pi/pi-coding-agent` — đầu của cây 31-vuln puppeteer-core /
    chromium-bidi / zod / socket.io / gitlab-ai-provider.
    Chúng tồn tại như attribution cho code ported (README acknowledgment giữ
    nguyên). Bỏ → audit chỉ còn cây `@opencode/sdk` (lane OpenCode thật sự dùng).
    `tar` được patch qua `npm audit fix`; `@opencode/sdk` lên 2.4.5 (latest 2.4.x,
    không đổi API). Gates: check clean, 217/217 tests, build + dist smoke.

### Accepted risk (đã đánh giá, chờ user nếu muốn xử lý tiếp)

- 27 advisory còn lại **toàn bộ** transitive-only dưới `@opencode/sdk` 2.4.5
  (`@npmcli/arborist`, pacote, npm-packlist, glob/minimatch, cross-spawn,
  engine.io-client/ws, socket.io-client, zod, gitlab-ai-provider, sigstore/tuf-js).
  Không path nào chạy trong TUI: opencode lane đi qua `@opencode/sdk` client +
  `spawn('opencode')` của chính lazydsh (src/runtime/custom-providers/ofm-provider/
  opencode-sdk.ts), không đụng các cây npm-internals. Fix triệt để cần major
  bump `@opencode/sdk` (breaking, phải migrate ofm-opencode-sdk.ts) — quyết định
  caveat này thuộc user (§14.3).
- Advisory churn đã quan sát: `npm audit fix` bump cross-spawn 7.0.0→7.1.0 và
  3 CVE mới công bố phủ range 7.0.0–7.1.0 → bộ đếm "critical" hiển thị tăng dù
  code không tệ hơn. Khi so số audit PHẢI đọc kèm advisories, không chỉ counts.

### Gaps phát hiện (không tự sửa — §2.3/§5.7.2)

- **Coverage không đo được**: `@vitest/coverage-v8` chưa cài → framework §10.2
  (coverage ≥80%) không kiểm chứng được. Cài devDependency là quyết định user.
- `pnpm-lock.yaml` stale: CI dùng `npm ci` (package-lock.json), nhưng repo vẫn
  track pnpm-lock từ hệ cũ — hai lockfile lệch nhau sau mỗi `npm install`.
- Secret scan: **đã chạy** (`npx secret-scanner scan`) — 4 findings, TẤT CẢ false
  positive hoặc không ship: 3 file trong `vendor/` (git-ignored, untracked,
  `git log -- vendor` = 0 commit — reference material của bên thứ ba, match là
  tên biến `apiKey`/`x-api-key` và chuỗi dạng `AKIA…` trong bundle minified),
  1 file `.credentials.yaml` trong temp dir test cũ (`lazydsh-ofm-*`, ignored).
  Không secret nào nằm trong tracked files hay lịch sử git. Đã xoá 3 temp dir
  test residue + baseline artifact của scanner.
