/**
 * Shared RSS helpers for the profiling scripts in `scripts/`.
 *
 * Kept separate from the scripts that spawn children so the parsing and
 * formatting — the parts that decide what a number *means* — can be unit
 * tested without a live process.
 */

import { readFileSync } from 'node:fs';

/**
 * Extract VmRSS in bytes from the text of `/proc/<pid>/status`.
 *
 * Returns undefined when the sample cannot be trusted: no VmRSS line, a
 * malformed one, or a value that is not a positive integer. Callers must treat
 * `undefined` as "no sample", never as zero — conflating the two is how the old
 * scripts ended up reporting `-Infinity MB` as a peak.
 */
export function parseProcRssBytes(statusText: string): number | undefined {
  const match = /^VmRSS:\s+(\d+)\s+kB$/m.exec(statusText);
  if (match === null) return undefined;
  const kib = Number(match[1]);
  if (!Number.isInteger(kib) || kib <= 0) return undefined;
  return kib * 1024;
}

/**
 * Reduce raw RSS samples to peak/mean.
 *
 * An empty sample list yields `undefined` for both fields rather than 0 or
 * `Infinity` — a run that produced no readable sample has no peak, and the
 * previous revision of the profilers reported `Math.max()` over zero samples as
 * `-Infinity MB`.
 */
export function summarizeSamples(samples: readonly number[]): {
  peakBytes: number | undefined;
  meanBytes: number | undefined;
} {
  if (samples.length === 0) return { peakBytes: undefined, meanBytes: undefined };
  const total = samples.reduce((sum, value) => sum + value, 0);
  return { peakBytes: Math.max(...samples), meanBytes: total / samples.length };
}

/** Human-readable byte count. `undefined` renders as `n/a`, not `NaN`. */
export function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined || !Number.isFinite(bytes)) return 'n/a';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/**
 * Current RSS of a live pid, or `undefined` once it is gone or unreadable.
 * Linux-only by construction; callers check the platform up front.
 */
export function readChildRssBytes(pid: number | undefined): number | undefined {
  if (pid === undefined) return undefined;
  try {
    return parseProcRssBytes(readFileSync(`/proc/${pid}/status`, 'utf8'));
  } catch {
    return undefined;
  }
}

/** Platform guard shared by both profilers: refuse rather than invent numbers. */
export function procStatusSupported(): boolean {
  return process.platform === 'linux';
}
