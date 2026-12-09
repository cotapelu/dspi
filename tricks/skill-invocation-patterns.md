# Skill Invocation Patterns in lazydsh

> **Comprehensive Reference** - All patterns for injecting content into LLM conversation with proper UI display.
> Use this as the single source of truth for any content-injection feature.

---

## Table of Contents

1. [Core Problem](#core-problem)
2. [Pattern Taxonomy](#pattern-taxonomy)
3. [Pattern A: Silent Injection](#pattern-a-silent-injection-current--broken)
4. [Pattern B: Pipeline Injection (handleSubmit)](#pattern-b-pipeline-injection-handlesubmit-goal-hook-style)
5. [Pattern C: Event-Driven Skill Block](#pattern-c-event-driven-skill-block-recommended-for-skills)
6. [Pattern D: Config Toggle](#pattern-d-config-toggle)
7. [Pattern E: Native Command / Bash](#pattern-e-native-command--bash)
8. [Decision Matrix](#decision-matrix--when-to-use-which)
9. [Implementation Guides](#implementation-guides)
10. [Component Reference](#component-reference)
11. [Debugging Checklist](#debugging-checklist)

---

## Core Problem

When injecting content into LLM conversation, three things must happen:

```
1. CONTENT → LLM          (injected into agent conversation)
2. CONTENT → TRANSCRIPT   (displayed so user sees what was sent)
3. RESPONSE → STREAM      (LLM response streams back)
```

**The challenge:** Different use cases need different display behaviors.

---

## Pattern Taxonomy

| Pattern | Name                     | Use For               | Display                    | LLM Receives |
| ------- | ------------------------ | --------------------- | -------------------------- | ------------ |
| **A**   | Silent Injection         | (Legacy - avoid)      | Nothing                    | ✅ Yes       |
| **B**   | Pipeline Injection       | Goals, manual prompts | "You: content"             | ✅ Yes       |
| **C**   | Event-Driven Skill Block | Reusable Skills       | Collapsible `[skill] name` | ✅ Yes       |
| **D**   | Config Toggle            | Boolean on/off        | Status text only           | ❌ No        |
| **E**   | Native Command           | Actions, CLI          | Status/result text         | ❌ No        |

---

## Pattern A: Silent Injection (Current - Broken)

### Mechanism

```typescript
// runtime.ts - AVOID THIS
agent.followup(
  createUserMessage({
    content: [{ type: 'text', text: skillDef.content }],
    source: { kind: 'user' },
  }),
);
```

### Display Behavior

| Aspect                | Result                       |
| --------------------- | ---------------------------- |
| Transcript shows      | `You: /skill:rust-architect` |
| Skill content visible | ❌ **NO**                    |
| LLM receives          | ✅ Full skill content        |
| LLM response          | ✅ Correct                   |

### Why It Fails

- `agent.followup()` injects into agent history **silently**
- No event emitted → UI never knows content was injected
- `renderSessionEvent()` only handles `form: 'notice'` messages

### When to Use

**NEVER** - This is the broken legacy pattern. Documented only for understanding legacy code.

---

## Pattern B: Pipeline Injection (`handleSubmit`)

### Mechanism

```typescript
// Goal hook style - ui.ts:940
await handleSubmit(ctx, content, { silent: false }); // or { silent: true }
```

### Display Behavior

| Config                    | Transcript            | LLM Receives |
| ------------------------- | --------------------- | ------------ |
| `silent: false` (default) | `You: [full content]` | ✅ Yes       |
| `silent: true`            | _(nothing)_           | ✅ Yes       |

### How Goal Hook Uses It (ui.ts:938-941)

```typescript
stopHookBridge = runtime.context.on('goal-hook/continue', (payload) => {
  void handleSubmit(ctx, payload.text); // Uses standard UI pipeline
});
```

### Use Cases

| Command                  | `silent` | Display                          |
| ------------------------ | -------- | -------------------------------- |
| `/goaldsp` (manual goal) | `false`  | `You: [goal content]` → Response |
| Silent automation        | `true`   | _(nothing)_ → Response           |

### Pros/Cons

| Pros                                             | Cons                                     |
| ------------------------------------------------ | ---------------------------------------- |
| Uses existing UI pipeline                        | Content renders as generic "You" message |
| Credentials, queue, streaming work automatically | No collapsible skill block               |
| Tested, battle-tested (goal hook)                | No skill metadata display                |

---

## Pattern C: Event-Driven Skill Block (RECOMMENDED FOR SKILLS)

### Architecture

```
Runtime emits 'skill/invoked' event
        ↓
UI listens → renders SkillInvocationMessageComponent
        ↓
UI calls runtime.run(skillContent)
        ↓
LLM streams response
```

### Display Result

```
[skill] rust-architect (Enter to expand)    ← Collapsible header
─────────────────────────────────────
**rust-architect**
Rust Backend - High-Performance Systems...
    (full skill content as markdown)
─────────────────────────────────────
Assistant: [LLM response streaming...]
```

### Implementation

#### 1. Runtime Side (`src/runtime/runtime.ts`)

```typescript
} else if (isSkillInvocation && skillName) {
  const skillDef = await ctx.get('skills')?.get(skillName, {
    scope: agent, cwd: await this.cd(), signal
  });

  if (skillDef) {
    // Emit event for UI to render skill block
    ctx.emit('skill/invoked', {
      skillName,
      skillContent: skillDef.content,
      skillDef,  // Full definition for metadata
    });

    // Return early - UI will call runtime.run()
    return {
      sessionId: agent.session.id,
      finalResponse: '',
      finishReason: 'skill-invoked',
      events: [],
    };
  }
  throw new Error(`Skill not found: ${skillName}`);
}
```

#### 2. UI Side (`src/interactive-mode/ui-streaming.ts`)

```typescript
// In notification handler inside executeTurn()
if (notification.method === 'skill/invoked') {
  const { skillName, skillContent, skillDef } = notification.params;

  // 1. Render collapsible skill block
  ctx.transcript.addChild(
    new SkillInvocationMessageComponent({
      name: skillName,
      content: skillContent,
    }),
  );

  // 2. Run turn with skill content
  const result = await ctx.runtime.run(
    skillContent,
    (n) => handleNotification(n), // Reuse notification handler
    attachments,
    options,
  );

  // Handle result using existing finish logic
  return handleSkillResult(result);
}
```

#### 3. Event Type Definition (`src/runtime-events.ts`)

```typescript
export interface SkillInvokedEvent {
  method: 'skill/invoked';
  params: {
    skillName: string;
    skillContent: string;
    skillDef: SkillDefinition;
  };
}
```

---

## Pattern D: Config Toggle (Boolean On/Off)

### Use For

- Toggle features on/off
- Enable/disable modes
- Any boolean config

### Pattern

```typescript
// ui-commands.ts - /gndsp example
if (trimmed === '/my-toggle') {
  ctx.myFeatureEnabled = !ctx.myFeatureEnabled;
  ctx.add('Feature', ctx.myFeatureEnabled ? success('● on') : dim('○ off'));
  return { handled: true, shouldReturn: true };
}
```

### Display

```
Feature ● on
Feature ○ off
```

### Characteristics

| Aspect       | Value                                 |
| ------------ | ------------------------------------- |
| LLM receives | ❌ Nothing                            |
| Transcript   | Status line only                      |
| Category     | `canRunDuringTurn` (RAM-only switch)  |
| UI Category  | `canRunDuringTurn` in `ui-helpers.ts` |

---

## Pattern E: Native Command / Bash

### Use For

- Actions that don't need LLM
- CLI commands, file ops, system commands
- One-shot actions

### Pattern

```typescript
// Native dsh command
if (trimmed === '/export') {
  const result = await ctx.runtime.exportSession(...);
  ctx.add('Export', result.path);
  return { handled: true, shouldReturn: true };
}

// Bash command
if (trimmed.startsWith('!')) {
  await ctx.runBash(command);
  return { handled: true, shouldReturn: true };
}
```

### Characteristics

| Aspect       | Value                                |
| ------------ | ------------------------------------ |
| LLM receives | ❌ Nothing (unless explicitly added) |
| Transcript   | Status/result text                   |
| Category     | Native command or bash               |

---

## Decision Matrix - When to Use Which

### Decision Tree

```
User Action Needed?
│
├── Reusable capability with metadata?
│   ├── Has name, description, invocations, whenToUse?
│   │   ├── Can be invoked multiple times?
│   │   │   ├── Needs autocomplete (@skill:)?
│   │   │   │   ├── Has modelInvocable/userInvocable?
│   │   │   │   │   └── YES → **Pattern C: Event-Driven Skill Block**
│   │   │   │   └── NO → Not a skill
│   │   │   └── NO → One-shot → Pattern B
│   │   └── NO → Not a skill
│   └── NO → Not a skill
│
├── Toggle boolean on/off?
│   └── YES → **Pattern D: Config Toggle**
│
├── Read file → send to LLM?
│   └── YES → **Pattern B: Pipeline Injection** (handleSubmit)
│
├── Run once, no LLM needed?
│   ├── System action?
│   │   └── YES → **Pattern E: Native Command**
│   └── File/script execution?
│       └── YES → **Pattern E: Bash Command**
│
└── Inject content silently (automation)?
    └── YES → **Pattern B with silent: true**
```

---

## Quick Reference Table

| If you need...               | Use Pattern           | Example Command         |
| ---------------------------- | --------------------- | ----------------------- |
| Reusable skill with metadata | **C**                 | `/skill:rust-architect` |
| Manual goal execution        | **B** (silent: false) | `/goaldsp`              |
| Silent automation            | **B** (silent: true)  | `/inject-skill`         |
| Toggle feature               | **D**                 | `/gndsp`                |
| Run CLI command              | **E**                 | `/export`, `!ls`        |
| Silent injection (legacy)    | **A**                 | _Never use_             |

---

## Implementation Guides

### Adding a New Skill (Pattern C)

#### 1. Create Skill File

```markdown
<!-- .agents/skills/my-skill/SKILL.md -->

---

name: my-skill
description: Brief description for autocomplete
whenToUse: When user needs X
invocation:
modelInvocable: true
userInvocable: true
---

# My Skill

Full markdown content...
```

#### 2. Skill Auto-Discovery

Skill auto-discovered from:

- `<cwd>/.agents/skills/` (project-agents, rank 200)
- `<cwd>/.dsh/skills/` (project-dsh, rank 100)
- `~/.agents/skills/` (user-agents, rank 500)
- `~/.dsh/skills/` (user-dsh, rank 400)

#### 3. Runtime Handles Automatically

- `skill` (registry) + `skill-filesystem` (provider) + `tool-skill` (consumer)
- All in `DEFERRED_ENTRY_IDS` → loaded after first paint

### Adding a New Command (Pattern B/D/E)

#### 1. Add to `localCommands` (ui-commands.ts)

```typescript
const localCommands: SlashCommand[] = [{ name: 'my-command', description: 'Description' }];
```

#### 2. Add Handler (ui-commands.ts)

```typescript
if (trimmed === '/my-command') {
  // Pattern B: await handleSubmit(ctx, content)
  // Pattern D: ctx.toggle = !ctx.toggle; ctx.add('Status', ...)
  // Pattern E: await ctx.runtime.nativeCommand(...)
  return { handled: true, shouldReturn: true };
}
```

#### 3. Add to canRunDuringTurn (ui-helpers.ts)

```typescript
const CAN_RUN_DURING_TURN = new Set([
  'gndsp',
  'goaldsp',
  'model',
  'effort', // ... add yours
  'my-command',
]);
```

---

## Component Reference

### SkillInvocationMessageComponent

**Location:** `src/interactive-mode/components/skill-invocation-message.ts`

```typescript
class SkillInvocationMessageComponent extends Box {
  expanded = false;
  skillBlock: SkillBlock;  // { name: string; content: string }

  updateDisplay() {
    if (this.expanded) {
      // Expanded: label + name + full markdown
      const header = `**${this.skillBlock.name}**\n\n`;
      content.addChild(new Markdown(header + this.skillBlock.content, ...));
    } else {
      // Collapsed: single line with expand hint
      const line = `[skill] ${this.skillBlock.name} (Enter to expand)`;
      content.addChild(new Text(line, 0, 0));
    }
  }
}
```

### SkillBlock Interface

```typescript
interface SkillBlock {
  name: string; // kebab-case skill name
  content: string; // Full markdown content
}
```

### Runtime Events

```typescript
// runtime-events.ts
export interface SkillInvokedEvent {
  method: 'skill/invoked';
  params: {
    skillName: string;
    skillContent: string;
    skillDef: SkillDefinition;
  };
}
```

---

## Debugging Checklist

### Skill Not Appearing in Autocomplete

- [ ] Skill file at `.agents/skills/<name>/SKILL.md`
- [ ] Valid YAML frontmatter with `name`, `description`
- [ ] `name` is kebab-case
- [ ] `skill-filesystem` loaded (check deferred plugins)
- [ ] `runtime.references('skill:')` returns items

### Skill Content Not Displaying

- [ ] Using Pattern C (event-driven)?
- [ ] `SkillInvocationMessageComponent` instantiated?
- [ ] `skill/invoked` event emitted from runtime?
- [ ] UI listening for `skill/invoked` event?

### Skill Content Not Sent to LLM

- [ ] `runtime.run(skillContent)` called after rendering?
- [ ] `skillDef.content` has actual content?
- [ ] `ctx.emit('skill/invoked', ...)` includes `skillContent`?

### Command Not Working

- [ ] Added to `localCommands`?
- [ ] Handler in `ui-commands.ts`?
- [ ] Added to `CAN_RUN_DURING_TURN` if needed?
- [ ] Returns `{ handled: true, shouldReturn: true }`?

### Transcript Display Issues

- [ ] Pattern A: Check `agent.followup()` vs `handleSubmit()`
- [ ] Pattern B: Check `silent` option
- [ ] Pattern C: Check `SkillInvocationMessageComponent` rendering
- [ ] Pattern D: Check `ctx.add()` called with status
- [ ] Pattern E: Check `ctx.add()` with result

---

## Quick Commands Reference

```bash
# Test skill autocomplete
/skill: + Tab

# Test goal hook toggle
/gndsp

# Test manual goal
/goaldsp

# Test skill invocation
/skill:prompt-craft

# Debug skill registry
# In code: runtime.references('skill:', signal)
```

---

## Related Files Quick Access

| File                                                          | Purpose                           |
| ------------------------------------------------------------- | --------------------------------- |
| `src/runtime/runtime.ts:2767-2820`                            | Skill detection & injection       |
| `src/interactive-mode/ui-streaming.ts`                        | Notification handler, executeTurn |
| `src/interactive-mode/components/skill-invocation-message.ts` | Skill block UI                    |
| `src/interactive-mode/ui.ts:938-941`                          | Goal hook bridge                  |
| `src/interactive-mode/ui-commands.ts`                         | Slash command handlers            |
| `src/interactive-mode/ui-helpers.ts:110-122`                  | canRunDuringTurn list             |
| `src/runtime/deferred.ts:24-25`                               | Deferred skill plugins            |
| `src/runtime/plugin-patch.ts:72-78`                           | Skill plugin config               |

---

_Generated from lazydsh codebase analysis - Dec 2024_
_Keep this updated as patterns evolve_
