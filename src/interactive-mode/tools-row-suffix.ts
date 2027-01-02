/**
 * Tool row suffix builders — the per-tool one-line suffixes (range, counts,
 * previews, exit codes) extracted from ToolRow. Pure functions over the
 * result meta; the row owns caching and passing parsed args in.
 */

import { fg } from './theme.ts';
import { formatBytes } from './tools-helpers.ts';

/** The read row's suffix: range, truncation, and byte size. */
export function suffixForRead(metaObj: unknown, text: string): string {
  const m = metaObj as {
    totalLines?: number;
    offset?: number;
    lines?: Array<{ number: number; text: string }>;
    truncated?: boolean;
  };
  let suffix = '';
  if (
    m &&
    typeof m.totalLines === 'number' &&
    m.offset !== undefined &&
    m.lines &&
    Array.isArray(m.lines)
  ) {
    const end = m.offset + m.lines.length - 1;
    suffix += ` ${m.offset}-${end}/${m.totalLines}`;
  }
  const truncated =
    m?.truncated === true ||
    (m &&
      typeof m.totalLines === 'number' &&
      m.lines &&
      Array.isArray(m.lines) &&
      m.lines.length < m.totalLines);
  if (truncated) suffix += ` ${fg['warning']!('[trunc]')}`;
  if (typeof text === 'string' && text.length > 0) suffix += ` ${formatBytes(text.length)}`;
  return suffix;
}

/** The write row's suffix: create/update and byte size. */
export function suffixForWrite(metaObj: unknown, text: string): string {
  const m = metaObj as {
    operation?: 'create' | 'update';
    path?: string;
    before?: string | null;
    after?: string;
  };
  const op = m?.operation === 'create' ? 'CREATE' : 'UPDATE';
  let suffix = ` [${op}]`;
  if (typeof text === 'string') suffix += ` ${formatBytes(text.length)}`;
  return suffix;
}

/** The edit row's suffix: the mode, and the added/removed line counts. */
export function suffixForEdit(metaObj: unknown, args: Record<string, unknown> | undefined): string {
  const m = metaObj as
    | { diffs?: { path?: string; oldText?: string | null; newText?: string }[] }
    | undefined;
  const count = m?.diffs && Array.isArray(m.diffs) ? m.diffs.length : 1;
  const mode = args?.['replace_all'] === true ? 'all' : `1/${count}`;
  const added =
    m?.diffs?.reduce(
      (sum: number, d: { path?: string; oldText?: string | null; newText?: string }) =>
        sum + (d.newText?.split('\n').length || 0) - (d.oldText?.split('\n').length || 0),
      0
    ) || 0;
  const removed =
    m?.diffs?.reduce(
      (sum: number, d: { path?: string; oldText?: string | null; newText?: string }) =>
        sum + (d.oldText?.split('\n').length || 0) - (d.newText?.split('\n').length || 0),
      0
    ) || 0;
  let suffix = ` ${mode}`;
  if (added || removed) suffix += ` +${added}/-${removed}`;
  return suffix;
}

/** The grep row's suffix: match/file counts, the first preview, truncation. */
export function suffixForGrep(metaObj: unknown): string {
  const m = metaObj as
    | {
        items?: { path: string; lineNumber: number; line: string; lines?: string }[];
        truncated?: boolean;
      }
    | undefined;
  const matches = m?.items
    ? m.items.reduce(
        (sum: number, f: { path: string; lineNumber: number; line: string; lines?: string }) => {
          const lines: unknown = f.lines;
          return sum + (typeof lines === 'string' ? 1 : Array.isArray(lines) ? lines.length : 0);
        },
        0
      )
    : 0;
  const files = m?.items?.length || 0;
  let suffix = ` ${matches}/${files}`;
  // First match preview
  if (m?.items?.[0]) {
    const first = m.items[0];
    const lineText = typeof first.lines === 'string' ? first.lines : first.lines?.[0];
    if (lineText) suffix += ` L${first.lineNumber}:${lineText.slice(0, 40)}`;
  }
  if (m?.truncated) suffix += ` ${fg['warning']!('[trunc]')}`;
  return suffix;
}

/** The bash row's suffix: exit code and the first output line. */
export function suffixForBash(metaObj: unknown, text: string): string {
  const m = metaObj as { exitCode?: number } | undefined;
  const exitCode = m?.exitCode ?? 0;
  let suffix = ` [${exitCode}]`;
  if (typeof text === 'string' && text.length > 0) {
    const firstLine = text.trim().split('\n')[0]!.slice(0, 50);
    suffix += ` L1:"${firstLine}"`;
  }
  return suffix;
}
