---
name: executable-agent-guides
description: How lazydsh replaced prose AGENTS.md rules with executable ESLint rules, TypeScript types, and benchmarks
---

# Skill: Executable Agent Guides (Prose → Code)

**Source:** Applied from Lauren's Prompt Craft (Principle 6 & 7) to lazydsh project

---

## Problem

AGENTS.md contained 202 lines of prose guidelines that agents were expected to follow manually:

- "Don't block the event loop"
- "Panels: dismiss in finally"
- "Wrap functions for ctx assignment"
- "No hardcoded ANSI colors"
- "Clean up timers on close"
- Performance targets as documentation only

These were **unenforceable**, **forgettable**, and **inconsistent** across agents.

---

## Solution

Replace prose rules with **executable checks** (ESLint rules, TypeScript types, benchmarks).

### 1. Custom ESLint Plugin: `eslint-plugin-lazydsh`

| Rule                       | Replaces Prose               | Enforcement                                                 |
| -------------------------- | ---------------------------- | ----------------------------------------------------------- |
| `no-sync-io-in-async`      | "Don't block the event loop" | Error on `readFileSync`, `execSync`, etc. in async contexts |
| `panel-dismiss-in-finally` | "Panels: dismiss in finally" | Error if `showPanel` lacks `dismissPanel` in `finally`      |
| `ctx-function-wrapper`     | "Wrap functions for ctx"     | Error on bare function refs assigned to `ctx.xxx`           |

**Location:** `eslint-plugin-lazydsh/rules/`

**Integration:** `eslint.config.mjs` loads plugin, enables rules for `src/**/*.ts`

### 2. TypeScript Types (Existing)

| Rule                                 | Replaces Prose              |
| ------------------------------------ | --------------------------- |
| `no-restricted-imports` (layering)   | "Dependency rule: 3 layers" |
| `@typescript-eslint/no-explicit-any` | "Type safety"               |
| `@typescript-eslint/no-unused-vars`  | "Dead code"                 |
| `UIState` / `UIContext` interfaces   | "Type-safe context"         |

### 3. Performance Benchmarks (New)

**Script:** `scripts/benchmark.mjs`  
**Command:** `npm run bench` / `npm run bench:ci`

| Metric                     | Target  | Enforcement          |
| -------------------------- | ------- | -------------------- |
| Time to first frame (cold) | ≤ 500ms | CI fails if exceeded |
| Time to first frame (warm) | ≤ 500ms | CI fails if exceeded |
| TypeScript check           | ≤ 10s   | CI fails if exceeded |
| ESLint check               | ≤ 15s   | CI fails if exceeded |
| Unit tests                 | ≤ 90s   | CI fails if exceeded |
| Vite build                 | ≤ 30s   | CI fails if exceeded |

### 4. Cleaned AGENTS.md

**Before:** 202 lines with duplicated, outdated, unenforceable prose  
**After:** 180 lines — only **contracts** (architecture, API, boot) + **ESLint Rules Reference Table** as source of truth

---

## How to Add a New Constraint

**OLD way (don't do this):**

```markdown
## AGENTS.md

### New Rule

Agents must not use `console.log` in production code.
```

**NEW way (do this):**

```typescript
// eslint-plugin-lazydsh/rules/no-console-in-prod.ts
export default {
  meta: { type: 'problem', ... },
  create(context) { ... }
}
```

```javascript
// eslint.config.mjs
'lazydsh/no-console-in-prod': 'error',
```

**Why:** Catches violations at edit time, works in any IDE, no human memory required.

---

## Verification

```bash
npm run check    # Format + lint + types (all 3 rules enforced)
npm test         # 240 tests pass
npm run bench    # All 6 benchmarks pass
npm run build    # Clean build
```

---

## Principles Applied (Prompt Craft)

| Principle                           | Application                                           |
| ----------------------------------- | ----------------------------------------------------- |
| **1. Ambitious goals**              | "Make AGENTS.md self-enforcing" not "add a few rules" |
| **2. AI restates goal**             | This skill documents the transformation               |
| **3. Root cause**                   | Prose rules don't work → executable checks do         |
| **4. Empirical**                    | Benchmarks measure real performance                   |
| **5. Domain terms**                 | "ESLint rule", "AST", "finally block", "ctx binding"  |
| **6. Prose → Code**                 | 3 prose pitfalls → 3 ESLint rules                     |
| **7. Repeated errors → automation** | Common pitfalls now caught automatically              |
| **8. No rigid process**             | Rules are code, not process documents                 |

---

## Files Created/Modified

```
eslint-plugin-lazydsh/
├── index.ts
├── package.json
├── rules/
│   ├── no-sync-io-in-async.ts
│   ├── no-sync-io-in-async.test.ts
│   ├── panel-dismiss-in-finally.ts
│   ├── panel-dismiss-in-finally.test.ts
│   ├── ctx-function-wrapper.ts
│   └── ctx-function-wrapper.test.ts
scripts/
└── benchmark.mjs
eslint.config.mjs          # + plugin loading + 3 rules
vite.config.ts             # + ignorePatterns for plugin
package.json               # + bench scripts
AGENTS.md                  # Rewritten: contracts + rules reference
```

---

## For Future Agents

When you see a prose rule in AGENTS.md that should be enforceable:

1. Write an ESLint rule in `eslint-plugin-lazydsh/rules/`
2. Add test in `eslint-plugin-lazydsh/rules/*.test.ts`
3. Register in `eslint.config.mjs`
4. Remove prose from AGENTS.md
5. Run `npm run check` to verify

**The AGENTS.md ESLint Rules Reference table is now the single source of truth.**
