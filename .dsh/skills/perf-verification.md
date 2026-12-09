---
name: perf-verification
description: Performance verification workflow for lazydsh - empirical evidence, before/after comparison, statistical significance
---

# Skill: Performance Verification Workflow (PROMPT 11)

**Source:** Applied from Lauren's Prompt Craft (PROMPT 11) — "Don't trust AI's '40% faster' claims without evidence"

---

## Purpose

Verify performance claims with **empirical evidence**:

- Same conditions (hardware, Node version, clean build)
- Multiple runs (median, not single run)
- Before/after comparison
- Statistical significance

---

## lazydsh Benchmark Suite

```bash
npm run bench
```

**6 Benchmarks:**

| Benchmark        | Target | What It Measures                              |
| ---------------- | ------ | --------------------------------------------- |
| Cold start       | ≤500ms | `node dist/cli.mjs --version` (fresh process) |
| Warm start       | ≤500ms | Same command, second run (V8 cache warm)      |
| TypeScript check | ≤10s   | `npx tsc --noEmit`                            |
| ESLint check     | ≤15s   | `npx eslint src/**/*.ts`                      |
| Unit tests       | ≤90s   | `npx vitest run` (240 tests)                  |
| Vite build       | ≤30s   | `npx vite build`                              |

---

## Verification Protocol

### For Any Perf Claim

```bash
# 1. Baseline (clean)
git stash
npm run build
npm run bench > baseline.txt

# 2. With changes
git stash pop
npm run build
npm run bench > after.txt

# 3. Compare
diff baseline.txt after.txt
```

### Required Evidence for "X is faster"

| Evidence                      | Required?   |
| ----------------------------- | ----------- |
| Baseline benchmark output     | ✅ Yes      |
| After benchmark output        | ✅ Yes      |
| Same machine / Node version   | ✅ Yes      |
| Clean build both times        | ✅ Yes      |
| Multiple runs (median of 3-5) | ✅ Yes      |
| Statistical significance      | If marginal |

### Example Verification

```
Claim: "Refactored streaming loop → 20% faster cold start"

Evidence:
Baseline (3 runs):  145ms, 142ms, 148ms  → median 145ms
After (3 runs):     118ms, 121ms, 115ms  → median 118ms
Improvement:        18.6% (27ms faster)
Conditions:         Same machine, Node 26.13, clean build
CI:                 npm run bench:ci passes
```

---

## Common Pitfalls to Avoid

### 1. Cache Effects

```bash
# ❌ Single run after warmup
npm run bench  # warm

# ✅ Cold start measurement
# First run after build = cold
npm run build && npm run bench
```

### 2. V8 JIT Warmup

```bash
# ❌ Compare run 1 vs run 2
npm run bench  # run 1 (cold)
npm run bench  # run 2 (warm)

# ✅ Compare cold-to-cold
npm run build && npm run bench  # cold
# vs
npm run build && npm run bench  # cold (separate process)
```

### 3. Background Noise

```bash
# ❌ Run with browser/IDE open
# ✅ Dedicated terminal, minimal load
```

### 4. Different Conditions

```bash
# ❌ Before: Node 20, After: Node 24
# ✅ Same Node version (check .nvmrc or engines)
```

### 5. Insufficient Runs

```bash
# ❌ Single run
npm run bench  # 145ms

# ✅ Median of 5
for i in {1..5}; do npm run build && npm run bench; done | grep "cold start"
```

---

## CI Integration

```yaml
# .github/workflows/bench.yml
name: Performance Benchmarks
on: [push, pull_request]
jobs:
  bench:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '24'
      - run: npm ci
      - run: npm run bench:ci # exits non-zero if any benchmark fails
```

**Current thresholds in `scripts/benchmark.mjs`:**

```javascript
targets = {
  coldStart: 500, // ms
  warmStart: 500,
  typeCheck: 10000, // ms
  eslint: 15000,
  tests: 90000,
  build: 30000,
};
```

---

## Micro-Benchmarks (For Specific Optimizations)

### Adding a Targeted Benchmark

```typescript
// scripts/micro-bench.ts
import { performance } from 'node:perf_hooks';

const ITERATIONS = 10_000;

function bench(name: string, fn: () => void) {
  // Warmup
  for (let i = 0; i < 1000; i++) fn();

  const start = performance.now();
  for (let i = 0; i < ITERATIONS; i++) fn();
  const elapsed = performance.now() - start;

  console.log(`${name}: ${((elapsed / ITERATIONS) * 1_000_000).toFixed(2)} ns/op`);
}

// Usage
bench('theme.fg', () => theme.fg('accent', 'text'));
bench('DynamicBorder render', () => new DynamicBorder().render(80));
```

---

## Regression Detection

### In PR Review Checklist

- [ ] `npm run bench` passes locally
- [ ] No benchmark > 10% regression without explanation
- [ ] If intentional regression: document tradeoff in PR

### Automated Regression Alert

```bash
# Add to CI: compare against main branch baseline
git fetch origin main
git stash
npm run build && npm run bench > main.txt
git stash pop
npm run build && npm run bench > pr.txt

# Alert if any metric > 15% slower
node scripts/compare-benchmarks.js main.txt pr.txt --threshold=0.15
```

---

## Profiling Tools

```bash
# CPU Profile
node --cpu-prof dist/cli.mjs
# → Open .cpuprofile in Chrome DevTools

# Heap Snapshot
node --heapsnapshot-signal=SIGUSR2 dist/cli.mjs
# kill -SIGUSR2 <pid>

# Trace Events
node --trace-event-categories=v8,node dist/cli.mjs
# → Open trace.json in chrome://tracing

# V8 Log
node --trace-opt --trace-deopt dist/cli.mjs 2>&1 | grep -E "optimiz|deopt"
```

---

## Related Skills

- `.dsh/skills/streaming-flow-analysis.md` — Where streaming time is spent
- `.dsh/skills/empirical-debugging.md` — General evidence-based approach
- `scripts/benchmark.mjs` — The actual benchmark implementation
- `AGENTS.md` — Performance targets table
