#!/usr/bin/env node
/**
 * Memory profiling for lazydsh.
 *
 * WHAT THIS MEASURES — read before trusting a number:
 *
 * - Every sample is the RSS of the *child* process (`dist/cli.mjs`), read from
 *   `/proc/<pid>/status`. Nothing here reads the profiler's own
 *   `process.memoryUsage()`; that value says nothing about the app and earlier
 *   revisions of this script reported it as if it did.
 * - The workload is `--version`, which `src/cli.ts` returns from before any
 *   runtime import. It therefore measures *process start*, not the DSH runtime
 *   or the TUI. For those numbers run `scripts/profile-interactive.mjs` from a
 *   real terminal.
 * - Linux only: `/proc` polled directly. On other platforms the script says so
 *   and exits instead of inventing numbers.
 *
 * Run with: node scripts/profile-memory.mjs
 */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  formatBytes,
  procStatusSupported,
  readChildRssBytes,
  summarizeSamples,
} from './lib/proc-rss.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROJECT_ROOT = join(__dirname, '..');
const CLI = join(PROJECT_ROOT, 'dist', 'cli.mjs');

/** Hard ceiling for every child this script spawns, so a hung run cannot hang the script. */
const CHILD_TIMEOUT_MS = 60_000;

/** Poll a child's RSS every `sampleMs` until `stop()` is called. */
function collectRssSamples(child, sampleMs) {
  const samples = [];
  const timer = setInterval(() => {
    const rss = readChildRssBytes(child.pid);
    if (rss !== undefined) samples.push(rss);
  }, sampleMs);
  return { samples, stop: () => clearInterval(timer) };
}

/**
 * Run `dist/cli.mjs <args>` and sample its RSS until it exits.
 * Returns measured facts only — no verdicts.
 */
