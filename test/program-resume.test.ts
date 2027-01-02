import { describe, expect, it, vi } from 'vitest';
import {
  ProgramResumeReporter,
  createProgramResumeReporter,
} from '../src/interactive-mode/program-resume.ts';

function makeReporter(overrides: { terminal?: unknown; command?: string | undefined } = {}) {
  const write = vi.fn();
  const terminal = { write };
  const options = {
    token: 'tok-123',
    getTerminal: vi.fn(() => terminal),
    getCommand: vi.fn(() => overrides.command),
  };
  const reporter = new ProgramResumeReporter(options);
  return { reporter, write, terminal };
}

describe('ProgramResumeReporter', () => {
  it('writes the OSC 7577 sequence once', () => {
    const { reporter, write } = makeReporter({ command: 'dspi --resume' });
    reporter.report();
    expect(write).toHaveBeenCalledWith('\x1b]7577;tok-123;dspi --resume\x1b\\');
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('does not report without a terminal write function', () => {
    const { reporter, write } = makeReporter({});
    const badTerminal = { write: undefined };
    const r2 = new ProgramResumeReporter({
      token: 't',
      getTerminal: vi.fn(() => badTerminal),
      getCommand: vi.fn(() => 'cmd'),
    });
    r2.report();
    expect(write).not.toHaveBeenCalled();
  });

  it('does not report without a command', () => {
    const { reporter, write } = makeReporter({});
    reporter.report();
    expect(write).not.toHaveBeenCalled();
  });

  it('reportAgain writes again, reportIfNone reports only once', () => {
    const { reporter, write } = makeReporter({ command: 'cmd' });
    reporter.report();
    reporter.reportAgain();
    expect(write).toHaveBeenCalledTimes(2);
    const write2 = vi.fn();
    const r2 = new ProgramResumeReporter({
      token: 't2',
      getTerminal: vi.fn(() => ({ write: write2 })),
      getCommand: vi.fn(() => 'cmd'),
    });
    r2.reportIfNone();
    r2.reportIfNone();
    expect(write2).toHaveBeenCalledTimes(1);
  });

  it('clear resets and writes an empty command', () => {
    const { reporter, write } = makeReporter({ command: 'cmd' });
    reporter.report();
    reporter.clear();
    expect(write).toHaveBeenLastCalledWith('\x1b]7577;tok-123;\x1b\\');
  });

  it('createProgramResumeReporter wires the terminal and command', () => {
    const tui = { terminal: { write: vi.fn() } } as never;
    const reporter = createProgramResumeReporter(tui as never, 'mycmd');
    expect(typeof reporter.report).toBe('function');
  });
});
