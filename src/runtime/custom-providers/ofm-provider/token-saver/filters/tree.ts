/**
 * Compact `tree` output.
 *
 * Ported verbatim from `src/token-saver/rtk/filters/tree.js`. The glyphs and
 * indentation *are* the information here — they show the nesting a model reasons
 * about — so almost nothing is dropped. What goes is the trailing "N
 * directories, M files" summary (whose counts the model can derive from the
 * listing itself) and blank padding. The line cap is a JS-only safeguard against
 * a tree of a build directory; the Rust original has none.
 *
 * @module pi-extension/token-saver/filters/tree.js
 */

import { TREE_MAX_LINES } from '../constants.js';
import type { RtkFilter } from '../applyFilter.js';

export function tree(input: string): string {
  const lines = input.split('\n');
  if (lines.length === 0) return input;

  const filtered = filterTreeLines(lines);
  const capped = capTreeLines(filtered);
  return capped.join('\n');
}

function filterTreeLines(lines: string[]): string[] {
  const filtered: string[] = [];
  for (const line of lines) {
    if (isSummaryLine(line)) continue;
    if (isLeadingBlank(line, filtered)) continue;
    filtered.push(line);
  }
  while (filtered.length > 0 && isBlank(filtered[filtered.length - 1])) {
    filtered.pop();
  }
  return filtered;
}

function isSummaryLine(line: string): boolean {
  return line.includes('director') && line.includes('file');
}

function isLeadingBlank(line: string, filtered: string[]): boolean {
  return line.trim() === '' && filtered.length === 0;
}

function isBlank(line: string): boolean {
  return line.trim() === '';
}

function capTreeLines(filtered: string[]): string[] {
  if (filtered.length <= TREE_MAX_LINES) return filtered;
  const cut = filtered.length - TREE_MAX_LINES;
  return [...filtered.slice(0, TREE_MAX_LINES), `... +${cut} more lines`];
}

(tree as RtkFilter).filterName = 'tree';