function runCli(args, { sampleMs = 20, timeoutMs = CHILD_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    const startedAt = process.hrtime.bigint();
    const child = spawn('node', [CLI, ...args], {
      cwd: PROJECT_ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    const sampler = collectRssSamples(child, sampleMs);
    // Fail loudly rather than waiting forever on a wedged child.
    const killTimer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    const stopSampling = () => {
      sampler.stop();
      clearTimeout(killTimer);
    };

    child.on('error', (error) => {
      stopSampling();
      reject(new Error(`failed to spawn dist/cli.mjs: ${error.message}`));
    });
    child.on('close', (code) => {
      stopSampling();
      const { peakBytes, meanBytes } = summarizeSamples(sampler.samples);
      resolve({
        args,
        code: code === null ? 'killed' : code,
        durationMs: Number(process.hrtime.bigint() - startedAt) / 1_000_000,
        samples: sampler.samples,
        // Named explicitly rather than spread: a field-name mismatch between
        // the helper and its consumers degrades to `undefined`, which
        // formatBytes renders as a silent "n/a" instead of failing.
        rssPeakBytes: peakBytes,
        rssMeanBytes: meanBytes,
        stdout: stdout.trim(),
        stderr: stderr.trim(),
      });
    });
  });
}

/** Run the CLI `count` times, sequentially, and return the measured runs. */
async function repeatRuns(count) {
  const runs = [];
  for (let i = 0; i < count; i++) runs.push(await runCli(['--version']));
  return runs;
}

/** min … max (Δ) over the peaks that actually exist. */
function peakSpread(runs) {
  const peaks = runs.map((r) => r.rssPeakBytes).filter((v) => v !== undefined);
  const lo = formatBytes(Math.min(...peaks));
  const hi = formatBytes(Math.max(...peaks));
  return `${lo} … ${hi} (Δ ${formatBytes(Math.max(...peaks) - Math.min(...peaks))})`;
}

function reportRun(label, run) {
  const noData = run.samples.length === 0;
  console.log(`  ${label}`);
  console.log(`    exit: ${run.code}${run.code !== 0 || noData ? '  ❌' : ''}`);
  console.log(`    duration: ${run.durationMs.toFixed(0)}ms`);
  console.log(`    samples: ${run.samples.length}`);
  console.log(`    peak RSS: ${formatBytes(run.rssPeakBytes)}`);
  console.log(`    mean RSS: ${formatBytes(run.rssMeanBytes)}`);
  if (run.stdout) console.log(`    stdout: ${run.stdout.split('\n')[0]}`);
  // A nonzero exit or a captured error means the samples above describe a
  // process that died early — say so instead of printing them as healthy data.
  if (run.stderr) console.log(`    stderr: ${run.stderr.split('\n').slice(0, 3).join(' | ')}`);
  if (noData) console.log('    no readable /proc samples — numbers above are not measurements');
  return run;
}

function assertSupported() {
  if (!procStatusSupported() || !existsSync('/proc/self/status')) {
    console.error(
      'This profiler reads /proc/<pid>/status and only runs on Linux.\n' +
        'On other platforms use a platform sampler (ps/sample/Activity Monitor).',
    );
    process.exit(1);
  }
  if (!existsSync(CLI)) {
    console.error(`Missing ${CLI} — run \`npm run build\` first.`);
    process.exit(1);
  }
}

async function testColdStart() {
  console.log('\n📊 Test 1: single run (process start, not runtime boot)');
  return reportRun('node dist/cli.mjs --version', await runCli(['--version']));
}

async function testRepeatedRuns(count) {
  console.log(`\n📊 Test 2: repeated runs (${count}x)`);
  const runs = await repeatRuns(count);
  runs.forEach((run, i) => {
    console.log(
      `  run ${String(i + 1).padStart(2)}: ${run.durationMs.toFixed(0)}ms, ` +
        `peak RSS ${formatBytes(run.rssPeakBytes)}, samples ${run.samples.length}`,
    );
  });
  console.log(`  peak RSS spread: ${peakSpread(runs)}`);
  const durations = runs.map((r) => r.durationMs);
  console.log(
    `  duration mean: ${(durations.reduce((a, b) => a + b, 0) / durations.length).toFixed(0)}ms`,
  );
  return runs;
}

async function testOrphans() {
  console.log('\n📊 Test 3: leftover dist/cli.mjs processes');
  const run = await runCli(['--version']);
  const ps = spawn('ps', ['-eo', 'pid,args'], { stdio: ['ignore', 'pipe', 'ignore'] });
  let output = '';
  ps.stdout.on('data', (chunk) => {
    output += chunk.toString();
  });
  await new Promise((resolve) => ps.on('close', resolve));

  const leftovers = output
    .split('\n')
    .filter((line) => line.includes('dist/cli.mjs'))
    .filter((line) => !line.includes('profiling script'))
    .filter((line) => !line.includes(String(process.pid)));
  console.log(`  leftovers after one run exited (code ${run.code}): ${leftovers.length}`);
  leftovers.slice(0, 5).forEach((line) => console.log(`    ${line.trim()}`));
  return leftovers.length;
}

async function testManyRuns(count) {
  console.log(`\n📊 Test 4: ${count} runs (stability, not a leak probe)`);
  const runs = await repeatRuns(count);
  const failed = runs.filter((r) => r.code !== 0);
  console.log(`  runs: ${runs.length}, failed: ${failed.length}`);
  console.log(`  peak RSS: ${peakSpread(runs)}`);
  // Each run is a fresh process, so a rising trend here is real per-run growth
  // only if it appears within a single process — this loop cannot see it.
  return { runs, failed };
}

async function main() {
  assertSupported();
  console.log('🔍 Profiling dist/cli.mjs — memory (child RSS via /proc)');

  const cold = await testColdStart();
  await testRepeatedRuns(10);
  const orphans = await testOrphans();
  const many = await testManyRuns(100);

  // A run with zero samples means the measurement itself failed. Exit nonzero
  // so a caller (or CI) cannot read "n/a" as a passing profile.
  const badRuns = [cold, ...many.runs].filter((run) => run.samples.length === 0);
  if (badRuns.length > 0) {
    console.error(`\n❌ ${badRuns.length} run(s) produced no /proc samples.`);
    process.exitCode = 1;
  }

  console.log('\n📋 SUMMARY (facts, no pass/fail)');
  console.log(
    `  single run: ${cold.durationMs.toFixed(0)}ms, peak RSS ${formatBytes(cold.rssPeakBytes)}`,
  );
  console.log(`  leftover processes: ${orphans}`);
  console.log('  workload: `--version` — measures process start only.');
  console.log('  DSH runtime + TUI memory: run scripts/profile-interactive.mjs from a terminal.');
}

main().catch((error) => {
  console.error(`\n❌ profiling failed: ${error.message}`);
  process.exit(1);
});
