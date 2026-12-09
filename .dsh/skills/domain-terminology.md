---
name: domain-terminology
description: Core domain vocabulary for lazydsh - DSH, Cordis, Runtime, TUI, boot process, streaming, panels, keybindings, themes, testing, performance, debugging terms
---

# Skill: Domain Terminology for lazydsh (PROMPT 1)

**Source:** Applied from Lauren's Prompt Craft (PROMPT 1) — Learn domain terms to ask better questions

---

## Purpose

New contributors (human or AI) need domain vocabulary to:

- Understand AGENTS.md, code, and discussions
- Write precise prompts to AI
- Identify what to check first when debugging

---

## Core Domain Terms

| Term           | Definition                                                             | Where Used              |
| -------------- | ---------------------------------------------------------------------- | ----------------------- |
| **DSH**        | DeepSeek Harness — headless Cordis-based agent platform                | `AGENTS.md`, `runtime/` |
| **Cordis**     | Plugin framework DSH is built on (like a DI container + event bus)     | `runtime/dsh-boot.ts`   |
| **Profile**    | DSH configuration: list of plugins + config (`@deepseek-ai/dsh-base`)  | `cli.ts`, `dsh-boot.ts` |
| **Plugin Row** | Single plugin entry in profile (~101 in base profile)                  | `deferred.ts`           |
| **Runtime**    | lazydsh's bridge class wrapping DSH Agent → TUI API                    | `runtime/runtime.ts`    |
| **TUI**        | Text User Interface — `@earendil-works/pi-tui` (React-like components) | `interactive-mode/`     |
| **pi-tui**     | Terminal UI library with component system, keybindings, overlays       | `ui.ts`, `components/`  |
| **Session**    | DSH conversation with history, model, route, working dir               | `runtime/contract.ts`   |
| **Route**      | `{ provider, model }` — which LLM to use                               | `runtime/contract.ts`   |
| **Agent**      | DSH's core LLM interaction loop                                        | `runtime.ts`            |
| **Turn**       | One user prompt → model response (streaming) cycle                     | `ui-streaming.ts`       |
| **Transcript** | Visual timeline of messages (You/Assistant/Tools)                      | `presentation.ts`       |
| **Overlay**    | Modal panel on top of transcript (model picker, settings, etc.)        | `ui-panels.ts`          |
| **Queue**      | Deferred commands that run after current turn completes                | `ui-lifecycle.ts`       |
| **ctx**        | UIContext — mutable state shared across all extracted modules          | `ui-types.ts`           |
| **st**         | UIState — the plain data subset of ctx                                 | `ui-types.ts`           |

---

## Architecture Terms (3 Layers)

| Layer           | Path                                       | Responsibility                       | Can Import                      |
| --------------- | ------------------------------------------ | ------------------------------------ | ------------------------------- |
| **Contracts**   | `runtime/contract.ts`, `runtime-events.ts` | Pure TypeScript interfaces           | Nothing local                   |
| **Runtime**     | `src/runtime/`                             | DSH bridge, boot, services           | Contracts, `utils/`             |
| **Interactive** | `src/interactive-mode/`                    | TUI, components, panels              | Contracts, `utils/`, `runtime/` |
| **Utils**       | `src/utils/`                               | Pure helpers (format, limits, stats) | Nothing                         |

---

## Boot Process Terms

| Term                      | Definition                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **Two-phase boot**        | Phase 1: launcher plugin only → first paint (<500ms). Phase 2: activate 33 deferred entries + wait for 14 services |
| **DEFERRED_ENTRY_IDS**    | 33 plugin IDs that load after first paint (`deferred.ts`)                                                          |
| **RUNTIME_SERVICE_NAMES** | 14 services TUI needs eagerly (`agents`, `llm`, `commands`, `workingDirectory`, etc.)                              |
| **pending-runtime**       | Proxy Runtime before deferred plugins attach — throws if used early                                                |
| **safeRead**              | Helper to read Runtime getters that may throw pre-attach (`ui-helpers.ts`)                                         |

---

## Streaming Terms

| Term                                | Definition                                                                                     |
| ----------------------------------- | ---------------------------------------------------------------------------------------------- |
| **assistant.reasoning**             | Thinking block delta (hidden by default)                                                       |
| **assistant.delta**                 | Visible text delta                                                                             |
| **tool_execution_start/update/end** | Tool call lifecycle events                                                                     |
| **session.event**                   | DSH events: `llm/retry`, `compaction/start\|end`, `branch_summary`, `tool/call`, `tool/result` |
| **liveAssistant**                   | AssistantMessageComponent currently streaming                                                  |
| **thinkingOnly**                    | Flag: only reasoning received, no text yet                                                     |
| **attemptId**                       | DSH may retry a turn — new attempt = new streaming component                                   |

