# dspi

[![CI](https://github.com/cotapelu/dspi/actions/workflows/ci.yml/badge.svg)](https://github.com/cotapelu/dspi/actions/workflows/ci.yml)

English

TUI Interactive Mode Coding Agent for DeepSeek Harness, built with DSH, pi-coding-agent interactive mode, pi-tui, pi-ai for everyday vibe code.

## Installation

Node.js 24.9.0 or higher, plus npm.

Every release publishes two artifacts on [GitHub Releases](https://github.com/cotapelu/dspi/releases):

| File                 | What it is                                             | How to install   |
| -------------------- | ------------------------------------------------------ | ---------------- |
| `dspi-<version>.tgz` | the npm package (metadata, `dist/`, README, LICENSE)   | `npm install -g` |
| `dspi-latest.tgz`    | stable link to the latest versioned tarball            | `npm install -g` |

> **npm is required.** `dist/` imports its runtime dependencies — `@earendil-works/pi-tui`,
> the DSH plugin packages, and native modules such as `sherpa-onnx` and `web-tree-sitter`.
> Those resolve through `node_modules`, and the native binaries cannot be bundled into a
> single file, so a bare `dist/` directory is not runnable on its own.

### Option 1 — `npm install` directly

```sh
npm install -g https://github.com/cotapelu/dspi/releases/latest/download/dspi-latest.tgz
```

> The package is **not** published to the npm registry, so a release tarball is the only
> npm source. Running `npm install -g dspi` will fail.

### Option 2 — build from source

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
