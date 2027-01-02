/**
 * Tool detail rendering
 *
 * One engine for the tool details shown in approval prompts, expanded history
 * rows, and the live transcript: pretty-printed arguments, the tool result, and
 * contextual file diffs taken from the tool event metadata. Pure functions so
 * every consumer renders identically.
 */
import * as Diff from 'diff';
import { truncateToWidth, visibleWidth, wrapTextWithAnsi } from '@earendil-works/pi-tui';
import { dim, fg, gray, inverse, safeText } from './theme.ts';
import { MAX_DETAIL_CHARS, MAX_DETAIL_LINES, MAX_DIFF_CELLS } from '../utils/constants.ts';

const RAIL = '  ' + dim('│') + ' ';
const RAIL_WIDTH = visibleWidth(RAIL);

/** Tabs become this many spaces so every diff row keeps its column alignment. */
export const TAB_WIDTH = 3;

/**
 * Budget for intra-line (word-level) highlighting: a word diff costs
 * O(line length × edit distance), so very long lines and whole-file rewrites
 * degrade to plain +/- rows instead of stalling the render.
 */
export interface WordDiffLimits {
  /** Longest line, in characters, that still gets word-level highlighting. */
  maxLineChars: number;
  /** Intra-line highlights allowed in one rendered diff. */
  maxPairs: number;
}

export const WORD_DIFF_LIMITS: WordDiffLimits = { maxLineChars: 2_000, maxPairs: 200 };

export interface FileDiff {
  path: string;
  oldText: string | null;
  newText: string;
}

/** One line-level change, with the 1-based line number it occupies in its own file. */
export interface DiffChange {
  kind: 'same' | 'add' | 'del';
  text: string;
  line: number;
}

/** One word-level segment of a replaced line pair. */
export interface WordSegment {
  kind: 'same' | 'add' | 'del';
  value: string;
}

/**
 * Word segments for both sides of one replaced line pair. Concatenating the
 * non-`add` segments rebuilds the removed line, the non-`del` ones the added
 * line — modulo whitespace-only differences, which `Diff.diffWords` reports as
 * shared text taken from the new side.
 */
export interface LinePairSegments {
  removed: WordSegment[];
  added: WordSegment[];
}

/** A diff row ready to render: tab-normalized text, gutter number, optional word segments. */
export interface DiffRow {
  kind: 'same' | 'add' | 'del';
  text: string;
  line: number;
  words?: LinePairSegments;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFileDiff(value: unknown): value is FileDiff {
  if (!isRecord(value)) return false;
  return (
    typeof value['path'] === 'string' &&
    (value['oldText'] === null || typeof value['oldText'] === 'string') &&
    typeof value['newText'] === 'string'
  );
}

/** Tool result metadata may carry one contextual diff per applied hunk. */
export function readFileDiffs(meta: unknown): FileDiff[] | undefined {
  if (!isRecord(meta) || !Array.isArray(meta['diffs']) || meta['diffs'].length === 0)
    return undefined;
  const diffs = meta['diffs'].filter(isFileDiff);
  return diffs.length ? diffs : undefined;
}

/** Pretty-print tool arguments without throwing on partial or non-JSON input. */
export function prettyArguments(raw: string): string {
  const text = safeText(raw).trim();
  if (!text) return '(no arguments)';
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value === 'string') return value;
    return JSON.stringify(value, null, 2) ?? text;
  } catch {
    return text;
  }
}

function capText(value: string): string {
  let text = value;
  if (text.length > MAX_DETAIL_CHARS) {
    const omitted = text.length - MAX_DETAIL_CHARS;
    text =
      text.slice(0, MAX_DETAIL_CHARS) + `\n… ${omitted.toLocaleString('en-US')} characters omitted`;
  }
  const lines = text.replace(/\n+$/, '').split('\n');
  if (lines.length <= MAX_DETAIL_LINES) return text;
  const omitted = lines.length - MAX_DETAIL_LINES;
  return (
    lines.slice(0, MAX_DETAIL_LINES).join('\n') +
    `\n… ${omitted.toLocaleString('en-US')} lines omitted`
  );
}

function capLines(lines: string[], width: number): string[] {
  if (lines.length <= MAX_DETAIL_LINES) return lines;
  const omitted = lines.length - MAX_DETAIL_LINES;
  return [
    ...lines.slice(0, MAX_DETAIL_LINES),
    truncateToWidth(
      RAIL + dim(`… ${omitted.toLocaleString('en-US')} lines omitted`),
      Math.max(1, width)
    ),
  ];
}

function linesOf(value: string | null): string[] {
  if (value === null) return [];
  return value.length ? value.replace(/\n+$/, '').split('\n') : [''];
}

