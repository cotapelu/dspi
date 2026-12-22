/**
 * Compact a unified diff for model consumption.
 *
 * Ported verbatim from `src/token-saver/rtk/filters/gitDiff.js`. A diff is the
 * one tool output whose *shape* is as informative as its content: which files
 * changed, how much each hunk moved, and what the changed lines say. The
 * line-by-line body of every hunk is what costs tokens, so this filter keeps
 * file names, hunk headers and a bounded window of each hunk, and replaces the
 * rest with an explicit count. The count matters — a model that cannot tell a
 * diff was truncated will reason as if it saw the whole change.
 *
 * @module pi-extension/token-saver/filters/gitDiff.js
 */

import { GIT_DIFF_HUNK_MAX_LINES } from '../constants.js';
import type { RtkFilter } from '../applyFilter.js';

// Default maximum lines for git diff output
const DEFAULT_GIT_DIFF_MAX_LINES = 500;

/** Mutable scan state carried across diff lines. */
interface DiffScan {
  result: string[];
  currentFile: string;
  added: number;
  removed: number;
  inHunk: boolean;
  hunkShown: number;
  hunkSkipped: number;
  wasTruncated: boolean;
}

function noteSkipped(scan: DiffScan): void {
  if (scan.hunkSkipped === 0) return;
  scan.result.push(`  ... (${scan.hunkSkipped} lines truncated)`);
  scan.wasTruncated = true;
  scan.hunkSkipped = 0;
}

function flushFileCounts(scan: DiffScan): void {
  if (scan.currentFile && (scan.added > 0 || scan.removed > 0)) {
    scan.result.push(`  +${scan.added} -${scan.removed}`);
  }
}

function startNewFile(scan: DiffScan, line: string): void {
  noteSkipped(scan);
  flushFileCounts(scan);
  // "diff --git a/x b/y" — take everything after the first " b/" so a path
  // that itself contains " b/" is not cut short.
  const parts = line.split(' b/');
  scan.currentFile = parts.length > 1 ? parts.slice(1).join(' b/') : 'unknown';
  scan.result.push(`\n${scan.currentFile}`);
  scan.added = 0;
  scan.removed = 0;
  scan.inHunk = false;
  scan.hunkShown = 0;
}

function startNewHunk(scan: DiffScan, line: string): void {
  noteSkipped(scan);
  scan.inHunk = true;
  scan.hunkShown = 0;
  scan.result.push(`  ${line}`);
}

/** Show one line of the current hunk while the per-hunk budget allows. */
function showHunkLine(scan: DiffScan, line: string): void {
  if (scan.hunkShown < GIT_DIFF_HUNK_MAX_LINES) {
    scan.result.push(`  ${line}`);
    scan.hunkShown += 1;
  } else {
    scan.hunkSkipped += 1;
  }
}

function scanHunkLine(scan: DiffScan, line: string): void {
  // `+++`/`---` are file headers, not content: counting them as changes
  // would inflate every file's +N -M and mislead the model about scale.
  if (line.startsWith('+') && !line.startsWith('+++')) {
    scan.added += 1;
    showHunkLine(scan, line);
  } else if (line.startsWith('-') && !line.startsWith('---')) {
    scan.removed += 1;
    showHunkLine(scan, line);
  } else if (scan.hunkShown < GIT_DIFF_HUNK_MAX_LINES && !line.startsWith('\\')) {
    // Context lines only make sense next to a shown change: a hunk whose
    // first 100 lines were all context would otherwise arrive as noise.
    if (scan.hunkShown > 0) {
      scan.result.push(`  ${line}`);
      scan.hunkShown += 1;
    }
  }
}

function scanLine(scan: DiffScan, line: string): void {
  if (line.startsWith('diff --git')) startNewFile(scan, line);
  else if (line.startsWith('@@')) startNewHunk(scan, line);
  else if (scan.inHunk) scanHunkLine(scan, line);
}

/**
 * @param diff - raw `git diff` output
 * @param maxLines - cap on output lines; the trailing marker is appended when
 *   the cap is hit, so the caller can tell a complete compaction from a
 *   truncated one.
 */
function newScan(): DiffScan {
  return {
    result: [],
    currentFile: '',
    added: 0,
    removed: 0,
    inHunk: false,
    hunkShown: 0,
    hunkSkipped: 0,
    wasTruncated: false,
  };
}

export function gitDiff(diff: string, maxLines = DEFAULT_GIT_DIFF_MAX_LINES): string {
  const scan = newScan();
  // The labeled break is what lets the cap stop mid-diff; the per-hunk flush
  // below still runs, so the last partial hunk reports its skipped lines.
  outer: for (const line of diff.split('\n')) {
    scanLine(scan, line);
    if (scan.result.length >= maxLines) {
      scan.result.push('\n... (more changes truncated)');
      scan.wasTruncated = true;
      break outer;
    }
  }
  noteSkipped(scan);
  flushFileCounts(scan);
  // Tell the model how to get the whole thing rather than letting it assume
  // the compacted diff is complete.
  if (scan.wasTruncated) scan.result.push('[full diff: rtk git diff --no-compact]');
  return scan.result.join('\n');
}

(gitDiff as RtkFilter).filterName = 'git-diff';
