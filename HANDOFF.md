# HANDOFF — Q-1 Cleanup Progress & Next Steps

**Last commit:** `ca561e5` (ui-panels), HEAD is clean, working tree only has `startup-checks.ts` (agent khác)

## ✅ DONE — Q-1 max-lines cleanup (6/6 files done)

| File               | Before → After | Status                                             |
| ------------------ | -------------- | -------------------------------------------------- |
| `runtime.ts`       | 52 → 0         | ✅ Sạch, entry đã xoá, enforce vĩnh viễn cả 3 rule |
| `tree-selector.ts` | 24 → 0         | ✅ max-lines enforced; 13 complexity deferred      |
| `opencode-o2a.ts`  | 22 → 0         | ✅ max-lines enforced; 4 complexity deferred       |
| `ui-panels.ts`     | 17 → 0         | ✅ entry đã xoá                                    |
| `tools.ts`         | 13 → 0         | ✅ max-lines enforced; 7 complexity deferred       |
| `ui-streaming.ts`  | 11 → 0         | ✅ entry đã xoá                                    |

**Gate status HEAD:** All green — `npm run check` PASS, `vp lint` 0/0, `npm test` 537/537, build OK, security gate PASS.

---

## 📋 REMAINING — Q-1 queue (taken from `vite.config.ts` entries)

| File                 | Violations (heuristic) | Priority | Notes                                      |
| -------------------- | ---------------------- | -------- | ------------------------------------------ |
| `ui-lifecycle.ts`    | 11                     | HIGH     | lifecycle hooks, shutdown flow             |
| `ui-streaming.ts`    | 11                     | HIGH     | **DONE — đã xong**                         |
| `opencode-o2a.ts`    | 10                     | HIGH     | **DONE**                                   |
| `ui-panels.ts`       | 17                     | HIGH     | **DONE**                                   |
| `opencode-sdk.ts`    | 4                      | MED      | ofm-provider SDK                           |
| `opencode-bridge.ts` | 3                      | MED      | ofm-provider bridge                        |
| `chains.ts`          | 7                      | MED      | ofm-provider chains                        |
| `catalog.ts`         | 5                      | MED      | ofm-provider catalog                       |
| `transport.ts`       | 6                      | MED      | ofm-provider transport                     |
| `bun-fetch.ts`       | 6                      | MED      | ofm-provider transport                     |
| `catalog.ts`         | 5                      | MED      | ofm-provider catalog                       |
| `fingerprint.ts`     | 3                      | LOW      | ofm-provider                               |
| `opencode.ts`        | 3                      | LOW      | ofm-provider main entry                    |
| `kilo.ts`            | 3                      | LOW      | kilo provider                              |
| `opencode.ts`        | 3                      | LOW      | opencode provider                          |
| `kilo-models.ts`     | 3                      | LOW      | data file                                  |
| `opencode-o2a.ts`    | DONE                   | -        | **DONE**                                   |
| `tools.ts`           | 13                     | **DONE** | max-lines done, 7 complexity deferred      |
| `ui-panels.ts`       | 17                     | **DONE** | max-lines done, 13 complexity deferred     |
| `runtime.ts`         | **DONE**               | 52→0     | 52→0, 45+ methods extracted                |
| `tree-selector.ts`   | 24→0                   | **DONE** | max-lines enforced, 13 complexity deferred |
| `opencode-o2a.ts`    | **DONE**               | 22→0     | max-lines enforced, 4 complexity deferred  |

**Total remaining violations (original heuristic):** ~166 across 100+ files
**Done:** 6 files hoàn toàn (52+24+22+17+13+11 = 139 violations cleared)

---

## 📋 PRIORITY ORDER for next session

### HIGH (max-lines enforcement needed)

1. `ui-lifecycle.ts` — 11 violations, lifecycle hooks, shutdown flow
2. `ui-connect.ts` — 6 violations, connection logic
3. `ui-commands.ts` — 2 violations (small)
4. `ui-streaming.ts` — **DONE**
5. `tools.ts` — **DONE**

### MEDIUM (complexity/depth or remaining violations)

