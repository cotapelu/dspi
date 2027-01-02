import type { TUI } from '@earendil-works/pi-tui';

/**
 * OSC 7577 Program Resume
 *
 * Reports the program's resume command to the terminal emulator
 * so it can restore the session after a disconnect/suspend.
 *
 * OSC 7577 ; <command> ST
 */

// Constants for magic numbers
const TOKEN_RADIX = 36;
const TOKEN_SUBSTRING_START = 2;
const TOKEN_SUBSTRING_END = 15;

/**
 * Generate a unique token for this session.
 */
function generateToken(): string {
  return (
    Math.random().toString(TOKEN_RADIX).substring(TOKEN_SUBSTRING_START, TOKEN_SUBSTRING_END) +
    Math.random().toString(TOKEN_RADIX).substring(TOKEN_SUBSTRING_START, TOKEN_SUBSTRING_END)
  );
}

export interface ProgramResumeOptions {
  /** Unique token for this session */
  token: string;
  /** Function to get the terminal instance */
  getTerminal: () => { write?: (data: string) => void } | undefined;
  /** Function to get the command that started the program */
  getCommand: () => string | undefined;
}

/**
 * Program Resume Reporter class.
 * Manages OSC 7577 reporting for program resume capability.
 */
export class ProgramResumeReporter {
  private readonly token: string;
  private readonly getTerminal: () => { write?: (data: string) => void } | undefined;
  private readonly getCommand: () => string | undefined;
  private reported = false;

  constructor(options: ProgramResumeOptions) {
    this.token = options.token;
    this.getTerminal = options.getTerminal;
    this.getCommand = options.getCommand;
  }

  /**
   * Report the resume command via OSC 7577.
   */
  report(): void {
    if (this.reported) return;
    this.reported = true;

    const terminal = this.getTerminal();
    if (!terminal?.write) return;

    const command = this.getCommand();
    if (!command) return;

    // OSC 7577 ; <token> ; <command> ST
    const osc = `\x1b]7577;${this.token};${command}\x1b\\`;
    terminal.write(osc);
  }

  /**
   * Report again (e.g., after SIGCONT).
   */
  reportAgain(): void {
    const terminal = this.getTerminal();
    if (!terminal?.write) return;

    const command = this.getCommand();
    if (!command) return;

    // OSC 7577 ; <token> ; <command> ST
    const osc = `\x1b]7577;${this.token};${command}\x1b\\`;
    terminal.write(osc);
  }

  /**
   * Report if not yet reported.
   */
  reportIfNone(): void {
    if (!this.reported) {
      this.report();
    }
  }

  /**
   * Clear the resume state (e.g., on interactive quit).
   */
  clear(): void {
    if (!this.reported) return;
    this.reported = false;

    const terminal = this.getTerminal();
    if (!terminal?.write) return;

    // OSC 7577 ; <token> ; ST (empty command clears)
    const osc = `\x1b]7577;${this.token};\x1b\\`;
    terminal.write(osc);
  }
}

/**
 * Create a ProgramResumeReporter with default options.
 */
export function createProgramResumeReporter(tui: TUI, command?: string): ProgramResumeReporter {
  return new ProgramResumeReporter({
    token: generateToken(),
    getTerminal: () => tui.terminal,
    getCommand: () => command ?? process.argv.slice(1).join(' '),
  });
}
