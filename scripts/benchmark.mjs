#!/usr/bin/env node
/**
 * Performance benchmarks for lazydsh
 * Run with: npm run bench
 * CI check with: npm run bench:ci
 */

import { performance } from 'node:perf_hooks';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROJECT_ROOT = join(__dirname, '..');

const BENCHMARKS = [
  {
    // Measures process start for `--version`, which src/cli.ts returns from
    // before importing the runtime. It is NOT a TUI frame time — no PTY here.
    name: 'CLI cold start (--version exit)',
    run: async () => {
      const start = performance.now();
      const child = spawn('node', ['dist/cli.mjs', '--version'], {
        cwd: PROJECT_ROOT,
        stdio: 'ignore',
      });
      await new Promise((resolve) => child.on('close', resolve));
      return performance.now() - start;
    },
    unit: 'ms',
    target: 500,
  },
  {
    name: 'CLI warm start (--version exit)',
    run: async () => {
      const warmChild = spawn('node', ['dist/cli.mjs', '--version'], {
        cwd: PROJECT_ROOT,
        stdio: 'ignore',
      });
      await new Promise((resolve) => warmChild.on('close', resolve));

      const start = performance.now();
      const child = spawn('node', ['dist/cli.mjs', '--version'], {
        cwd: PROJECT_ROOT,
        stdio: 'ignore',
      });
      await new Promise((resolve) => child.on('close', resolve));
      return performance.now() - start;
    },
    unit: 'ms',
    target: 500,
  },
  {
    name: 'TypeScript type check',
    run: async () => {
      const start = performance.now();
      const child = spawn('npx', ['tsc', '--noEmit'], {
        cwd: PROJECT_ROOT,
        stdio: 'ignore',
      });
      await new Promise((resolve) => child.on('close', resolve));
      return performance.now() - start;
    },
    unit: 'ms',
    target: 10000,
  },
  {
    name: 'ESLint check (src/)',
    run: async () => {
      const start = performance.now();
      const child = spawn('npx', ['eslint', 'src/**/*.ts'], {
        cwd: PROJECT_ROOT,
        stdio: 'ignore',
      });
      await new Promise((resolve) => child.on('close', resolve));
      return performance.now() - start;
    },
    unit: 'ms',
    target: 15000,
  },
  {
    name: 'Vitest unit tests',
    run: async () => {
      const start = performance.now();
      const child = spawn('npx', ['vitest', 'run'], {
        cwd: PROJECT_ROOT,
        stdio: 'ignore',
      });
      await new Promise((resolve) => child.on('close', resolve));
      return performance.now() - start;
    },
    unit: 'ms',
    target: 90000,
  },
  {
    name: 'Vite build',
    run: async () => {
      const start = performance.now();
      const child = spawn('npx', ['vite', 'build'], {
        cwd: PROJECT_ROOT,
        stdio: 'ignore',
      });
      await new Promise((resolve) => child.on('close', resolve));
      return performance.now() - start;
    },
    unit: 'ms',
    target: 30000,
  },
];

async function runBenchmarks() {
  console.log('🏃 Running lazydsh performance benchmarks...\n');
  console.log('='.repeat(60));

  const results = [];

  for (const bench of BENCHMARKS) {
    process.stdout.write(`  ${bench.name}... `);
    try {
      const value = await bench.run();
      const pass = value <= bench.target;
      results.push({
        name: bench.name,
        value: Math.round(value),
        unit: bench.unit,
        target: bench.target,
        pass,
      });
      const status = pass ? '✅' : '❌';
      console.log(
        `${status} ${Math.round(value)}${bench.unit} (target: ≤${bench.target}${bench.unit})`,
      );
    } catch (error) {
      console.log(`❌ ERROR: ${error instanceof Error ? error.message : String(error)}`);
      results.push({
        name: bench.name,
        value: -1,
        unit: bench.unit,
        target: bench.target,
        pass: false,
      });
    }
  }

  console.log('='.repeat(60));
  console.log('');

  return results;
}

function printSummary(results) {
  const passed = results.filter((r) => r.pass).length;
  const total = results.length;

  console.log(`📊 Summary: ${passed}/${total} benchmarks passed\n`);

  for (const r of results) {
    const status = r.pass ? '✅' : '❌';
    const diff = r.value - r.target;
    const diffStr =
      diff > 0 ? ` (+${diff}${r.unit} over target)` : ` (${Math.abs(diff)}${r.unit} under target)`;
    console.log(`  ${status} ${r.name}: ${r.value}${r.unit}${diffStr}`);
  }

  console.log('');

  if (passed === total) {
    console.log('🎉 All benchmarks passed!');
    process.exit(0);
  } else {
    console.log('⚠️  Some benchmarks failed. Consider optimizing.');
    process.exit(1);
  }
}

async function main() {
  const { existsSync } = await import('node:fs');
  if (!existsSync(join(PROJECT_ROOT, 'dist/cli.mjs'))) {
    console.log('📦 Building first...');
    const { spawnSync } = await import('node:child_process');
    const buildResult = spawnSync('npm', ['run', 'build'], {
      cwd: PROJECT_ROOT,
      stdio: 'inherit',
    });
    if (buildResult.status !== 0) {
      console.error('❌ Build failed');
      process.exit(1);
    }
  }

  const results = await runBenchmarks();
  printSummary(results);
}

main().catch((err) => {
  console.error('Benchmark failed:', err);
  process.exit(1);
});
