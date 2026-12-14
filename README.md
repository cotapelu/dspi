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

Node.js 24.9.0 or higher.

Every release publishes two artifacts on [GitHub Releases](https://github.com/cotapelu/dspi/releases):

| File                 | Install with                              | Needs npm? |
| -------------------- | ----------------------------------------- | ---------- |
| `dist.tar.gz`        | `install.sh` (or extract and run by hand) | No         |
| `dspi-<version>.tgz` | `npm install -g`                          | Yes        |

### Option 1 — `install.sh` (no npm required)

```sh
# Install latest release
curl -fsSL https://raw.githubusercontent.com/cotapelu/dspi/main/install.sh | bash

# Or install a specific version
curl -fsSL https://raw.githubusercontent.com/cotapelu/dspi/main/install.sh | bash -s v0.2.50
```

This downloads the pre-built `dist.tar.gz` from GitHub Releases and installs to `~/.local/bin/dspi`.

### Option 2 — `npm install`

Download `dspi-<version>.tgz` from [the latest release](https://github.com/cotapelu/dspi/releases/latest), then:

```sh
# Install the tarball globally
npm install -g ./dspi-0.2.50.tgz

# Or install it from a direct release link
npm install -g https://github.com/cotapelu/dspi/releases/download/v0.2.50/dspi-0.2.50.tgz
```

> The package is **not** published to the npm registry, so the direct tarball link is the
> only npm source. Running `npm install -g dspi` will fail.

### Option 3 — manual, straight from the tarball

```sh
mkdir -p ~/dspi && tar -xzf dist.tar.gz -C ~/dspi
node ~/dspi/cli.mjs --help
```

`dist.tar.gz` contains the bundled output only — no `node_modules`, no build step.

> **Note**: With option 1 or 3, add `~/.local/bin` (or wherever you unpacked) to your PATH if
> not already:
>
> ```sh
> export PATH="$PATH:$HOME/.local/bin"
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

The authoritative list is `AUDIT.md` (v3). Highlights:

- **UX:** theme creator UI; the "auto (follow terminal)" theme row is a stub;
  user-theme directory (`themes/*.json`) is documented but not implemented;
  `/scoped-models` choices are session-only (not persisted, not wired to cycling);
  `/tree` selects rows for display only (no jump/fork); `/share` returns a
  placeholder URL; the config editor panel lists namespaces only.
- **Correctness (being fixed, see AUDIT.md P0):** paid-Kilo route drops its
  Authorization header; session-selector keybindings for tree/scoped panels are
  dead (`getKeybindings()` vs `getAppKeybindings()`); `formatAge()` shows `0h`;
  footer git spawn has no error handler; duplicate credential probe per prompt;
  prompt text dropped after a failed boot.
- **Dead code:** ~25% of `src/` is import-verified dead — chiefly the unmounted
  OFM pi-extension port (guards, token-saver, chains), `ui_before_refactor.ts`,
  and `config-selector.ts`.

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
