import { homedir } from "node:os";
import type { Runtime } from "../runtime/runtime.ts";
import type { SessionRecord } from "./components/session-selector-search.ts";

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
    return runtime.session?.id ?? "";
  } catch {
    return "";
  }
}
export function safeLeafId(runtime: Runtime): string {
  try {
    return String(runtime.session?.seq ?? 0);
  } catch {
    return "0";
  }
}

/** Map DSH session records onto the selector's view model. */
export function toSessionRecords(
  records: Awaited<ReturnType<Runtime["sessions"]>>,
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
  if (streamed || finalResponse.trim() === "") return false;
  return finalResponse !== lastAssistant;
}

export function canRunDuringTurn(text: string) {
  return (
    /^\/plan(?:\s+off)?$/.test(text.trim()) ||
    /^\/(?:status|session|ps|stop|effort|permission|cd|file|quit|model)(?:\s|$)/.test(text.trim())
  );
}

export function shouldQueueDuringTurn(text: string) {
  return Boolean(text.trim()) && !/^\s*\//.test(text) && !canRunDuringTurn(text);
}

/** Shorten home directory to ~ */
export function shortenHome(path: string): string {
  const home = homedir();
  if (path === home) return "~";
  const prefix = home.endsWith("/") ? home : `${home}/`;
  return path.startsWith(prefix) ? `~${path.slice(home.length)}` : path;
}

/** Display directory for footer/status (shortened home) */
export function displayDirectory(path: string): string {
  const home = homedir();
  if (path === home) return "~";
  const prefix = home.endsWith("/") ? home : `${home}/`;
  return path.startsWith(prefix) ? `~${path.slice(home.length)}` : path;
}
