---
name: streaming-flow-analysis
description: Deep analysis of lazydsh streaming architecture - turn lifecycle, race conditions, slash commands, panel system, edge cases
---

# Skill: Streaming Flow Analysis (PROMPT 9)

**Source:** Applied from Lauren's Prompt Craft (PROMPT 9) to lazydsh streaming architecture

---

## Purpose

Analyze the complex concurrent flow between:

- `ui-streaming.ts` — Turn execution & streaming loop
- `ui-commands.ts` — Slash command handling (35+ commands)
- `ui-panels.ts` — Overlay panel system

Identify race conditions, state transitions, and edge cases.

---

## System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        USER INPUT                                │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                    handleSubmit (ui-streaming.ts)                │
│  1. Check closing/decision/busyDepth/startupFailed              │
│  2. If ctx.running + shouldQueueDuringTurn → enqueue            │
│  3. handleSlashCommand → if handled, return                     │
│  4. Check credentials                                           │
│  5. Add 'You' row to transcript                                 │
│  6. executeTurn(ctx, text, fromQueue, draft)                    │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                    executeTurn (ui-streaming.ts)                 │
│  ctx.running = true                                              │
│  statusContainer.show('working')                                 │
│  runtime.run(prompt, onEvent, attachments)                      │
│  onEvent handles:                                                │
│    - assistant.reasoning → render thinking block                 │
│    - assistant.delta → render text delta                         │
│    - tool_execution_start/update/end → ToolRow updates          │
│    - session.event (retry, compaction, branch, tool)            │
│  Post-run: render final, update lastAssistant, ctx.running=false │
└─────────────────────────────────────────────────────────────────┘
```

---

## State Machine: Turn Lifecycle

```
IDLE ──(user submit)──▶ SUBMITTING ──(credentials ok)──▶ RUNNING
     ▲                                        │
     │                                        ▼
     │                              ┌─────────────────┐
     │                              │  STREAMING      │
     │                              │ reasoning/delta │
     │                              │ tool events     │
     │                              │ session events  │
     │                              └────────┬────────┘
     │                                       │
     │                    finishReason       │
     └───────────────────────(completed)─────┘
                    OR
     ┌───────────────────────(error)─────────┘
     │
     ▼
   IDLE (ctx.running = false)
