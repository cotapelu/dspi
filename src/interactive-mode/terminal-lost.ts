/**
 * Terminal-loss detection.
 *
 * When the terminal goes away (SSH disconnect, terminal emulator closed,
 * tmux killed), reads/writes on stdio fail with these codes. Everything
 * else belongs to the regular error channel.
 */

export const DEAD_TERMINAL_ERROR_CODES: ReadonlySet<string> = new Set([
  'EIO', // I/O error
  'EPIPE', // broken pipe
  'ENOTCONN', // not connected
  'ENOTTY', // not a terminal
]);

/** 128 + 1: the conventional death-by-hangup code. */
export const TERMINAL_LOST_EXIT_CODE = 129;

/** Whether an error means the terminal itself is gone. */
export function isDeadTerminalError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;

  const code = (error as NodeJS.ErrnoException).code;
  if (code && DEAD_TERMINAL_ERROR_CODES.has(code)) return true;

  const message = (error as Error).message?.toLowerCase() ?? '';
  return (
    message.includes('eio') ||
    message.includes('epipe') ||
    message.includes('enotconn') ||
    message.includes('enotty') ||
    message.includes('input/output error') ||
    message.includes('broken pipe')
  );
}
