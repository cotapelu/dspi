# dspi

[![CI](https://github.com/cotapelu/dspi/actions/workflows/ci.yml/badge.svg)](https://github.com/cotapelu/dspi/actions/workflows/ci.yml)

English | [简体中文](README.zh-CN.md) | [日本語](README.ja.md)

TUI Interactive Mode Coding Agent for DeepSeek Harness, built with DSH, pi-coding-agent interactive mode, pi-tui, pi-ai for everyday vibe code.

## Overview

dspi is a TUI powered by [DeepSeek Harness](https://deepseek.com/en/harness/) as its backend. It contains only the essential features for handling DeepSeek Harness in a TUI, making it lightweight compared to other DSH TUI clients.

It is **not** a DSH plugin: dspi boots the DSH profile inside its own process, so it runs on plain Node without a full DSH installation and never couples to a host's version.

## Features

### Lightweight & Fast

- **Cold start ~122 ms** — the shell paints before the ~101-row DSH profile finishes loading; only the 14 services the TUI needs are eager (33 plugin rows are deferred)
- **~2 ms idle / ~5 ms streaming frames** — per-component render caching, incremental syntax highlighting, frozen Markdown blocks
- **< 100 MB memory** — event-sourced sessions, visual truncation for large outputs

### Standalone & provider-independent

DeepSeek plus every pi-ai provider (OpenAI, Anthropic, Google, OpenCode, …) out of the box, plus free keyless lanes (`ofm-kilo`, `ofm-opencode`). Credentials stay in DSH's store, never in the TUI.

### Interactive mode

| Feature          | Status                                                                                              |
| ---------------- | --------------------------------------------------------------------------------------------------- |
| Layout           | ✅ Header / Transcript / Pending / Status / Widgets / Editor / Footer                               |
| Footer           | ✅ Tokens, cache hit %, context %, model + thinking, git branch, provider count, extension statuses |
| Messages         | ✅ Markdown, live reasoning stream, thinking toggle, OSC 133 zones, stop reasons                    |
| Status           | ✅ Working / Retry (countdown) / Compaction / Idle — retry and compaction follow DSH session events |
| Model selector   | ✅ Fuzzy search across every provider, scoped/all, current marker, save default, test connection    |
| Session selector | ✅ Fuzzy search, scope/sort/name/path toggles, multi-delete (Space), archive/rename                 |
| Theme            | ✅ Token theming, live reload, `default`/`light` palettes, selection persists                       |
| Keybindings      | ✅ 40 actions configurable, hot reload, platform-aware defaults                                     |
| Tool rows        | ✅ Arguments, diffs, and output in one expandable row (shared with the approval panel)              |
| Alt-screen       | ✅ Transcript search (`Ctrl+Shift+F`), select-to-copy, URL click-through, mouse scroll              |
| Login            | ✅ OAuth (device code) and API key flows (TUI and CLI share one auth path)                          |
| Settings         | ✅ `/settings` with persisted confirm-on-exit, mermaid mode, image settings                         |
| Bash mode        | ✅ `!cmd` / `!!cmd` — local shell via DSH's executor, expandable output card, works mid-turn        |

## Installation

Node.js 24.9.0 or higher, plus npm.

Every release publishes two artifacts on [GitHub Releases](https://github.com/cotapelu/dspi/releases):

| File                 | What it is                                             | How to install   |
| -------------------- | ------------------------------------------------------ | ---------------- |
| `dspi-<version>.tgz` | the npm package (metadata, `dist/`, README, LICENSE)   | `npm install -g` |
| `dist.tar.gz`        | the bundled `dist/` folder alone, for inspection/debug | not a package    |

> **npm is required.** `dist/` imports its runtime dependencies — `@earendil-works/pi-tui`,
> the DSH plugin packages, and native modules such as `sherpa-onnx` and `web-tree-sitter`.
> Those resolve through `node_modules`, and the native binaries cannot be bundled into a
> single file, so a bare `dist/` directory is not runnable on its own.

### Option 1 — one-liner installer (recommended)

```sh
# Install the latest release
curl -fsSL https://raw.githubusercontent.com/cotapelu/dspi/main/install.sh | bash

# Or install a specific version
curl -fsSL https://raw.githubusercontent.com/cotapelu/dspi/main/install.sh | bash -s v0.2.50
```

The script resolves the release tag, downloads the matching `.tgz`, and runs
`npm install -g` for you.

### Option 2 — `npm install` directly

```sh
# Install from a direct release link (no download step needed)
npm install -g https://github.com/cotapelu/dspi/releases/download/v0.2.50/dspi-0.2.50.tgz

# Or download first, then install
curl -fsSLO https://github.com/cotapelu/dspi/releases/download/v0.2.50/dspi-0.2.50.tgz
npm install -g ./dspi-0.2.50.tgz
```

> The package is **not** published to the npm registry, so a release tarball is the only
> npm source. Running `npm install -g dspi` will fail.

### Option 3 — build from source

```sh
git clone https://github.com/cotapelu/dspi.git
cd dspi
npm ci
npm run build
npm link        # or: node dist/cli.mjs
```

> **Note**: If `dspi` is not found after installing, npm's global `bin` directory is not on
> your PATH:
>
> ```sh
> export PATH="$PATH:$(npm prefix -g)/bin"
> ```

## Usage

```sh
dspi                     # interactive TUI
dspi ask [prompt]        # one noninteractive request (stdin allowed)
dspi resume [session-id] # continue a saved conversation
dspi login [provider]    # OAuth or API key
dspi logout [provider]   # remove saved credentials
dspi upgrade             # self-update
```

Flags: `--provider`, `--model`, `--effort`, `--permission`, `--cwd`, `--home`,
`--resume`, `--patch`, `--list`, `-v/--version`, `-h/--help`.

## Keybindings

Configurable in `~/.config/dspi/keybindings.json` (hot-reloaded). Some actions
are unbound by default — map them yourself:

| Action             | Default                         | Description                                                           |
| ------------------ | ------------------------------- | --------------------------------------------------------------------- |
| Interrupt / cancel | `Esc`                           | Cancel the running turn, close panels                                 |
| Clear / exit       | `Ctrl+C`                        | Clear draft → interrupt turn → force-exit; idle exits                 |
| Exit               | `Ctrl+D`                        | Exit when the editor is empty (asks first if confirm-on-exit is on)   |
| Suspend            | `Ctrl+Z`                        | Suspend to the background; `fg` restores                              |
| Model selector     | `Ctrl+L`                        | Open the model picker                                                 |
| Cycle model        | `Ctrl+P` / `Shift+Ctrl+P`       | Next / previous logged-in provider                                    |
| Save model default | `Ctrl+Enter` (in picker)        | Persist as the startup default                                        |
| Test connection    | `Ctrl+T` (in model picker)      | Probe provider/model before selecting                                 |
| Queue follow-up    | `Alt+Enter`                     | Queue the current draft                                               |
| Restore queued     | `Alt+Up`                        | Pull a queued message back into the editor                            |
| Expand tools       | `Ctrl+O`                        | Toggle tool-row expansion                                             |
| Thinking toggle    | `Ctrl+T`                        | Show/hide reasoning blocks (conflicts with test-connection in picker) |
| Cycle thinking     | `Shift+Tab`                     | Cycle reasoning effort                                                |
| Thinking selector  | _(unbound)_                     | Visual effort picker (also `/effort`)                                 |
| Save thinking      | `Ctrl+S` (in effort picker)     | Persist the effort for the route                                      |
| External editor    | `Ctrl+G`                        | Open `$EDITOR` with the current text                                  |
| Copy message       | `Ctrl+X`                        | Copy the last assistant message                                       |
| Paste image        | `Ctrl+V`                        | Paste from the clipboard                                              |
| New session        | _(unbound)_                     | Start a new session (also `/new`)                                     |
| Resume session     | _(unbound)_                     | Session picker (also `/resume`)                                       |
| Session tree       | _(unbound)_                     | Session tree (also `/tree`)                                           |
| Archive session    | `Ctrl+Backspace` (empty editor) | Archive picker                                                        |
| Delete multiple    | `Shift+Ctrl+D` (in picker)      | Archive all Space-selected sessions                                   |

Session picker: `↑/↓` move · `Enter` resume · `Esc` back · `Space` multi-select ·
`Ctrl+D` archive · `Ctrl+R` rename · `Tab` scope · `Ctrl+Shift+S` sort ·
`Ctrl+N` named-only · `Ctrl+P` paths.

## Commands

| Command                                        | Description                                    |
| ---------------------------------------------- | ---------------------------------------------- |
| `/clear`                                       | Wipe the transcript and start a new session    |
| `/new`                                         | Start a new session, keep the transcript       |
| `/resume`                                      | Pick a session to continue                     |
| `/cd`                                          | Choose the working directory                   |
| `/permission [preset]`                         | View/select permission presets                 |
| `/model`                                       | Select provider and model                      |
| `/login [provider]` / `/logout [provider]`     | Credentials                                    |
| `/file <path> \| clear`                        | Attach a file/image or clear attachments       |
| `/effort [level]`                              | Reasoning effort picker (Ctrl+S saves default) |
| `/name` / `/rename [title]`                    | Rename the session                             |
| `/fork` / `/clone`                             | Fork from a completed turn / newest turn       |
| `/archive` `/restore` `/pin` `/unpin`          | Session management pickers                     |
| `/ps` `/stop`                                  | Background jobs                                |
| `/session` `/status`                           | Session id / model, usage, limits              |
| `/compact`                                     | Summarize history (DSH native)                 |
| `/plan [off\|message]`                         | Plan mode (DSH native)                         |
| `/goal …`                                      | Session goals (DSH native)                     |
| `/feedback <text>`                             | Send quality feedback (DSH native)             |
| `/export [path.zip]`                           | Export sessions to ZIP (DSH native)            |
| `/dsh <cmd>`                                   | Run a native DSH command                       |
| `/settings` `/scoped-models` `/config` `/tree` | Panels                                         |
| `/trust` `/import` `/reload` `/changelog`      | Panels                                         |
| `/bug` `/share` `/copy` `/hotkeys` `/debug`    | Utilities                                      |
| `/quit`                                        | Exit dspi                                      |

Unknown `/commands` fall through to DSH's native registry (profile plugins can add more).

## Themes

Semantic tokens, live reload, and the selection persists in
`~/.config/dspi/theme.json`. Built-in palettes: **default** and **light**.

- `/settings` → Appearance → Theme — picker with live preview
- `/theme`-equivalent picker also offers an **auto (follow terminal)** row that
  persists a `<light>/<dark>` pair — currently a stub (see Known gaps)

## Tool rows

Each tool call renders one expandable row: the tool's arguments, produced diffs,
and its output preview — the same engine (`detail.ts`) drives the approval panel,
so what you approve is what you see. Click a row or press `Ctrl+O` to expand.

## Status row

| State      | Indicator                                                                      |
| ---------- | ------------------------------------------------------------------------------ |
| Working    | Spinner + message (`Stopping` while cancelling, `Thinking` during reasoning)   |
| Retry      | `Retrying (attempt/max) in Ns…` with a live countdown — from DSH's `llm/retry` |
| Compaction | `Compacting context…` / `Auto-compacting…` — from DSH's `compaction/*`         |
| Idle       | `Ready · N queued`                                                             |

## Extension widgets

Widgets register above or below the editor and may publish a one-line footer
status:

```typescript
widgetRegistry.register({
  id: 'my-widget',
  position: 'above',
  priority: 10,
  component,
  status: () => 'ready', // optional footer status
  handleShortcut: (data) => false, // optional key hook
});
```

## Configuration files

| File                              | Purpose                                                |
| --------------------------------- | ------------------------------------------------------ |
| `~/.config/dspi/keybindings.json` | Custom keybindings (hot-reloaded)                      |
| `~/.config/dspi/theme.json`       | Selected theme (`{"theme":"light"}` or `"light/dark"`) |
| `~/.config/dspi/settings.json`    | UI prefs (`confirmExit`, mermaid, images)              |
| `$DSH_HOME/dspi-model.json`       | Last provider/model/effort                             |
| `$DSH_HOME/cache/dspi/tui.log`    | Captured console output                                |

## Providers

DeepSeek is the default route. `dspi --list` prints the exact catalog — 50+ providers including every pi-ai provider plus custom routes (OpenRouter, Azure, Bedrock, Cerebras, Cloudflare, Fireworks, Groq, HuggingFace, Mistral, Moonshot, NVIDIA, OpenAI, Qwen, Together, Vercel, xAI, Xiaomi, Z.ai, and more).

Key built-in routes:

| Route             | ID                              | Auth                     |
| ----------------- | ------------------------------- | ------------------------ |
| DeepSeek          | `deepseek-official`, `deepseek` | API key                  |
| Kilo Gateway      | `kilo`                          | API key                  |
| OFM Kilo Free     | `ofm-kilo`                      | None (keyless free pool) |
| OFM OpenCode Free | `ofm-opencode`                  | None (keyless free pool) |
| OpenAI / Codex    | `openai`, `openai-codex`        | API key / OAuth          |
| Anthropic         | `anthropic`                     | API key, OAuth           |
| Google (+Vertex)  | `google`, `google-vertex`       | API key                  |
| OpenCode          | `opencode-go`, `opencode`       | API key                  |
| …and 40+ more     | run `dspi --list`               | varies                   |

The two free lanes (`ofm-kilo`, `ofm-opencode`) serve third-party free tiers: their prompts may be logged by upstream providers and the OpenCode lane meters per session/IP — see the one-time notice shown when they first appear.

## Architecture

~169 TypeScript files in `src/` across three layers plus two root contracts:

```
src/
├── cli.ts, plugin.ts                    # wiring: CLI → boot → app plugin (4 root files)
├── runtime/contract.ts, runtime-events.ts   # contracts (types only / event union)
├── runtime/ (~60)                        # DSH bridge + two-phase boot + custom providers
│   └── custom-providers/ofm-provider/   # free-lane transport port (partly unmounted)
├── interactive-mode/ (~101)              # the TUI
│   ├── ui.ts (~1089 lines) + 8 extracted ui-*.ts modules
│   ├── components/ (37) · theme/ · utils/ (5)
└── utils/ (3)                           # shared pure helpers
```

`interactive-mode/` may import the contracts, `utils/`, and `runtime/`; `runtime/`
never imports the TUI (enforced by ESLint `no-restricted-imports`). Full map:
`CAUTRUC.md`. Architecture: `ARCH.md`. Known issues: `AUDIT.md`.

## Development

```bash
npm run check    # format + lint + types (must be warning-free)
npm test         # 228 tests, 60 files
npm run build    # vite-plus bundle → dist/
node dist/cli.mjs --version
```

Docs: `AGENTS.md` (patterns) · `ARCH.md` (architecture) · `CAUTRUC.md` (file map) ·
`TODO.md` (backlog) · `AUDIT.md` (verified findings).

## Bash mode

Prefix a line with `!` to run it locally through DSH's shell (the profile's
sandbox policy applies); `!!` keeps the output out of the conversation:

```
!cargo build          # runs; its output rides the next prompt
!!curl -s api/health  # runs; nothing is sent to the model
```

Each run renders an expandable card (ANSI-stripped output, exit-code pill, spill
path when the output is truncated) and works while a turn is running.

## Known gaps

The authoritative list is `AUDIT.md` (v4, rewritten 2026-12-14 — every entry
re-verified against the tree that day). Highlights:

- **UX (verified open):** theme creator UI; user-theme directory
  (`themes/*.json`) is documented but not implemented; `/scoped-models` choices
  are session-only until Ctrl+S persists them (not wired to cycling); `/tree`
  prints the selected entry id — no jump, no fork; `/share` returns a
  placeholder URL; `/config` lists setting namespaces only (selecting one
  prints the patch-file path instead of editing values).
- **Correctness (verified fixed since v3 — evidence in `AUDIT.md`):** the v3 P0
  list no longer reproduces. Paid Kilo resolves its credential per request
  (`kilo-config.ts`; the free pool strips the header by design), the
  session-selector keybindings run through `getAppKeybindings()` with a
  regression test, `formatAge()` has unit tests, the footer git spawn has an
  `error` handler, the credential probe runs exactly once per prompt, and a
  prompt typed during a failed boot is retried and resubmitted. The "auto
  (follow terminal)" theme stub is also closed — `'system'` now queries the
  terminal's OSC 11 background and applies the matching palette.
- **Dead code:** the import-verified dead set of the 2026-12 wave was
  dispositioned on 2026-12-14 (~2,300 lines deleted, `TODO.md` Phase 7); what
  remains import-verified dead is the unmounted OFM pi-extension port
  (guards, token-saver, chains) under `runtime/custom-providers/`.

## License

[MIT](LICENSE)

## Acknowledgments

This project builds upon and incorporates code from the following open-source projects (all licensed under MIT):

- [pi-mono](https://github.com) by Mario Zechner
- [oh-my-pi](https://github.com) by Can Bölük & Stencil Labs, Inc.
- [deepseek-harness (dsh)](https://github.com) by DeepSeek
- [dspi](https://github.com) by Yusuke Nakada
- [senpi](https://github.com) by Yeongyu Kim
- [dsh-our-free-model](https://github.com) by Ebony-Vinyl
- [oh-my-claudecode](https://github.com) by Yeachan Heo
