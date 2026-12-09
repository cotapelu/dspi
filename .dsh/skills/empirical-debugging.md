---
name: empirical-debugging
description: Evidence-based debugging workflow for lazydsh - reproduce first, read actual code, verify with evidence, not guesses
---

# Skill: Empirical Debugging Workflow (PROMPT 3)

**Source:** Applied from Lauren's Prompt Craft (PROMPT 3) — "Be empirical: verify with evidence, not guesses"

---

## Purpose

When onboarding to lazydsh or debugging unfamiliar issues:

- **Don't guess** — check actual files, logs, data
- **Reproduce first** — then analyze
- **Distinguish fact from hypothesis** — label clearly

---

## Workflow

### Step 1: Reproduce (If Bug)

```bash
# 1. Run the exact scenario
npm run build && node dist/cli.mjs
# ... reproduce issue ...

# 2. Capture logs
DEBUG=lazydsh:* npm start 2>&1 | tee debug.log

# 3. Check tui.log (captured console from provider plugins)
cat ~/.dsh/cache/lazydsh/tui.log
```

### Step 2: Read Actual Code (Not Memory)

```bash
# Find relevant files
grep -r "error message" src/
grep -r "functionName" src/interactive-mode/

# Read the actual implementation
cat src/interactive-mode/ui-streaming.ts | head -200
```

### Step 3: Check State at Runtime

```typescript
// In code, add temporary logging:
console.log('DEBUG ctx.running:', ctx.running);
console.log('DEBUG ctx.busyDepth:', ctx.busyDepth);
console.log('DEBUG overlayHandles:', ctx.overlayHandles.length);

// Or use debugger:
debugger; // in VS Code / Chrome DevTools
```

### Step 4: Verify with Evidence

| Claim                  | Evidence Required                           |
| ---------------------- | ------------------------------------------- |
| "X is slow"            | `npm run bench` output, flamegraph          |
| "Y causes crash"       | Stack trace + reproduction steps            |
| "Z is broken"          | Test case that fails + passes after fix     |
| "Performance improved" | Before/after benchmark with same conditions |

---

## lazydsh-Specific Debugging

### Boot Issues

```bash
# Check profile status
node dist/cli.mjs --list

# Debug deferred plugin activation
DEBUG=lazydsh:boot npm start

# Check service readiness
# In code: ctx.runtime.commands(), ctx.runtime.llm(), etc.
```

### Streaming Issues

```bash
# Enable event logging
DEBUG=lazydsh:stream npm start

# Check session events
# In code: notification.method === 'session.event'
# event.type: 'llm/retry' | 'compaction/start' | 'tool/call' ...
```

### Panel/Overlay Issues

```bash
# Check overlay stack
# In code: ctx.overlayHandles.length, ctx.selecting

# Test ESC/Ctrl+C handling
# In code: panel's onKeyDown, dismissPanel in finally
```

### Credential/Auth Issues

```bash
# Check credential source
# In code: await ctx.runtime.credentialSource(provider)
# Returns: { kind: 'store'|'env'|'none'|'unknown', label: string }
```

---

## Debugging Checklist (PR/PR Review)

Before claiming a fix:

- [ ] **Reproduced** the issue locally
- [ ] **Read** the relevant code (not guessed)
- [ ] **Added test** that fails before fix, passes after
- [ ] **Ran** `npm run check` (format + lint + types)
- [ ] **Ran** `npm test` (240/240 pass)
- [ ] **Ran** `npm run bench` (6/6 pass)
- [ ] **Documented** root cause in PR/commit

---

## Common lazydsh Debugging Patterns

### Pattern: "It works on my machine"

```bash
# Check Node version
node --version  # Must be ≥24.9

# Clean build
rm -rf dist node_modules && npm install && npm run build
```

### Pattern: "Test flaky"

```bash
# Run specific test multiple times
for i in {1..10}; do npm test -- test/specific.test.ts; done

# Check for async race conditions
# Look for: missing await, shared mutable state, timer cleanup
```

### Pattern: "Performance regression"

```bash
# Run benchmarks before/after
git stash && npm run bench
git stash pop && npm run bench

# Profile with Node
node --cpu-prof dist/cli.mjs
```

### Pattern: "UI looks wrong"

```bash
# Check theme tokens
# In code: theme.fg('token', text) — verify token exists in theme/theme.ts

# Check component render
# In code: component.render(width) — test different widths
```

---

## Evidence Templates

### Bug Report

```markdown
**Observed:** [what happened]
**Expected:** [what should happen]
**Reproduction:**

1. Step 1
2. Step 2
   **Evidence:**

- Log excerpt: `...`
- Screenshot: `...`
- Benchmark: `...`
  **Hypothesis:** [labeled as hypothesis]
  **Root cause:** [after investigation]
```

### Perf Claim

```markdown
**Claim:** "X is N% faster"
**Before:** `npm run bench` output (full)
**After:** `npm run bench` output (full)
**Conditions:** Same machine, same Node, clean build
**Methodology:** Median of 5 runs
```

---

## Anti-Patterns to Avoid

| ❌ Don't                   | ✅ Do                                  |
| -------------------------- | -------------------------------------- |
| "I think the problem is X" | "I checked file Y, line Z shows..."    |
| Fix without reproducing    | Reproduce → hypothesize → verify → fix |
| "Tests pass so it works"   | Check specific test covers the case    |
| Guess at performance       | Run `npm run bench`                    |
| Skip `npm run check`       | Always run before commit               |

---

## Related Skills

- `.dsh/skills/streaming-flow-analysis.md` — Understand turn lifecycle
- `.dsh/skills/domain-terminology.md` — Vocabulary for debugging
- `.dsh/skills/perf-verification.md` — How to verify performance claims
- `AGENTS.md` — Architecture contracts