```

---

## Critical Race Conditions Found

### 1. Mid-turn Submission Queueing (Lines 175-188, ui-streaming.ts)

**Condition:** User submits while `ctx.running === true`

**Current behavior:**

```typescript
if (!fromQueue && ctx.running && shouldQueueDuringTurn(text)) {
  ctx.enqueue(text);
  if (isSlashCommand(text)) ctx.add('Queued', `${text.trim()} — will run after this response`);
  return;
}
```

**Race window:** Between `ctx.running = true` (line 257) and first `requestRender()` (line 260)

**Risk:** If `enqueue` fails or queue not drained, user input lost.

**Mitigation:** Queue is processed in `drainQueue` after turn completes (see `ui-lifecycle.ts`).

---

### 2. Credential Check Race (Lines 200-228, ui-streaming.ts)

**Condition:** Multiple concurrent `handleSubmit` calls

**Race window:** `ctx.checkingAuth` flag (lines 203, 213)

```typescript
if (ctx.checkingAuth) return;  // Early exit
ctx.checkingAuth = true;
// ... async credentialSource call ...
} finally {
  ctx.checkingAuth = false;
}
```

**Risk:** Second prompt during credential check gets silently dropped (line 201).

**Fix needed:** Queue credential checks or show "checking auth" status.

---

### 3. Attachment Consumption Race (Lines 303-310, 416-419, ui-streaming.ts)

**Condition:** Native command returns before attachments consumed

**Current behavior:** Attachments cleared BEFORE `runtime.run` (line 310), restored if run fails (lines 416-419).

**Risk:** If `runtime.run` throws before attachment used, restored. But if native command (like `/cd`) runs and clears `pendingFiles` independently, race.

**Evidence:** Comment lines 305-307 documents this exact bug.

---

### 4. Panel Overlay During Streaming (ui-panels.ts + ui-streaming.ts)

**Condition:** Panel opened while `ctx.running === true`

**Current behavior:** `showPanel` works anytime (lines 69-80, ui-panels.ts):

```typescript
export function showPanel(ctx: UIContext, panel: Panel): void {
  ctx.overlayHandles.push({ panel, resolve: () => {}, reject: () => {} });
  ctx.selecting = ctx.overlayHandles.length > 0;
  ctx.tui.requestRender();
}
```

**Risk:** Panel renders over streaming transcript. Key events may go to panel instead of streaming.

**Mitigation:** `canRunDuringTurn` allows panel opens during turn (ui-helpers.ts line 87), but panel must not steal critical keys (Esc, Ctrl+C handled in panel itself).

---

### 5. Status Container Ownership (ui-streaming.ts lines 258, 326, 343, 438)

**Condition:** Multiple status updates during single turn

**Sequence:**

1. `show('working', 'Working')` — line 258
2. `show('working', 'Thinking')` — line 326 (on first reasoning delta)
3. `show('working', 'Working')` — line 343 (on first text delta)
4. `show('retry', ...)` — line 31 (on llm/retry event)
5. `show('compaction', ...)` — line 39 (on compaction/start)
6. Final render at line 448

**Risk:** Status flickering if events arrive out of order. `statusContainer` should handle rapid transitions gracefully.

---

## Slash Command Flow (ui-commands.ts)

### Command Categories & Queue Behavior

| Category  | Commands                                                                                    | Runs During Turn?         |
| --------- | ------------------------------------------------------------------------------------------- | ------------------------- |
| Read-only | `/status`, `/copy`, `/hotkeys`, `/debug`, `/ps`, `/stop`                                    | ✅ Yes (canRunDuringTurn) |
| Overlay   | `/settings`, `/scoped-models`, `/config`, `/tree`, `/changelog`, `/bug`, `/share`, `/gndsp` | ✅ Yes (opens panel)      |
| Mutating  | `/model`, `/effort`, `/cd`, `/file`, `/permission`, `/plan`, `/dsh <cmd>`                   | ❌ No (queued)            |
| Auth      | `/login`, `/logout`                                                                         | ❌ No (queued)            |

### Queue Processing (ui-lifecycle.ts)

```typescript
// drainQueue called after turn completes
async function drainQueue(ctx: UIContext): Promise<void> {
  while (ctx.commandQueue.length > 0) {
    const item = ctx.commandQueue.shift();
    if (!item) break;
    await item.fn();
  }
}
```

**Risk:** If turn never completes (infinite stream), queue never drains.

---

## Panel System State (ui-panels.ts)

### Overlay Stack

```typescript
ctx.overlayHandles: Array<{ panel, resolve, reject }>
ctx.selecting: boolean  // true when overlay open
ctx.overlayPanels: Panel[]  // actual panel instances
```

### Push/Pop Symmetry (ENFORCED by ESLint `panel-dismiss-in-finally`)

```typescript
try {
  showPanel(panel);
  // user interaction
} finally {
  dismissPanel(); // ALWAYS called
}
```

**Violations found:** None (ESLint catches at edit time).

---

## Edge Cases Documented

### 1. Startup Failed Retry (ui-streaming.ts lines 135-162)

- Failed boot keeps editor live
- Only allowlist commands work: `/quit`, `/model`, `/login`, `/logout`, `/settings`, `/status`, `/session`, `/bug`
- Retries deferred plugin boot, then resubmits prompt

### 2. Aborted Turn Cleanup (ui-streaming.ts lines 396-407)

- On `assistant/attempt` event, current `liveAssistant` removed
- New attempt gets fresh component
- Prevents stale reasoning blocks

### 3. Compaction During Stream (lines 38-41, 41-42)

- `compaction/start` → status 'compaction'
- `compaction/end` → status back to 'working' (if still running)
- `compaction/summary` → adds CompactionSummaryMessageComponent to transcript

### 4. Branch Summary (lines 81-88)

- Adds BranchSummaryMessageComponent to transcript
- Non-blocking, just adds row

### 5. Tool Result Without Start (lines 95-105)

- Handles `tool/result` even if `tool_execution_start` missed
- Uses `toolLog.record` to create/update row

---

## Recommendations (Prose → Executable)

### 1. Add ESLint Rule: `no-unchecked-queue`

```typescript
// Detect ctx.enqueue() without corresponding drainQueue call path
```

### 2. Add Test: Credential Check Concurrent

```typescript
test('concurrent handleSubmit during credential check queues second', async () => {
  // Submit prompt 1, wait for checkingAuth=true
  // Submit prompt 2, should be queued not dropped
  // Complete prompt 1, verify prompt 2 executes
});
```

### 3. Add Benchmark: Queue Latency

```typescript
// Measure time from enqueue to execution
```

### 4. Document State Transitions in TypeScript

```typescript
type TurnState =
  | { status: 'idle' }
  | { status: 'submitting' }
  | { status: 'running'; attemptId: string }
  | { status: 'streaming'; attemptId: string; phase: 'reasoning' | 'text' }
  | { status: 'compacting' }
  | { status: 'retrying'; count: number }
  | { status: 'completed'; finishReason: string }
  | { status: 'error'; error: Error };
```

---

## Verification Commands

```bash
# Run all tests including race condition tests
npm test

# Check for queue-related issues
grep -r "enqueue\|commandQueue" src/interactive-mode/

# Verify panel dismiss symmetry
npm run check  # panel-dismiss-in-finally rule

# Profile streaming performance
npm run bench
```

---

## Files Analyzed

| File              | Lines | Role                                        |
| ----------------- | ----- | ------------------------------------------- |
| `ui-streaming.ts` | 464   | Core turn execution & streaming             |
| `ui-commands.ts`  | 594   | 35+ slash commands + queue                  |
| `ui-panels.ts`    | 740   | Overlay panel system                        |
| `ui-helpers.ts`   | ~200  | `canRunDuringTurn`, `shouldQueueDuringTurn` |
| `ui-lifecycle.ts` | 438   | `drainQueue`, boot, stop, cancel            |
| `ui-types.ts`     | ~350  | `UIState`, `UIContext` definitions          |
