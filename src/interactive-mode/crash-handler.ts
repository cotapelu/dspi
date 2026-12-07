import type { TUI } from '@earendil-works/pi-tui';

/**
 * Uncaught Exception Handler
 *
 * Handles uncaught exceptions and unhandled promise rejections,
 * gracefully shutting down the UI and recording the crash.
 */
export function setupUncaughtCrashHandler(ui: TUI): void {
  const handleCrash = (error: Error, type: 'uncaughtException' | 'unhandledRejection'): void => {
    // Stop the UI to restore terminal state
    ui.stop();

    // Log the error
    console.error(`${type}:`, error);

    // Exit with error code
    process.exit(1);
  };

  process.prependListener('uncaughtException', (error: Error) => {
    handleCrash(error, 'uncaughtException');
  });

  process.prependListener('unhandledRejection', (reason: unknown) => {
    const error = reason instanceof Error ? reason : new Error(String(reason));
    handleCrash(error, 'unhandledRejection');
  });
}
