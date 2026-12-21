/**
 * Compact `git status`, in both of its dialects.
 *
 * Ported verbatim from `src/token-saver/rtk/filters/gitStatus.js`. Porcelain
 * output (`--porcelain`, and what most agent tools run) is two status columns
 * plus a path, one line per file; long-form output is prose with
 * `modified:   path` sections. A model only needs the branch, the counts, and
 * enough of the path list to recognise its own work — not a hundred lines of
 * per-file ceremony. Both dialects are parsed here because the wire gives no
 * hint which one a tool used, and a porcelain-only parser silently reports
 * "clean" for long-form input (which is how a model concludes there is nothing
 * to commit while edits sit unstaged).
 *
 * @module pi-extension/token-saver/filters/gitStatus.js
 */

import { STATUS_MAX_FILES, STATUS_MAX_UNTRACKED } from '../constants.js';
import type { RtkFilter } from '../applyFilter.js';

interface GitStatus {
  branch: string;
  staged: string[];
  modified: string[];
  untracked: string[];
  conflicts: number;
}

type ParsedLine =
  | { kind: 'branch'; value: string }
  | { kind: 'untracked'; file: string }
  | { kind: 'staged'; file: string }
  | { kind: 'conflict' }
  | { kind: 'modified'; file: string }
  | { kind: 'ignore' };

export function gitStatus(input: string): string {
  const lines = input.split('\n');
  if (lines.length === 0 || (lines.length === 1 && !lines[0].trim())) {
    return 'Clean working tree';
  }

  const status = parseGitStatus(lines);
  return formatGitStatus(status);
}

function parseGitStatus(lines: string[]): GitStatus {
  const status: GitStatus = {
    branch: '',
    staged: [],
    modified: [],
    untracked: [],
    conflicts: 0,
  };

  for (const raw of lines) applyLine(status, raw);
  return status;
}

function applyLine(status: GitStatus, raw: string): void {
  if (!raw.trim()) return;
  const parsed = parseLine(raw);
  if (parsed.kind === 'branch') {
    status.branch = parsed.value;
  } else if (parsed.kind === 'untracked') {
    status.untracked.push(parsed.file);
  } else if (parsed.kind === 'staged') {
    status.staged.push(parsed.file);
  } else if (parsed.kind === 'conflict') {
    status.conflicts += 1;
  } else if (parsed.kind === 'modified') {
    status.modified.push(parsed.file);
  }
}

function parseLine(line: string): ParsedLine {
  const branch = extractBranch(line);
  if (branch !== undefined) return { kind: 'branch', value: branch };

  const porcelain = parsePorcelainLine(line);
  if (porcelain.kind !== 'ignore') return porcelain;

  const longForm = parseLongFormLine(line);
  if (longForm.kind !== 'ignore') return longForm;

  return { kind: 'ignore' };
}

function extractBranch(line: string): string | undefined {
  const longBranch = line.match(/^On branch (\S+)/);
  if (longBranch) return longBranch[1];
  if (line.startsWith('##')) return line.replace(/^##\s*/, '');
  return undefined;
}

function parsePorcelainLine(line: string): ParsedLine {
  if (line.length < 3 || !/^[ MADRCU?!][ MADRCU?!] /.test(line)) {
    return { kind: 'ignore' };
  }
  const x = line[0];
  const y = line[1];
  const file = line.slice(3);

  if (line.slice(0, 2) === '??') return { kind: 'untracked', file };
  if ('MADRC'.includes(x)) return { kind: 'staged', file };
  if (x === 'U') return { kind: 'conflict' };
  if (y === 'M' || y === 'D') return { kind: 'modified', file };
  return { kind: 'ignore' };
}

function parseLongFormLine(line: string): ParsedLine {
  const m = line.match(/^\s*(modified|new file|deleted|renamed|both modified):\s+(.+)$/);
  if (!m) return { kind: 'ignore' };
  const kind = m[1];
  const path = m[2].trim();
  if (kind === 'both modified') return { kind: 'conflict' };
  if (kind === 'modified' || kind === 'deleted') return { kind: 'modified', file: path };
  if (kind === 'new file' || kind === 'renamed') return { kind: 'staged', file: path };
  return { kind: 'ignore' };
}

function formatGitStatus(status: GitStatus): string {
  let out = '';
  if (status.branch) out += `* ${status.branch}\n`;
  out += formatCategory('+ Staged', status.staged, STATUS_MAX_FILES);
  out += formatCategory('~ Modified', status.modified, STATUS_MAX_FILES);
  out += formatCategory('? Untracked', status.untracked, STATUS_MAX_UNTRACKED);
  if (status.conflicts > 0) {
    out += `conflicts: ${status.conflicts} files\n`;
  }
  if (
    status.staged.length === 0 &&
    status.modified.length === 0 &&
    status.untracked.length === 0 &&
    status.conflicts === 0
  ) {
    out += 'clean — nothing to commit\n';
  }
  return out.replace(/\n+$/, '');
}

function formatCategory(label: string, files: string[], max: number): string {
  if (files.length === 0) return '';
  let out = `${label}: ${files.length} files\n`;
  for (const f of files.slice(0, max)) out += `   ${f}\n`;
  if (files.length > max) {
    out += `   ... +${files.length - max} more\n`;
  }
  return out;
}

(gitStatus as RtkFilter).filterName = 'git-status';
