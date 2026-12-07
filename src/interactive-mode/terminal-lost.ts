import type { TUI } from '@earendil-works/pi-tui';

/**
 * Terminal Lost Handler
 *
 * Detects when the terminal has been lost (e.g., SSH disconnect,
 * terminal emulator closed) and handles it gracefully.
 */

// Error codes that indicate a dead terminal
export const DEAD_TERMINAL_ERROR_CODES = new Set([
  'EIO', // I/O error
  'EPIPE', // Broken pipe
  'ENOTCONN', // Not connected
  'ENOTTY', // Not a terminal
]);

// Timeout before forced exit after terminal loss
export const TERMINAL_LOST_EXIT_TIMEOUT_MS = 5000;

/**
 * Check if an error indicates a dead terminal.
 */
export function isDeadTerminalError(error: Error): boolean {
  if (!error || typeof error !== 'object') return false;

  // Check for error code
  const code = (error as NodeJS.ErrnoException).code;
  if (code && DEAD_TERMINAL_ERROR_CODES.has(code)) {
    return true;
  }

  // Check for common terminal loss messages
  const message = error.message?.toLowerCase() ?? '';
  return (
    message.includes('eio') ||
    message.includes('epipe') ||
    message.includes('enotconn') ||
    message.includes('enotty') ||
    message.includes('input/output error') ||
    message.includes('broken pipe')
  );
}

/**
 * Handle terminal lost - record crash, kill children, dispose runtime, exit.
 */
export function handleTerminalLost(ui: TUI, error: Error): void {
  // Stop UI to restore terminal
  ui.stop();

  // Exit with signal-like code (128 + SIGTERM = 143, but we use 129 for terminal loss)
  console.error('Terminal lost:', error.message);
  process.exit(129);
}

/**
 * Set up terminal lost handlers on stdin, stdout, stderr.
 */
export function setupTerminalLostHandler(ui: TUI): void {
  const handler = (error: Error) => {
    if (!isDeadTerminalError(error)) return;
    handleTerminalLost(ui, error);
  };

  for (const stream of [process.stdin, process.stdout, process.stderr]) {
    stream.on('error', handler);
  }
}
