/**
 * ANSI escape sequence utilities.
 *
 * `stripAnsi` is now a thin re-export of pi-tui's `stripTerminalSequences`,
 * which is a full state machine covering CSI, OSC, DCS and friends (not just
 * the CSI subset our old regex caught). Bash output in particular carries OSC
 * 8 hyperlinks and OSC 133 semantic zones that the regex silently mangled.
 */
import { stripTerminalSequences } from '@earendil-works/pi-tui';

export function stripAnsi(text: string): string {
  return stripTerminalSequences(text);
}

/**
 * Strip ANSI escape sequences from a string, but preserve SGR (color) codes.
 * Useful for passing styled text to components that handle their own styling.
 */
export function stripAnsiExceptSgr(text: string): string {
  // Match all ANSI sequences except SGR (which end with 'm')
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u001b\u009b][[\]()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[^m]/g, '');
}
