/**
 * Child-process runner for the profiling scripts in `scripts/`.
 *
 * Extracted from scripts/profile-memory.mjs (F-5) so the spawn/RSS-sampling
 * logic lives next to the shared RSS helpers in `proc-rss.ts`.
 */

import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readChildRssBytes, summarizeSamples } from './proc-rss.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROJECT_ROOT = join(__dirname, '..', '..');
const CLI = join(PROJECT_ROOT, 'dist', 'cli.mjs');

/** Hard ceiling for every child this module spawns, so a hung run cannot hang the script. */
const CHILD_TIMEOUT_MS = 60_000;

/** Poll the child's RSS every `sampleMs` until `stop()` is called. */
function collectRssSamples(
  child: ChildProcess,
  sampleMs: number
): {
  samples: number[];
  stop: () => void;
} {
  const samples: number[] = [];
  const timer = setInterval(() => {
    const rss = readChildRssBytes(child.pid);
    if (rss !== undefined) samples.push(rss);
  }, sampleMs);
  return { samples, stop: () => clearInterval(timer) };
}

interface RunCliResult {
  args: readonly string[];
  code: number | 'killed';
  durationMs: number;
  samples: readonly number[];
  rssPeakBytes: number | undefined;
  rssMeanBytes: number | undefined;
  stdout: string;
  stderr: string;
}

interface RunCliOptions {
  sampleMs?: number;
  timeoutMs?: number;
}

/**
 * Run `dist/cli.mjs <args>` and sample its RSS until it exits.
 * Returns measured facts only — no verdicts.
 */
function runCli(args: readonly string[], options: RunCliOptions = {}): Promise<RunCliResult> {
  const { sampleMs = 20, timeoutMs = CHILD_TIMEOUT_MS } = options;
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

export { collectRssSamples, runCli };