---

## Panel/Overlay Terms

| Term                 | Definition                                                           |
| -------------------- | -------------------------------------------------------------------- |
| **overlayHandles**   | Stack of `{ panel, resolve, reject }` — push on open, pop on dismiss |
| **selecting**        | `true` when any overlay open — affects keybinding priority           |
| **showPanel/push**   | Add panel to overlay stack                                           |
| **dismissPanel/pop** | Remove top panel (or all with `true`)                                |
| **Panel**            | Component implementing `Component` interface + focus handling        |
| **Picker**           | Async panel that loads items on demand (model, session, theme)       |

---

## Keybinding Terms

| Term                      | Definition                                                     |
| ------------------------- | -------------------------------------------------------------- |
| **APP_KEYBINDINGS**       | 40 named actions (e.g., `app.tools.expand`, `tui.input.tab`)   |
| **canRunDuringTurn**      | Allowlist: commands that execute mid-stream (reads + overlays) |
| **shouldQueueDuringTurn** | Complement: commands that must queue (mutating)                |
| **enqueue/drainQueue**    | Queue mutating commands for post-turn execution                |
| **KeybindingsManager**    | Hot-reloads `~/.config/lazydsh/keybindings.json`               |

---

## Theme Terms

| Term                    | Definition                                                                                                                                                                       |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ThemeController**     | Manages builtin + user themes, watches file changes                                                                                                                              |
| **theme.fg/bg(token)**  | Get foreground/background color function for token                                                                                                                               |
| **Tokens**              | `accent`, `muted`, `success`, `warning`, `error`, `dim`, `borderMuted`, `selectedBg`, `searchMatchBg`, `customMessageBg`, `userMessageBg`, `mdHeading`, `mdCode`, `mdLink`, etc. |
| **Never hardcode ANSI** | Always use `theme.fg('token', text)`                                                                                                                                             |

---

## Testing Terms

| Term                     | Definition                                         |
| ------------------------ | -------------------------------------------------- |
| **vitest**               | Test runner (231 tests, 60 files)                  |
| **vp test**              | vite-plus test command                             |
| **Boot tests**           | `runtime.test.ts` — real profile, temp home        |
| **Component tests**      | Render to text, assert output                      |
| **Race condition tests** | `regressions.test.ts`, `panel-ctx-binding.test.ts` |

---

## Performance Terms

| Metric                  | Target  | Measured |
| ----------------------- | ------- | -------- |
| **Time to first frame** | < 500ms | ~130ms   |
| **Idle frame**          | < 16ms  | ~2ms     |
| **Streaming frame**     | < 33ms  | ~5ms     |
| **Memory (idle)**       | < 100MB | ~80MB    |

---

## Debugging Terms

| Command                        | Purpose                          |
| ------------------------------ | -------------------------------- |
| `DEBUG=lazydsh:* npm start`    | Plugin logs                      |
| `node dist/cli.mjs --list`     | Providers/models without session |
| `~/.dsh/cache/lazydsh/tui.log` | Captured console output          |
| `npm run check`                | Format + lint + types            |
| `npm run bench`                | 6 performance benchmarks         |

---

## How to Use This Skill

When onboarding (human or AI):

1. **Read this file first** — builds vocabulary
2. **Read AGENTS.md** — now understandable
3. **Run `npm run check && npm test`** — verifies environment
4. **Explore `src/runtime/contract.ts`** — core types
5. **Trace a turn**: `handleSubmit` → `executeTurn` → `runtime.run` → events

---

## Terminology Quiz (Self-Check)

| Question                            | Answer                                                         |
| ----------------------------------- | -------------------------------------------------------------- |
| What does `ctx.running` guard?      | Status container ownership during streaming                    |
| What is `DEFERRED_ENTRY_IDS`?       | 33 plugins loaded after first paint                            |
| What does `canRunDuringTurn` allow? | Read-only commands + overlay opens mid-stream                  |
| What is `st` vs `ctx`?              | `st` = UIState (data), `ctx` = UIContext (data + functions)    |
| Why `safeRead` pre-attach?          | Runtime getters throw until deferred plugins ready             |
| What is `attemptId`?                | DSH retry identifier — new attempt = fresh streaming component |

---

## Related Skills

- `.dsh/skills/streaming-flow-analysis.md` — Deep dive on turn lifecycle
- `.dsh/skills/executable-agent-guides.md` — How constraints are enforced
- `AGENTS.md` — Architecture contracts + ESLint rules reference
