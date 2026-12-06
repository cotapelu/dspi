import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import type { Runtime } from '../runtime/runtime.ts';
import type { SessionRecord } from './components/session-selector-search.ts';

/**
 * The Runtime handed to the TUI before the deferred plugins load is a proxy that
 * throws on any access. These helpers let the footer render an empty bar during
 * that window instead of failing the first paint.
 */
export function safeRead<T>(runtime: Runtime, read: () => T): T | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}
export function safeSessionId(runtime: Runtime): string {
  try {
    return runtime.session?.id ?? '';
  } catch {
    return '';
  }
}
export function safeLeafId(runtime: Runtime): string {
  try {
    return String(runtime.session?.seq ?? 0);
  } catch {
    return '0';
  }
}

/** Map DSH session records onto the selector's view model. */
export function toSessionRecords(
  records: Awaited<ReturnType<Runtime['sessions']>>,
  currentDirectory: string,
): SessionRecord[] {
  return records.map((record) => ({
    id: record.id,
    title: record.title,
    directory: record.directory ?? currentDirectory,
    archived: record.archived,
    pinned: record.pinned,
    modified: record.modified,
    messageCount: record.messageCount,
  }));
}

/**
 * Whether a finished run's answer still needs its own transcript row.
 */
export function answerNeedsNotice(options: {
  streamed: boolean;
  finalResponse: string;
  /** The answer already announced for this same text, if any. */
  lastAssistant?: string;
}): boolean {
  const { streamed, finalResponse, lastAssistant } = options;
  if (streamed || finalResponse.trim() === '') return false;
  return finalResponse !== lastAssistant;
}

export function canRunDuringTurn(text: string) {
  return (
    /^\/plan(?:\s+off)?$/.test(text.trim()) ||
    // Two groups:
    //  - commands that only inspect or steer the live turn (`status`, `effort`,
    //    `model`, `file`, `cd`, `permission`, `ps`, `stop`, `quit`);
    //  - commands that only open an overlay panel or an external page
    //    (`settings`, `scoped-models`, `changelog`, `trust`, `tree`, `config`,
    //    `bug`, `share`) — they never touch the running session, so opening them
    //    mid-turn is exactly the "act now" case the pickers already support.
    /^\/(?:status|session|ps|stop|effort|permission|cd|file|quit|model|settings|scoped-models|changelog|trust|tree|config|bug|share|gndsp)(?:\s|$)/.test(
      text.trim(),
    )
  );
}

/**
 * Whether `text` should be queued instead of applied while a turn runs.
 *
 * Slash commands used to be excluded (and therefore refused mid-turn); they now
 * queue like a plain prompt, so the only thing that decides is whether the
 * command can apply right now.
 */
export function shouldQueueDuringTurn(text: string) {
  return Boolean(text.trim()) && !canRunDuringTurn(text);
}

/** Whether the submitted line is a slash command (leading `/` after trimming). */
export function isSlashCommand(text: string): boolean {
  return /^\s*\//.test(text);
}

/**
 * First readable, non-empty text among absolute `candidateFiles`, in priority
 * order, or `undefined` when none yield content. Unreadable or empty
 * candidates fall through to the next one, so a missing goal file degrades to
 * the caller's fallback instead of throwing.
 */
export function readFirstReadable(candidateFiles: readonly string[]): string | undefined {
  for (const file of candidateFiles) {
    try {
      const text = readFileSync(file, 'utf8').trim();
      if (text) return text;
    } catch {
      // Unreadable or missing — fall through to the next candidate.
    }
  }
  return undefined;
}

/** Shorten home directory to `~`, leaving every other prefix untouched. */
export function shortenHome(path: string): string {
  const home = homedir();
  if (path === home) return '~';
  const prefix = home.endsWith('/') ? home : `${home}/`;
  return path.startsWith(prefix) ? `~${path.slice(home.length)}` : path;
}

/**
 * Display form of a directory for the footer and status rows.
 *
 * This was a byte-for-byte copy of {@link shortenHome}; it now delegates so the
 * two can never drift apart. The name stays because callers (and the audit's
 * "no deletion" rule) reference `displayDirectory` directly.
 */
export function displayDirectory(path: string): string {
  return shortenHome(path);
}
