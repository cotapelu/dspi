# PI-TUI FULL UTILIZATION ROADMAP

**Goal:** Achieve 100% pi-tui capability utilization in lazydsh
**Current:** ~90% (core fully exploited; advanced media/settings surfaces remain)
**Revised:** 2026-12-01 — trạng thái từng mục đã đối chiếu code thực tế sau full-read audit
**Baseline:** 201 tests / 52 files · `ui.ts` 953 lines · budgets: first frame ~122 ms, idle ~2 ms, streaming ~5 ms

---

## 📊 STATUS BOARD

| #       | Item                                         | Status    | File / Evidence                                                                                                                  |
| ------- | -------------------------------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------- |
| P0-1    | Mouse support in TuiAltScreen                | ✅ DONE   | `ui.ts:152-155` passes `mouse: true`                                                                                             |
| P0-2    | HStack + Text footer layout (double-dim)     | ❌ OPEN   | `footer.ts:172-315` still manual ANSI concat + double-dim on remainder                                                           |
| P0-3    | CancellableLoader spinners                   | ✅ DONE   | `components/status-indicator.ts` extends `CancellableLoader`                                                                     |
| P0-4    | TruncatedText for tool output expansion      | ❌ OPEN   | `bash-execution.ts` uses custom visual truncation (deliberate context-cap semantics)                                             |
| P0-5    | WheelScrollLines configurable                | ◐ PARTIAL | `tui-renderer.ts` passes `wheelScrollLines: "auto"`; not exposed in `settings.json`                                              |
| P0-6    | Input features (placeholder/onSubmit)        | ◐ PARTIAL | used in login-dialog/question; `SecretInput` (dead) still custom-masked                                                          |
| P0-7    | Full SelectListTheme (cursor/match/hover)    | ❌ OPEN   | `picker.ts:14-20` selectionTheme has 5 of 8 hooks                                                                                |
| P1-1    | Image rendering (kitty/iTerm2/sixel)         | ❌ OPEN   | no image pipeline; mermaid renders as Unicode (`components/mermaid.ts`)                                                          |
| P1-2    | Global transcript search                     | ✅ DONE   | TuiAltScreen built-in search wired in `tui-renderer.ts` (`Ctrl+Shift+F`)                                                         |
| P1-3    | SettingsList component                       | ❌ OPEN   | custom `settings-selector.ts` (~387 lines)                                                                                       |
| P1-4    | LaTeX rendering                              | ❌ OPEN   | only mermaid→Unicode; no math pipeline                                                                                           |
| P1-5    | Markdown theme extras (callouts/tasks)       | ❌ OPEN   | `theme/theme.ts` getMarkdownTheme has tokens only                                                                                |
| P1-6    | Unified syntax highlighting all messages     | ◐ PARTIAL | assistant-message uses incremental highlighter; other message components don't; **missing token `syntaxString`** (`AUDIT.md` M8) |
| P2-1..3 | Migrate selectors to SelectList+Input+Box    | ❌ OPEN   | `session-selector.ts` 544 · `model-selector.ts` 482 · `picker.ts` 155                                                            |
| P2-4..6 | Image component · StdinBuffer · editor theme | ❌ OPEN   | —                                                                                                                                |

---

## 🎨 PI-TUI THEME SYSTEM — app responsibility (still accurate)

pi-tui v1.5.2 does **not** provide a global semantic theme system — it exposes
color primitives (`parseColor`, `mixColors`, `foregroundAnsi`, `backgroundAnsi`)
and component theme factories. lazydsh fills that gap in
`src/interactive-mode/theme/theme.ts`: `THEME_TOKENS` registry (40 tokens with
fg/bg slots), `Theme` class + proxy, `ThemeController`, JSON persistence.

**Gaps to close:** token drift — `highlight.ts` uses `fg.syntaxString` and the
dead `diff.ts` uses `fg.toolDiffContext`, neither exists in `THEME_TOKENS` →
silent `\x1b[39m` fallback (AUDIT.md M8). Fix: add the token (or rename) and
add a test that a highlighted string differs from plain.

---

## 🎯 REMAINING WORK (đã sắp theo impact/effort)

### Tier 1 — correctness-linked (làm trước, một phần là bug fixes)

1. **Fix the footer double-dim** (P0-2) — replace manual padding with leaf-level
   styling or HStack; verify no double SGR on the model/right side at widths
   80–200.
2. **Add `syntaxString` token** (P1-6) and a render test; then extend
   `highlightCode` sharing to user/custom/branch/compaction message components.
3. **Complete input/select themes** (P0-6/P0-7) or delete the dead
   `SecretInput`/`StartupBanner` so the surface matches reality.

### Tier 2 — capability

4. **SettingsList migration** (P1-3) — ~387 → ~150 lines with validation.
5. **Image pipeline** (P1-1/P2-4) — mermaid PNG + kitty/iTerm2/sixel detection;
   Unicode fallback already exists.
6. **LaTeX** (P1-4) — inline/block math with Unicode fallback.
7. **Markdown extras** (P1-5) — callouts `> [!NOTE]`, task lists, code actions.

### Tier 3 — reduction

8. **Selector migrations** (P2-1..3) — but only AFTER the session selector's
   real bugs are fixed (keybindings, `re:` search, space key — `AUDIT.md`
   B2/M3/M4); a migration on broken behavior preserves the bugs.

---

## 📦 DEPENDENCY CHECKLIST

Available (pi-tui v1.5.2): `HStack/VStack`, `CancellableLoader`, `TruncatedText`,
`AltScreenSearch`, `SettingsList`, `WheelScrollLines`, `renderImage`/
`detectCapabilities`, `Image`, `renderLatex`, `StdinBuffer`, full
`SelectListTheme`/`MarkdownTheme`/`EditorTheme`.

Version lock: `"@earendil-works/pi-tui": "1.5.2"` — upgrade only with the
regression suite (theme structures, editor theme API, search options).

## 🧪 Verification

```bash
npm run check          # warning-free gate
npm test               # 201 tests
npm run build && node dist/cli.mjs --version
```

Per-item manual checks: footer at widths 40/80/120/200 · search overlay
(`Ctrl+Shift+F`) · model picker (`Ctrl+L`, test connection `Ctrl+T`) · session
picker (space, sort, scope) · tool row expand (`Ctrl+O`) at long outputs.

## 📝 NOTES

- Performance budgets are hard constraints: first frame < 500 ms (~122 ms), idle
  < 16 ms (~2 ms), streaming < 33 ms (~5 ms), idle memory < 100 MB (~80 MB).
- Prefer fixing the AUDIT.md P0 list before UI-utilization work — several
  roadmap items (footer, selectors) would otherwise be rebuilt on broken
  behavior.
- References: `node_modules/@earendil-works/pi-tui/dist/index.d.ts`,
  `AUDIT.md` v3, `ARCH.md`.