/** Tabs → spaces, so wrapping and the gutter agree on where a column starts. */
export function replaceTabs(text: string, width: number = TAB_WIDTH): string {
  return text.replace(/\t/g, ' '.repeat(width));
}

function lineChanges(before: string[], after: string[]): DiffChange[] {
  if (before.length * after.length > MAX_DIFF_CELLS)
    return [
      ...before.map((text, index): DiffChange => ({ kind: 'del', text, line: index + 1 })),
      ...after.map((text, index): DiffChange => ({ kind: 'add', text, line: index + 1 })),
    ];
  const stride = after.length + 1;
  const common = new Uint32Array((before.length + 1) * stride);
  for (let left = before.length - 1; left >= 0; left--) {
    for (let right = after.length - 1; right >= 0; right--) {
      common[left * stride + right] =
        before[left] === after[right]
          ? common[(left + 1) * stride + right + 1]! + 1
          : Math.max(common[(left + 1) * stride + right]!, common[left * stride + right + 1]!);
    }
  }
  const changes: DiffChange[] = [];
  let left = 0;
  let right = 0;
  while (left < before.length && right < after.length) {
    if (before[left] === after[right]) {
      changes.push({ kind: 'same', text: before[left]!, line: right + 1 });
      left++;
      right++;
    } else if (common[(left + 1) * stride + right]! >= common[left * stride + right + 1]!) {
      changes.push({ kind: 'del', text: before[left]!, line: left + 1 });
      left++;
    } else {
      changes.push({ kind: 'add', text: after[right]!, line: right + 1 });
      right++;
    }
  }
  while (left < before.length) {
    changes.push({ kind: 'del', text: before[left]!, line: left + 1 });
    left++;
  }
  while (right < after.length) {
    changes.push({ kind: 'add', text: after[right]!, line: right + 1 });
    right++;
  }
  return changes;
}

/**
 * Word-level diff of one changed line pair. Leading whitespace both lines share
 * is kept as plain text so indentation never reads as a change; `Diff.diffWords`
 * is whitespace-insensitive, so whitespace-only edits stay plain as well.
 */
export function wordSegments(oldLine: string, newLine: string): LinePairSegments {
  let indent = 0;
  while (
    indent < oldLine.length &&
    indent < newLine.length &&
    oldLine[indent] === newLine[indent] &&
    /\s/.test(oldLine[indent]!)
  )
    indent++;
  const shared = oldLine.slice(0, indent);
  const removed: WordSegment[] = shared ? [{ kind: 'same', value: shared }] : [];
  const added: WordSegment[] = shared ? [{ kind: 'same', value: shared }] : [];
  for (const part of Diff.diffWords(oldLine.slice(indent), newLine.slice(indent))) {
    if (part.removed) removed.push({ kind: 'del', value: part.value });
    else if (part.added) added.push({ kind: 'add', value: part.value });
    else {
      if (!part.value) continue;
      removed.push({ kind: 'same', value: part.value });
      added.push({ kind: 'same', value: part.value });
    }
  }
  return { removed, added };
}

/**
 * Turn the line-level change list into renderable rows: consecutive removed and
 * added lines of one region pair up positionally and carry word segments, so a
 * modified line highlights only the words that actually changed. Unpaired lines
 * (pure add, pure remove, or a region whose sides differ in length) stay plain.
 */
export function pairChanges(
  changes: readonly DiffChange[],
  limits: WordDiffLimits = WORD_DIFF_LIMITS
): DiffRow[] {
  const rows: DiffRow[] = [];
  let removed: DiffChange[] = [];
  let added: DiffChange[] = [];
  let budget = limits.maxPairs;
  const flush = (): void => {
    const paired = Math.min(removed.length, added.length);
    for (let index = 0; index < paired; index++) {
      const before = replaceTabs(removed[index]!.text);
      const after = replaceTabs(added[index]!.text);
      const affordable =
        budget > 0 && before.length <= limits.maxLineChars && after.length <= limits.maxLineChars;
      const words = affordable ? wordSegments(before, after) : undefined;
      if (words) budget -= 1;
      rows.push({ kind: 'del', text: before, line: removed[index]!.line, words });
      rows.push({ kind: 'add', text: after, line: added[index]!.line, words });
    }
    for (const change of removed.slice(paired))
      rows.push({ kind: 'del', text: replaceTabs(change.text), line: change.line });
    for (const change of added.slice(paired))
      rows.push({ kind: 'add', text: replaceTabs(change.text), line: change.line });
    removed = [];
    added = [];
  };
  for (const change of changes) {
    if (change.kind === 'same') {
      flush();
      rows.push({ kind: 'same', text: replaceTabs(change.text), line: change.line });
    } else if (change.kind === 'del') {
      // A removed line after an added one starts a new region: do not pair it
      // with a line it was never matched against.
      if (added.length > 0) flush();
      removed.push(change);
    } else {
      added.push(change);
    }
  }
  flush();
  return rows;
}