- `opencode-o2a.ts` — 4 complexity remaining (deferred)
- `tree-selector.ts` — 13 complexity deferred
- `ui-panels.ts` — 13 complexity deferred
- `runtime.ts` — 8 complexity deferred
- `opencode-o2a.ts` — 4 complexity deferred
- ofm-provider files (chains, catalog, transport, bun-fetch, catalog, fingerprint, opencode-sdk, opencode-bridge, kilo, opencode, saver-store, token-saver/*)

### LOW

- `ui-commands.ts` (2), `session-select.ts` (2), `question.ts` (2), `history.ts` (2), `footer.ts` (2), `welcome.ts` (2), `custom-editor.ts` (2), `config-selector.ts` (2), `cli.ts` (2), `utils/limits.ts` (3), `utils/health.ts` (3), `runtime/deferred.ts` (2), `runtime/catalog.ts` (2), `runtime/hook-host.ts` (2), `runtime/vibe-mode.ts` (1), `runtime/upgrade.ts` (1), `runtime/custom-deferred.ts` (2), `runtime/catalog.ts` (2), `runtime/pending-runtime.ts` (1), `runtime/native-commands.ts` (1), `plugin.ts` (2)

---

## 🎯 NEXT SESSION PRIORITY

1. **`ui-lifecycle.ts`** — 11 violations,.lifecycle hooks, shutdown flow
2. **`ui-connect.ts`** — 6 violations, connection logic
3. **Tiếp tục ofm-provider chain:** `opencode-sdk.ts` → `opencode-bridge.ts` → `chains.ts` → `catalog.ts` → `transport.ts` → `bun-fetch.ts`
4. **Coverage ratchet** (floor 38/34/35/39 → 40/35/36/40)
5. **S-1b framework upgrade wave** (undici/fflate/mcp-client majors)
6. **F-1..F-5** (AUDIT.md open findings)

---

## 🔧 GATE CHECKLIST (mỗi commit phải xanh)

```bash
npm run check          # fmt + lint + typecheck
npm test               # 537/537
npm run build          # artifact dspi 0.2.50 chạy được
node scripts/security-scan.mjs  # 43 advisories baseline PASS
```

---

## 📁 FILES TRẠNG THÁI HIỆN TẠI

```
git status --short:
 M src/interactive-mode/startup-checks.ts   ← agent khác, KHÔNG ĐỤNG
```

Tất cả file khác: **clean** (đã commit hết).

---

## 📝 NHỮNG BÀI HỌC QUAN TRỌNG (đã ghi trong FULL-ORDER-AUDIT.md)

1. **Ratchet thực tế:** Bật rule → đo violations thật → entry ghi progress → xoá entry khi về 0
2. **Gate thực thi:** Mỗi commit phải pass `npm run check` + `npm test` + `npm run build` + security gate
3. **Refactor có quy trình:** TDD test trước → extract nhỏ → verify test pass → flip entry off
4. **Bug catch khi extract:** "touched" flag sai, "emptied" logic sai, cursor không reset — bắt được nhờ test + type-check
5. **Config splice hỏng:** Dùng exact-text match + verify config parse OK trước khi commit
6. **Complexity vs max-lines:** Max-lines enforce trước, complexity/depth defer với lý do ghi trong entry
7. **Agent khác cùng repo:** Luôn `git status` trước add, `git add` selective, verify `git show --stat` trước push

---

## 🚀 NEXT SESSION KHỞI ĐỘNG

```bash
cd /home/quangtynu/Qcoder/lazydsh
git status                      # confirm clean except startup-checks.ts
node -e "
const fs=require('fs');
let cfg=fs.readFileSync('vite.config.ts','utf8');
const off=\"        files: ['src/interactive-mode/ui-lifecycle.ts'],\n        rules: {\n          'eslint/max-lines-per-function': 'off',\";
const on=\"        files: ['src/interactive-mode/ui-lifecycle.ts'],\n        rules: {\n          'eslint/max-lines-per-function': ['error', { max: 50 }],\";
if(cfg.includes(off)){fs.writeFileSync('vite.config.ts',cfg.replace(off,on));console.log('flipped on')}else console.log('pattern missing')
" && npx vp lint src/interactive-mode/ui-lifecycle.ts -f unix 2>&1 | grep -E "max-lines" | sed 's/\[Error\/[^]]*\]//'
```

Sau đo violations → TDD test → extract nhỏ → gate xanh → commit.
EOF
