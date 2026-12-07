/**
 * Program Status (OSC 7501)
 *
 * Reports the session's state to terminals that support the Program Status
 * protocol: idle, working, blocked (waiting for permission/question/auth),
 * done, or error. pi-tui owns the encoding; this module owns when to report.
 */

import { formatProgramStatus, type ProgramStatus } from '@earendil-works/pi-tui';
import type { TUI } from '@earendil-works/pi-tui';

const APP = 'lazydsh';

/** No-op on terminals without status support: writes are plain text writes. */
export class ProgramStatusReporter {
  private last: ProgramStatus['state'] | undefined;

  private readonly tui: TUI;

  constructor(tui: TUI) {
    this.tui = tui;
  }

  private emit(status: ProgramStatus): void {
    if (status.state === this.last) return;
    this.last = status.state;
    try {
      this.tui.terminal.write(formatProgramStatus({ app: APP, ...status }));
    } catch {
      // A terminal that rejects the sequence must not break the UI.
    }
  }

  /** Report a status directly. */
  report(status: ProgramStatus): void {
    this.emit(status);
  }

  /** Report the last status again. */
  reportAgain(): void {
    if (this.last) {
      this.emit({ state: this.last });
    }
  }

  idle(message?: string): void {
    this.emit({ state: 'idle', ...(message === undefined ? {} : { message }) });
  }

  working(message = 'Working'): void {
    this.emit({ state: 'working', message });
  }

  /** Set blocked state with source and blocked info. */
  setBlocked(
    _source: string,
    blocked: { kind: 'permission' | 'question' | 'auth'; message: string } | undefined,
  ): void {
    if (blocked) {
      this.emit({ state: 'blocked', kind: blocked.kind, message: blocked.message });
    } else {
      this.idle();
    }
  }

  /** Alias for setBlocked for compatibility. */
  blocked(kind: 'permission' | 'question' | 'auth', message: string): void {
    this.emit({ state: 'blocked', kind, message });
  }

  done(message?: string): void {
    this.emit({ state: 'done', ...(message === undefined ? {} : { message }) });
  }

  error(message: string): void {
    this.emit({ state: 'error', message });
  }

  /** Clear the status line. */
  clear(): void {
    this.last = undefined;
    try {
      this.tui.terminal.write(formatProgramStatus({ app: APP, state: 'clear' }));
    } catch {
      // A terminal that rejects the sequence must not break the UI.
    }
  }
}