/** `-12` / `+ 7` gutter, right-aligned so every row of one diff shares a column. */
export function formatGutter(sign: string, lineNumber: number, digits: number): string {
  return `${sign}${String(lineNumber).padStart(Math.max(1, digits))} `;
}

/** Changed words read in inverse video; shared words stay plain. */
function emphasize(segments: readonly WordSegment[]): string {
  return segments.map((part) => (part.kind === 'same' ? part.value : inverse(part.value))).join('');
}

function wrappedPrefix(
  firstPrefix: string,
  continuationPrefix: string,
  text: string,
  width: number,
  style: (value: string) => string
): string[] {
  const contentWidth = Math.max(1, width - RAIL_WIDTH - visibleWidth(firstPrefix));
  const wrapped = wrapTextWithAnsi(text, contentWidth);
  const first = wrapped[0] ?? '';
  const lines = [truncateToWidth(RAIL + style(firstPrefix + first), Math.max(1, width))];
  for (const line of wrapped.slice(1))
    lines.push(truncateToWidth(RAIL + continuationPrefix + style(line), Math.max(1, width)));
  return lines;
}

export function detailLabel(label: string, width: number): string[] {
  return [truncateToWidth(RAIL + dim(safeText(label)), Math.max(1, width))];
}

export function detailText(
  text: string,
  width: number,
  style: (value: string) => string = (value) => value
): string[] {
  const contentWidth = Math.max(1, width - RAIL_WIDTH);
  return capLines(
    wrapTextWithAnsi(capText(safeText(text)), contentWidth).map((line) =>
      truncateToWidth(RAIL + style(line), Math.max(1, width))
    ),
    width
  );
}

export function detailDiff(diffs: readonly FileDiff[], width: number, showLabels = true): string[] {
  const lines: string[] = [];
  let currentPath: string | undefined;
  for (const diff of diffs) {
    if (showLabels && diff.path !== currentPath) {
      lines.push(...detailLabel(`Diff ${diff.path}`, width));
      currentPath = diff.path;
    }
    const before = linesOf(diff.oldText);
    const after = linesOf(diff.newText);
    const changes: DiffChange[] =
      diff.oldText === null
        ? after.map((text, index): DiffChange => ({ kind: 'add', text, line: index + 1 }))
        : lineChanges(before, after);
    // Past the LCS budget the line matches are a guess, so do not highlight
    // words between lines that were never matched.
    const coarse = diff.oldText !== null && before.length * after.length > MAX_DIFF_CELLS;
    const rows = pairChanges(
      changes,
      coarse ? { ...WORD_DIFF_LIMITS, maxPairs: 0 } : WORD_DIFF_LIMITS
    );
    const digits = rows.reduce((widest, row) => Math.max(widest, String(row.line).length), 1);
    for (const row of rows) lines.push(...diffRowLines(row, digits, width));
  }
  return capLines(lines, width);
}

function diffRowLines(row: DiffRow, digits: number, width: number): string[] {
  const sign = row.kind === 'add' ? '+' : row.kind === 'del' ? '-' : ' ';
  const gutter = formatGutter(sign, row.line, digits);
  const segments =
    row.kind === 'del' ? row.words?.removed : row.kind === 'add' ? row.words?.added : undefined;
  const content = segments ? emphasize(segments) : row.text;
  const color =
    row.kind === 'add' ? fg['toolDiffAdded']! : row.kind === 'del' ? fg['toolDiffRemoved']! : dim;
  return wrappedPrefix(gutter, ' '.repeat(gutter.length), content, width, color);
}

/**
 * Renderable detail lines for one tool call: arguments, result, and any file
 * diffs. Consumers hide this behind an expand toggle.
 */
export function toolDetails(
  argumentsText: string | undefined,
  resultText: string | undefined,
  meta: unknown,
  width: number
): string[] {
  const lines: string[] = [];
  if (argumentsText !== undefined) {
    lines.push(...detailLabel('Arguments', width));
    lines.push(...detailText(prettyArguments(argumentsText), width, gray));
  }
  const diffs = readFileDiffs(meta);
  if (resultText !== undefined) {
    lines.push(...detailLabel('Result', width));
    lines.push(
      ...detailText(
        resultText.trim() ? resultText : '(no output)',
        width,
        resultText.trim() ? (value) => value : gray
      )
    );
  }
  if (diffs) lines.push(...detailDiff(diffs, width));
  return capLines(lines, width);
}
