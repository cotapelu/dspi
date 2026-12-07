import type { TUI } from '@earendil-works/pi-tui';
import { isDeadTerminalError, handleTerminalLost } from './terminal-lost.ts';

/**
 * Signal Handlers
 *
 * Registers handlers for various signals to ensure graceful shutdown.
 */

/**
 * Register signal handlers for graceful shutdown.
 * Returns a cleanup function to remove the handlers.
 */
export function registerSignalHandlers(ui: TUI): () => void {
  const signals = ['SIGTERM', 'SIGHUP'];
  if (process.platform === 'win32') {
    signals.push('SIGBREAK');
  }

  const handlers = new Map<string, () => void>();

  for (const signal of signals) {
    const handler = () => {
      // Just exit gracefully
      process.exit(0);
    };
    process.prependListener(signal, handler);
    handlers.set(signal, handler);
  }

  // Terminal error handlers (for terminal lost detection)
  const terminalErrorHandler = (error: Error) => {
    if (isDeadTerminalError(error)) {
      handleTerminalLost(ui, error);
    }
  };

  for (const stream of [process.stdin, process.stdout, process.stderr]) {
    stream.on('error', terminalErrorHandler);
  }

  // Uncaught exception handler
  const uncaughtExceptionHandler = (error: Error) => {
    console.error('Uncaught exception:', error);
    process.exit(1);
  };
  process.prependListener('uncaughtException', uncaughtExceptionHandler);

  // Unhandled rejection handler
  const unhandledRejectionHandler = (reason: unknown) => {
    const error = reason instanceof Error ? reason : new Error(String(reason));
    console.error('Unhandled rejection:', error);
    process.exit(1);
  };
  process.prependListener('unhandledRejection', unhandledRejectionHandler);

  // Return cleanup function
  return () => {
    for (const [signal, handler] of handlers) {
      process.removeListener(signal, handler);
    }
    for (const stream of [process.stdin, process.stdout, process.stderr]) {
      stream.removeListener('error', terminalErrorHandler);
    }
    process.removeListener('uncaughtException', uncaughtExceptionHandler);
    process.removeListener('unhandledRejection', unhandledRejectionHandler);
  };
}

/**
 * Enhanced Ctrl+Z (SIGTSTP) handler.
 * Keeps the event loop alive, ignores SIGINT while suspended,
 * restores on SIGCONT with program resume reporting.
 */
export function handleCtrlZEnhanced(ui: TUI): () => void {
  let suspended = false;

  const sigtstpHandler = () => {
    if (suspended) return;

    suspended = true;
    ui.stop(); // Restore terminal

    // Ignore SIGINT while suspended
    process.on('SIGINT', () => {});

    // Send SIGSTOP to self to actually suspend
    process.kill(process.pid, 'SIGSTOP');
  };

  const sigcontHandler = () => {
    if (!suspended) return;

    suspended = false;
    ui.start(); // Resume TUI

    // Report program resume via OSC 7577
    const { programResume } = require('./program-resume.ts');
    if (programResume && typeof programResume.reportAgain === 'function') {
      programResume.reportAgain();
    }
  };

  process.on('SIGTSTP', sigtstpHandler);
  process.on('SIGCONT', sigcontHandler);

  // Return cleanup function
  return () => {
    process.removeListener('SIGTSTP', sigtstpHandler);
    process.removeListener('SIGCONT', sigcontHandler);
  };
}
