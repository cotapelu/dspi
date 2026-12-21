/**
 * Compact `find` output: one path per line, grouped by directory.
 *
 * Ported verbatim from `src/token-saver/rtk/filters/find.js`. A find result is a
 * path list, and a path list's information is "how many files, and where" — the
 * repeated parent directory on every line is the cost. Grouping by directory
 * with basenames keeps the shape of the tree (which is what a model reasons over
 * when deciding where to look) while dropping the repetition. Per-directory and
 * total-directory caps bound a runaway tree.
 *
 * @module pi-extension/token-saver/filters/find.js
 */

import { FIND_PER_DIR_MAX, FIND_TOTAL_DIR_MAX } from '../constants.js';
import type { RtkFilter } from '../applyFilter.js';

export function find(input: string): string {
  const lines = input.split('\n').filter((l) => l.trim());
  if (lines.length === 0) return input;
  const byDir = groupPathsByDir(lines);
  const dirs = Array.from(byDir.keys()).sort();
  return buildFindOutput(lines.length, dirs, byDir);
}

function groupPathsByDir(lines: string[]): Map<string, string[]> {
  const byDir = new Map<string, string[]>();
  for (const path of lines) {
    const lastSep = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
    let dir: string;
    let basename: string;
    if (lastSep === -1) {
      dir = '.';
      basename = path;
    } else {
      dir = path.slice(0, lastSep) || '/';
      basename = path.slice(lastSep + 1);
    }
    if (!byDir.has(dir)) byDir.set(dir, []);
    byDir.get(dir)!.push(basename);
  }
  return byDir;
}

function buildFindOutput(totalFiles: number, dirs: string[], byDir: Map<string, string[]>): string {
  let out = `${totalFiles} files in ${dirs.length} dirs:\n\n`;
  const showDirs = dirs.slice(0, FIND_TOTAL_DIR_MAX);
  for (const dir of showDirs) {
    out += formatDirBlock(dir, byDir.get(dir)!);
  }
  if (dirs.length > FIND_TOTAL_DIR_MAX) {
    out += `\n+${dirs.length - FIND_TOTAL_DIR_MAX} more dirs\n`;
  }
  return out;
}

function formatDirBlock(dir: string, files: string[]): string {
  const dirLabel = dir.replace(/\\/g, '/');
  let out = `${dirLabel}/  (${files.length})\n`;
  const showFiles = files.slice(0, FIND_PER_DIR_MAX);
  for (const f of showFiles) out += `  ${f}\n`;
  if (files.length > FIND_PER_DIR_MAX) {
    out += `  +${files.length - FIND_PER_DIR_MAX}\n`;
  }
  return out;
}

(find as RtkFilter).filterName = 'find';
