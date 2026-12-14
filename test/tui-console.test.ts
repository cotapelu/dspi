import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { captureConsole } from '../src/interactive-mode/tui-console.ts';
import { getLogOutput, logger, setLogOutput } from '../src/utils/logger.ts';

/** Replace `process.stdout.write` with a recorder for the duration of `fn`. */
async function recordStdout(fn: () => Promise<void> | void): Promise<string[]> {
  const lines: string[] = [];
  const original = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: string | Uint8Array) => {
    lines.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'));
    return true;
  }) as unknown as typeof process.stdout.write;
  try {
    await fn();
  } finally {
    process.stdout.write = original;
  }
  return lines;
}

/**
 * Read a file the logger writes through an async stream.
 *
 * `fs.WriteStream` creates the file on its own event-loop turn, so a read that
 * follows the write immediately can still see ENOENT — which is the correct
 * behaviour for a non-blocking log, not a bug in the capture.
 */
async function readWhenReady(path: string): Promise<string> {
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      return await readFile(path, 'utf8');
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
  throw new Error(`${path} never appeared`);
}

function currentConsole() {
  return {
    debug: console.debug,
    log: console.log,
    info: console.info,
    warn: console.warn,
    error: console.error,
  };
}

function restoreConsole(original: ReturnType<typeof currentConsole>) {
  console.debug = original.debug;
  console.log = original.log;
  console.info = original.info;
  console.warn = original.warn;
  console.error = original.error;
}

test('TUI console capture logs diagnostics and restores the console', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dspi-console-'));
  const original = currentConsole();
  let restore: (() => void) | undefined;
  try {
    const logFile = join(directory, 'nested', 'tui.log');
    restore = captureConsole(logFile);
    assert.notEqual(console.warn, original.warn);
    console.warn('[tag]', 'listing failed');
    console.error('plain error');
    restore();
    restore = undefined;
    assert.equal(console.warn, original.warn);
    assert.equal(console.log, original.log);
    const text = await readFile(logFile, 'utf8');
    assert.match(text, /WARN \[tag\] listing failed/);
    assert.match(text, /ERROR plain error/);
  } finally {
    restore?.();
    restoreConsole(original);
    await rm(directory, { recursive: true, force: true });
  }
});

test('the structured logger is captured with the console, not printed over the TUI', async () => {
  // `src/utils/logger.ts` writes to `process.stdout` by default and nothing
  // reconfigures it, so a turn's `logger.info` lines used to be painted over
  // the composer for one frame and wiped by the next render — a JSON blob
  // carrying `"timestamp":…` flashing in the input box while a turn streamed.
  const directory = await mkdtemp(join(tmpdir(), 'dspi-logger-capture-'));
  const previousOutput = getLogOutput();
  let restore: (() => void) | undefined;
  try {
    const logFile = join(directory, 'nested', 'tui.log');
    restore = captureConsole(logFile);
    const printed = await recordStdout(() => {
      logger.info('Turn started', { turnId: 'turn-1', textLength: 5 });
      logger.error('Turn error', { turnId: 'turn-1', error: 'boom' });
    });
    assert.deepEqual(
      printed.filter((line) => line.includes('turn-1')),
      [],
      'the logger still writes to the terminal the TUI owns',
    );
    // They land in the file instead, next to the captured console lines.
    const text = await readWhenReady(logFile);
    assert.match(text, /"message":"Turn started"/);
    assert.match(text, /"message":"Turn error"/);
    assert.match(text, /"timestamp":"/);
  } finally {
    restore?.();
    // Whatever the capture restored to, put the test runner back on stdout.
    if (getLogOutput() !== previousOutput) setLogOutput(previousOutput);
    await rm(directory, { recursive: true, force: true });
  }
});

test('restoring the capture returns the logger to its previous destination', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dspi-logger-restore-'));
  const previousOutput = getLogOutput();
  let restore: (() => void) | undefined;
  try {
    restore = captureConsole(join(directory, 'tui.log'));
    assert.notEqual(getLogOutput(), previousOutput);
    restore();
    restore = undefined;
    // A non-interactive run never captures, so stdout must come back — that is
    // how `command-runner` prints a final response.
    assert.equal(getLogOutput(), previousOutput);
  } finally {
    restore?.();
    if (getLogOutput() !== previousOutput) setLogOutput(previousOutput);
    await rm(directory, { recursive: true, force: true });
  }
});

test('TUI console capture never writes over the screen when the log is unavailable', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dspi-console-'));
  const original = currentConsole();
  let restore: (() => void) | undefined;
  try {
    const blocker = join(directory, 'not-a-directory');
    await writeFile(blocker, 'x');
    restore = captureConsole(join(blocker, 'tui.log'));
    assert.doesNotThrow(() => console.warn('dropped'));
    restore();
    restore = undefined;
    assert.equal(console.warn, original.warn);
  } finally {
    restore?.();
    restoreConsole(original);
    await rm(directory, { recursive: true, force: true });
  }
});
