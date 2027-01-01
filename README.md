# dspi

[![CI](https://github.com/cotapelu/dspi/actions/workflows/ci.yml/badge.svg)](https://github.com/cotapelu/dspi/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

TUI Interactive Mode Coding Agent for DeepSeek Harness, built with DSH, pi-coding-agent interactive mode, pi-tui, pi-ai for everyday vibe code.

## Overview

dspi is a standalone TUI for DeepSeek Harness (DSH): it boots the DSH profile inside its own process and wraps the Agent in a Runtime. It is not a DSH plugin — no host coupling; runs on plain Node ≥ 24.9.0.

DeepSeek plus every pi-ai provider (OpenAI, Anthropic, Google, OpenCode, …) work out of the box, plus free keyless lanes (`ofm-kilo`, `ofm-opencode`). Credentials stay in DSH's store.

## Features

- Interactive mode: layout (header / transcript / pending / status / widgets / editor / footer), model & session selectors, theme, keybindings, bash mode (`!cmd`), login (OAuth / API key), settings.
- Provider/model catalog: fuzzy search, scope / sort toggles, default selection, connection test.
- Performance: ~122 ms cold start, ~2 ms idle / ~5 ms streaming frames, < 100 MB memory.
- Standalone: boots DSH in-process; no full DSH installation required.

## Requirements

- Node.js ≥ 24.9.0

## Installation

Not published to the npm registry; install from the release tarball:

```sh
npm install -g https://github.com/cotapelu/dspi/releases/latest/download/dspi-latest.tgz
```

Or build from source:

```sh
git clone https://github.com/cotapelu/dspi.git
cd dspi
npm ci
npm run build
npm link        # or: node dist/cli.mjs
```

If `dspi` is not found after install, add npm's global `bin` directory to PATH.

## Usage

- `dspi` (also aliased `dsp`) — interactive TUI
- Commands: `ask [prompt]`, `resume [session-id]`, `login [provider]`, `logout [provider]`, `upgrade`
- Flags: `--provider`, `--model`, `--effort`, `--permission`, `--cwd`, `--home`, `--resume`, `--patch`, `--list`, `-v/--version`, `-h/--help`

## Development

```sh
npm run check   # format + lint + types
npm test       # unit tests (vitest)
npm run build
```

Quality gates: `make quality` runs lint → typecheck → test → coverage → security scan (coverage thresholds in `vite.config.ts`; security ratchet in `scripts/audit-baseline.txt`).

## License

MIT

## Acknowledgments

Built on pi-mono, oh-my-pi, deepseek-harness (dsh), lazydsh, senpi, dsh-our-free-model, oh-my-claudecode, minimax code.
