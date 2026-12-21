/**
 * Compact `git log`.
 *
 * Ported verbatim from `src/token-saver/rtk/filters/gitLog.js`. Three output
 * modes reach a model — default (commit headers with a full body),
 * `--oneline`, and `--graph` — and all three are handled here because the model
 * cannot tell the caller to re-run with different flags. What survives is the
 * information a model uses: sha, subject, author, date, and the diffstat line
 * that says how large the change was. What goes is commit-body prose, graph
 * decoration, and any embedded diff, none of which changes what the model can
 * conclude about the history.
 *
 * @module pi-extension/token-saver/filters/gitLog.js
 */

import { GIT_LOG_MAX_LINES } from '../constants.js';
import type { RtkFilter } from '../applyFilter.js';

interface GitLogState {
  out: string[];
  skipped: number;
  inCommit: boolean;
  subjectSeen: boolean;
  maxLines: number;
}

export function gitLog(text: string, maxLines = GIT_LOG_MAX_LINES): string {
  if (!text) return '';
  const input = String(text);
  const state = newGitLogState(maxLines);
  for (const raw of input.split('\n')) {
    processLine(state, raw.trimEnd(), raw.trimEnd().trim());
  }
  return finalizeGitLog(state, input);
}

function newGitLogState(maxLines: number): GitLogState {
  return { out: [], skipped: 0, inCommit: false, subjectSeen: false, maxLines };
}

function finalizeGitLog(state: GitLogState, input: string): string {
  if (state.skipped > 0) state.out.push(`... (${state.skipped} more lines)`);
  const result = state.out.join('\n');
  if (!result && input) return input;
  if (result.length > input.length) return input;
  return result;
}

function processLine(state: GitLogState, line: string, trimmed: string): void {
  if (isCommitHeader(trimmed)) {
    state.inCommit = true;
    state.subjectSeen = false;
    pushLine(state, line);
    return;
  }

  if (state.inCommit) {
    processCommitLine(state, trimmed);
    return;
  }

  processNonCommitLine(state, trimmed);
}

function isCommitHeader(trimmed: string): boolean {
  return (
    /^commit [0-9a-f]{7,40}$/i.test(trimmed) ||
    /^[*|/\\ ]+commit [0-9a-f]{7,40}/i.test(trimmed)
  );
}

function processCommitLine(state: GitLogState, trimmed: string): void {
  if (/^[*|/\\ ]*(Author|Date):/i.test(trimmed)) {
    pushLine(state, trimmed);
    return;
  }
  if (trimmed === '') return;
  if (!state.subjectSeen && /^[*|/\\ ]*    \S/.test(trimmed)) {
    pushLine(state, '  Subject: ' + trimmed);
    state.subjectSeen = true;
    return;
  }
  if (/^\d+ file\w* changed/.test(trimmed)) {
    pushLine(state, '  ' + trimmed);
    return;
  }
  if (trimmed.startsWith('diff --git ')) {
    pushLine(state, '  ... diff body omitted');
    return;
  }
}

function processNonCommitLine(state: GitLogState, trimmed: string): void {
  const graphMatch = trimmed.match(/^[*|/\\ ]+([0-9a-f]{7,40}\s+.+)/i);
  if (graphMatch) {
    pushLine(state, graphMatch[1]);
    return;
  }
  if (/^[0-9a-f]{7,40}\s+/.test(trimmed)) {
    pushLine(state, trimmed);
    return;
  }
  if (/^[*|/\\ ]+$/.test(trimmed) && /[*|/\\]/.test(trimmed)) {
    return;
  }
  pushLine(state, trimmed);
}

function pushLine(state: GitLogState, l: string): void {
  if (state.out.length < state.maxLines) {
    state.out.push(l);
    return;
  }
  state.skipped++;
}

(gitLog as RtkFilter).filterName = 'git-log';
