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

/**
 * Commands whose effect is invisible to the turn that is streaming right now.
 *
 * Membership means one thing only: the command either **reads** state and
 * prints it, or it **opens an overlay/external page** — it never changes the
 * session, the agent, the route, the working directory, the staged
 * attachments, or the workspace trust decision. Everything not listed here
 * queues (`handleSlashCommand`), so the change lands on an idle agent at a
 * clean turn boundary instead of mutating a turn that is mid-flight.
 *
 * Adding a command to this table is a correctness decision, not a
 * convenience: read its handler first and ask "does this change anything the
 * running turn can still observe?". When in doubt, leave it out — queueing
 * merely defers, applying mid-turn corrupts.
 */
const MID_TURN_NOW_COMMANDS: ReadonlySet<string> = new Set([
  // Pure reads: they print state and change nothing.
  'status',
  'session',
  'copy',
  'hotkeys',
  'debug',
  // Overlay panels and external pages: opening them does not touch the turn,
  // and confirming them only changes UI-local settings.
  'settings',
  'scoped-models',
  'config',
  'tree',
  'todo',
  'agents',
  'changelog',
  'bug',
  'share',
  // Session metadata actions (archive/restore/pin/unpin): picker opens immediately;
  // the actual mutation runs in runBusy and only touches session metadata in DB,
  // which the running turn never observes.
  'archive',
  'restore',
  'pin',
  'unpin',
  // Job management: independent of the running turn's session/agent.
  'ps',
  'stop',
  // Project trust: picker opens immediately; actual trust mutation is deferred
  // via enqueue to after the current turn (tools may check trust mid-stream).
  'trust',
  // RAM-only switches that steer the next turn, never the running one.
  'gndsp',
  // Model/effort selectors: open overlay immediately; the actual switch applies
  // at the next LLM request via the light-path `switchModel` (resume current
  // session → `agent.model.select()`), so the current streaming turn is unaffected.
  'model',
  'effort',
  // Session rename: input prompt + metadata mutation, turn doesn't observe.
  'rename',
  'name',
  // Import session: input prompt + creates new session, doesn't affect current.
  'import',
  // Goal DSP: submits prompt which queues behind running turn.
  'goaldsp',
  // Loop mode arms continuation for the NEXT turn; the running turn's own step
  // loop is DSH-owned and never reads this flag, so arming cannot alter it.
  'loop',
  // Vibe mode only changes the prompt the NEXT assembly renders — the current
  // turn's request header is already fixed, so arming cannot alter it.
  'vibe',
  // Reload: refreshes plugin packages; tools already resolved for current turn.
  'reload',
  // Auth: changes credentials for next turn's auth check.
  'login',
  'logout',
  // Explicit "stop everything now", issued on purpose while streaming.
  'quit',
]);

/**
 * Leading command name of `text` (without the slash, lower-cased), or
 * `undefined` when the line is not a slash command.
 */
function commandName(text: string): string | undefined {
  return /^\s*\/([^\s]+)/.exec(text)?.[1]?.toLowerCase();
}

/**
 * Whether a slash command may apply immediately while a turn streams.
 *
 * Deliberately name-based and allow-listed: unknown/native commands (`/plan`,
 * `/permission`, `/export`, …) fall through to `queue` by default. The old
 * hand-written regex let `/plan`, `/permission`, `/cd`, `/file`, `/model` and
 * `/effort <level>` mutate the live agent mid-turn, while read-only commands
 * like `/copy` and `/hotkeys` were queued for no reason — one regex could not
 * express the difference, so the table replaces it.
 */
export function canRunDuringTurn(text: string): boolean {
  const name = commandName(text);
  return name !== undefined && MID_TURN_NOW_COMMANDS.has(name);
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
