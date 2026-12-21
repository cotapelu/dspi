/**
 * Generic fallback compactor: collapse duplicate runs, cap the line count.
 *
 * Ported verbatim from `src/token-saver/rtk/filters/dedupLog.js`. This is what
 * runs when a blob matches no known tool shape. It assumes nothing about the
 * format — a log line repeated 500 times is 500 chances for the model to
 * misread it as progress, and one line plus "500 duplicate lines" carries the
 * same fact. A hard line cap keeps a runaway loop from filling the context.
 *
 * @module pi-extension/token-saver/filters/dedupLog.js
 */

import { DEDUP_LINE_MAX } from '../constants.js';
import type { RtkFilter } from '../applyFilter.js';

interface DedupState {
  prev: string | null;
  runCount: number;
  blankStreak: number;
}

function flushRun(out: string[], state: DedupState): void {
  if (state.prev !== null && state.runCount > 1) {
    out.push(`  ... (${state.runCount - 1} duplicate lines)`);
  }
}

function handleBlankLine(out: string[], state: DedupState): DedupState {
  if (state.blankStreak < 1) out.push('');
  flushRun(out, state);
  return { prev: null, runCount: 0, blankStreak: state.blankStreak + 1 };
}

function handleNonBlankLine(
  out: string[],
  line: string,
  state: DedupState,
  maxLines: number
): { state: DedupState; stop?: string } {
  state.blankStreak = 0;
  if (line === state.prev) {
    return { state: { ...state, runCount: state.runCount + 1 } };
  }
  flushRun(out, state);
  out.push(line);
  state = { prev: line, runCount: 1, blankStreak: 0 };
  if (out.length >= maxLines) {
    out.push(`... (truncated at ${maxLines} lines)`);
    return { state, stop: out.join('\n') };
  }
  return { state };
}

export function dedupLog(input: string): string {
  const lines = input.split('\n');
  const out: string[] = [];
  let state: DedupState = { prev: null, runCount: 0, blankStreak: 0 };

  for (const line of lines) {
    if (line.trim() === '') {
      state = handleBlankLine(out, state);
      continue;
    }
    const result = handleNonBlankLine(out, line, state, DEDUP_LINE_MAX);
    if (result.stop !== undefined) return result.stop;
    state = result.state;
  }
  flushRun(out, state);
  return out.join('\n');
}

(dedupLog as RtkFilter).filterName = 'dedup-log';
