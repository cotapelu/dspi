/**
 * Compact `grep -rn` output ("file:lineno:content").
 *
 * Ported verbatim from `src/token-saver/rtk/filters/grep.js`. The raw form
 * repeats the full path on every match, so a symbol found 40 times in one file
 * costs 40 path repetitions. This filter groups by file, keeps the first 10
 * matches per file with their line numbers, and says how many were dropped. A
 * model that sees "+30" knows the symbol is dense in that file and can read the
 * file; one shown all 40 lines learns nothing extra and pays for the paths.
 *
 * @module pi-extension/token-saver/filters/grep.js
 */

import { GREP_PER_FILE_MAX } from '../constants.js';
import { parseGrepOutput } from '../hitLine.js';
import type { RtkFilter } from '../applyFilter.js';

export function grep(input: string): string {
  const hits = parseGrepOutput(input);
  if (hits === null) return input;
  const byFile = groupHitsByFile(hits);
  const files = Array.from(byFile.keys()).sort();
  return buildGrepOutput(hits.length, files, byFile);
}

function groupHitsByFile(
  hits: Array<{ file: string; line: string; content: string }>
): Map<string, Array<[string, string]>> {
  const byFile = new Map<string, Array<[string, string]>>();
  for (const { file, line: lineNumStr, content } of hits) {
    if (!byFile.has(file)) byFile.set(file, []);
    byFile.get(file)!.push([lineNumStr, content]);
  }
  return byFile;
}

function buildGrepOutput(
  total: number,
  files: string[],
  byFile: Map<string, Array<[string, string]>>
): string {
  let out = `${total} matches in ${files.length}F:\n\n`;
  for (const file of files) {
    const matches = byFile.get(file)!;
    out += formatFileBlock(file, matches);
  }
  return out;
}

function formatFileBlock(file: string, matches: Array<[string, string]>): string {
  let out = `[file] ${file} (${matches.length}):\n`;
  const show = matches.slice(0, GREP_PER_FILE_MAX);
  for (const [lineNum, content] of show) {
    out += `  ${lineNum.padStart(4)}: ${content.trim()}\n`;
  }
  if (matches.length > GREP_PER_FILE_MAX) {
    out += `  +${matches.length - GREP_PER_FILE_MAX}\n`;
  }
  out += '\n';
  return out;
}

(grep as RtkFilter).filterName = 'grep';
