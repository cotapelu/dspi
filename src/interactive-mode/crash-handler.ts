/**
 * Crash & terminal-loss recovery.
 *
 * One install call registers the nets that keep a crash from leaving the
 * user's terminal in raw mode: uncaught exceptions, unhandled rejections, and
 * stdio stream errors that mean the terminal itself is gone (SSH dropped,
 * terminal emulator closed, tmux killed).
 *
 * Graceful quits (SIGINT/SIGTERM → stop()) are NOT handled here — those keep
 * their existing path in ui.ts so in-flight writes can flush. This module is
 * for the cases where the process is about to die anyway.
 *
 * Exit codes: 1 for crashes, 129 for terminal loss (128 + SIGHUP).
 */

import type { TUI } from '@earendil-works/pi-tui';
import { isDeadTerminalError } from './terminal-lost.ts';
import { TERMINAL_LOST_EXIT_CODE } from '../utils/constants.ts';

export interface CrashHandlerOptions {
  tui: TUI;
  /** Injectable for tests; defaults to process.exit. */
  exit?: (code: number) => void;
  /** Injectable for tests; defaults to console.error. */
  log?: (...args: unknown[]) => void;
  /** Streams to watch for terminal-loss errors. Defaults to process stdio. */
  streams?: readonly NodeJS.ReadStream[] | readonly NodeJS.WriteStream[];
}

/** Install the crash handlers. Returns an uninstaller (used by tests). */
export function installCrashHandlers(options: CrashHandlerOptions): () => void {
  const { tui } = options;
  const exit = options.exit ?? ((code: number) => process.exit(code));
  const log = options.log ?? ((...args: unknown[]) => console.error(...args));
  const streams = options.streams ?? ([process.stdin, process.stdout, process.stderr] as const);

  let stopping = false;
  const shutdown = (code: number): void => {
    if (stopping) return; // first crash wins; later ones must not re-enter
    stopping = true;
    try {
      tui.stop(); // restore cooked mode / alt screen — must be synchronous
    } catch {
      // tui.stop() throwing must not prevent the exit
    }
    exit(code);
  };

  const onUncaughtException = (error: Error): void => {
    log('dspi: uncaught exception:', error);
    shutdown(1);
  };
  const onUnhandledRejection = (reason: unknown): void => {
    log('dspi: unhandled rejection:', reason);
    shutdown(1);
  };

  // A stream error is only ours to handle when it means the terminal is gone.
  // EPIPE to a piped stdout, for example, is the reader going away — bash
  // pipelines rely on the process dying quietly rather than dumping a trace.
  const streamHandlers = streams.map((stream) => watchStream(stream, log, shutdown));

  process.prependListener('uncaughtException', onUncaughtException);
  process.prependListener('unhandledRejection', onUnhandledRejection);

  return () => {
    process.removeListener('uncaughtException', onUncaughtException);
    process.removeListener('unhandledRejection', onUnhandledRejection);
    for (const [stream, handler] of streamHandlers) {
      (stream as NodeJS.EventEmitter).removeListener('error', handler);
    }
  };
}

function watchStream(
  stream: NodeJS.ReadStream | NodeJS.WriteStream,
  log: (...args: unknown[]) => void,
  shutdown: (code: number) => void
): readonly [NodeJS.ReadStream | NodeJS.WriteStream, (error: NodeJS.ErrnoException) => void] {
  const handler = (error: NodeJS.ErrnoException): void => {
    if (!isDeadTerminalError(error)) return;
    log(`dspi: terminal lost (${error.code ?? error.message})`);
    shutdown(TERMINAL_LOST_EXIT_CODE);
  };
  stream.on('error', handler);
  return [stream, handler] as const;
}
