#!/usr/bin/env node
/**
 * Interactive-mode memory profiling for lazydsh.
 *
 * WHAT THIS DOES:
 *   Runs the real TUI attached to *your* terminal (`stdio: 'inherit'`) and
 *   records the child's RSS every 500ms from /proc/<pid>/status until you quit.
 *   You drive the session (`/status`, prompts, `/quit`) — the profiler only watches.
 *
 * WHY IT CANNOT AUTOMATE KEYSTROKES:
 *   `src/cli.ts` refuses to start without a TTY ("An interactive terminal is
 *   required"), so piping stdin from this script kills the app before its first
 *   frame. An earlier revision wrote `/status` and `/quit` into a pipe; the app
 *   never started, every sample was NaN, and it still reported success.
 *
 * Usage: node scripts/profile-interactive.mjs     (run from a real terminal)
 */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { formatBytes, procStatusSupported, readChildRssBytes } from './lib/proc-rss.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROJECT_ROOT = join(__dirname, '..');
const CLI = join(PROJECT_ROOT, 'dist', 'cli.mjs');

const SAMPLE_MS = 500;
/** Stop a wedged session instead of leaking a foreground process forever. */
const SESSION_TIMEOUT_MS = 15 * 60 * 1000;

function preflight() {
  if (!procStatusSupported() || !existsSync('/proc/self/status')) {
    console.error('This profiler reads /proc/<pid>/status and only runs on Linux.');
    process.exit(1);
  }
  if (!existsSync(CLI)) {
    console.error(`Missing ${CLI} — run \`npm run build\` first.`);
    process.exit(1);
  }
  // The app itself enforces this; check here so the failure names the reason
  // instead of surfacing as a stack trace from the child.
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.error(
      'This profiler must be run from an interactive terminal:\n' +
        '  dist/cli.mjs refuses to start without a TTY, so profiling from a\n' +
        '  pipe/CI produces zero samples and no usable data.',
    );
    process.exit(1);
  }
}

async function profile() {
  console.log('🔍 Profiling interactive mode — drive the session, then /quit.\n');

  const child = spawn('node', [CLI], {
    cwd: PROJECT_ROOT,
    // inherit, not pipe: the TUI needs this terminal, and this is the only way
    // the child can actually reach its first frame.
    stdio: 'inherit',
    env: process.env,
  });

  const samples = [];
  const startedAt = Date.now();
  const timer = setInterval(() => {
    const rss = readChildRssBytes(child.pid);
    if (rss !== undefined) samples.push({ t: Date.now() - startedAt, rss });
  }, SAMPLE_MS);

  const killTimer = setTimeout(() => {
    console.error('\n⏱️  session timeout reached — terminating child.');
    child.kill('SIGTERM');
    setTimeout(() => child.kill('SIGKILL'), 2000).unref();
  }, SESSION_TIMEOUT_MS);

  const code = await new Promise((resolve) => {
    child.on('error', (error) => {
      console.error(`\n❌ failed to start dist/cli.mjs: ${error.message}`);
      resolve(null);
    });
    child.on('close', resolve);
  });
  clearInterval(timer);
  clearTimeout(killTimer);

  return { samples, code, durationMs: Date.now() - startedAt };
}

function report({ samples, code, durationMs }) {
  console.log('\n📊 Memory Analysis (child RSS)');
  console.log(`  session: ${durationMs}ms, exit code ${code}, samples: ${samples.length}`);
  if (samples.length === 0) {
    // The honest failure of the old script — say it, never call it success.
    console.log('  ❌ no samples: the child produced no readable /proc/<pid>/status.');
    process.exitCode = 1;
    return;
  }

  const first = samples[0].rss;
  const last = samples[samples.length - 1].rss;
  const peak = Math.max(...samples.map((s) => s.rss));
  console.log(`  initial RSS: ${formatBytes(first)}`);
  console.log(`  final RSS:   ${formatBytes(last)}`);
  console.log(`  peak RSS:    ${formatBytes(peak)}`);
  console.log(
    `  growth:      ${formatBytes(last - first)} (${(((last - first) / first) * 100).toFixed(1)}%)`,
  );

  // A flat trend is a stronger signal than a single final number, so print the
  // curve at 1-second resolution for eyeballing leaks.
  const perSecond = new Map();
  for (const s of samples) {
    const second = Math.floor(s.t / 1000);
    perSecond.set(second, Math.max(perSecond.get(second) ?? 0, s.rss));
  }
  const trend = [...perSecond.entries()].sort((a, b) => a[0] - b[0]);
  console.log('  RSS per second (max):');
  for (const [second, rss] of trend) {
    const bar = '█'.repeat(Math.max(0, Math.round(rss / (1024 * 1024))));
    console.log(`    ${String(second).padStart(3)}s  ${formatBytes(rss).padStart(10)}  ${bar}`);
  }

  if (code !== 0) {
    console.log(`  ⚠️  session exited with code ${code}; the curve above may be incomplete.`);
    process.exitCode = 1;
  }
  console.log('\n✅ Interactive profiling complete');
}

preflight();
profile()
  .then(report)
  .catch((error) => {
    console.error(`\n❌ profiling failed: ${error.message}`);
    process.exit(1);
  });
