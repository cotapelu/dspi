import { appendFileSync, createWriteStream, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { format } from 'node:util';
import { getLogOutput, setLogOutput } from '../utils/logger.js';

type ConsoleMethod = 'debug' | 'log' | 'info' | 'warn' | 'error';

/**
 * Keep every diagnostic writer off the alternate screen.
 *
 * The TUI owns the terminal while it is open, so a raw `console.warn` or
 * `console.error` from a provider plugin is painted on top of the chat and
 * the composer. Two writers have to be redirected, not one: the console
 * methods, and the structured logger (see {@link captureLogger}), which does
 * not go through the console at all.
 *
 * @param logFile - file that receives the captured console lines.
 * @returns a function that restores the original console methods and logger.
 */
export function captureConsole(logFile: string) {
  const original = {
    debug: console.debug,
    log: console.log,
    info: console.info,
    warn: console.warn,
    error: console.error,
  };
  let ready = false;
  const write = (method: ConsoleMethod, args: unknown[]) => {
    if (!ready) {
      try {
        mkdirSync(dirname(logFile), { recursive: true, mode: 0o700 });
        ready = true;
      } catch {
        return;
      }
    }
    try {
      appendFileSync(
        logFile,
        `${new Date().toISOString()} ${method.toUpperCase()} ${format(...args)}\n`,
        {
          mode: 0o600,
        },
      );
    } catch {
      // Never print over the TUI when the log itself is unavailable.
    }
  };
  for (const method of ['debug', 'log', 'info', 'warn', 'error'] as const)
    console[method] = (...args: unknown[]) => write(method, args);

  // The app's own logger does not go through the console, so patching the
  // console alone leaves a second writer on the terminal — see `captureLogger`.
  const restoreLogger = captureLogger(logFile);

  return () => {
    console.debug = original.debug;
    console.log = original.log;
    console.info = original.info;
    console.warn = original.warn;
    console.error = original.error;
    restoreLogger();
  };
}

/**
 * Route the structured logger to the same file, for the lifetime of the screen.
 *
 * `captureConsole` patches `console.*`, which is where *plugin* diagnostics go.
 * The app's own logger writes elsewhere: `src/utils/logger.ts` defaults its
 * destination to `process.stdout` and nothing calls `setLogOutput`, so every
 * `logger.info` from a turn — turn start, turn end, turn error, and every retry
 * `withRetry` reports — is written straight to the terminal the TUI owns.
 *
 * What the user sees is a one-line JSON blob carrying `"timestamp":…` painted
 * over the composer at the moment it is written, then wiped by the next render
 * pass, so it reads as a timestamp flashing in the input box for the duration
 * of a turn and vanishing when the turn ends.
 *
 * The destination is restored — and the file closed — by the disposer, so a
 * non-interactive run (which never captures) keeps logging to stdout.
 */
function captureLogger(logFile: string): () => void {
  const previous = getLogOutput();
  try {
    // Eager rather than lazy: a WriteStream opened against a missing directory
    // fails with ENOENT and would silently log nowhere for the whole session.
    mkdirSync(dirname(logFile), { recursive: true, mode: 0o700 });
  } catch {
    // No usable directory: keep the previous destination instead of dropping
    // every line for the session.
    return () => {};
  }
  const stream = createWriteStream(logFile, { flags: 'a', mode: 0o600 });
  // A full disk, or a handle closed underneath us, must not surface as an
  // unhandled 'error' event on the process: the logger's call sites are deep in
  // a streaming turn and have nothing to catch it with.
  stream.on('error', () => {});
  setLogOutput(stream);
  let restored = false;
  return () => {
    if (restored) return;
    restored = true;
    setLogOutput(previous);
    stream.end();
  };
}
