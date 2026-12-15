import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import {
  installCrashHandlers,
  type CrashHandlerOptions,
} from '../src/interactive-mode/crash-handler.ts';
import { isDeadTerminalError } from '../src/interactive-mode/terminal-lost.ts';
import { TERMINAL_LOST_EXIT_CODE } from '../src/utils/constants.ts';

function fakeTui() {
  const calls: string[] = [];
  return {
    calls,
    tui: { stop: () => calls.push('stop') } as never,
  };
}

function install(overrides: Partial<CrashHandlerOptions> = {}) {
  const { tui, calls } = fakeTui();
  const exits: number[] = [];
  const logs: unknown[][] = [];
  const streamA = new EventEmitter() as unknown as NodeJS.WriteStream;
  const uninstall = installCrashHandlers({
    tui,
    exit: (code) => {
      exits.push(code);
    },
    log: (...args: unknown[]) => logs.push(args),
    streams: [streamA],
    ...overrides,
  });
  return { exits, logs, streamA, uninstall, calls };
}

test('isDeadTerminalError recognizes dead-terminal codes and messages', () => {
  assert.equal(
    isDeadTerminalError(Object.assign(new Error('write failed'), { code: 'EIO' })),
    true,
  );
  assert.equal(isDeadTerminalError(Object.assign(new Error('pipe'), { code: 'EPIPE' })), true);
  assert.equal(isDeadTerminalError(Object.assign(new Error('no'), { code: 'ENOTCONN' })), true);
  assert.equal(isDeadTerminalError(Object.assign(new Error('no'), { code: 'ENOTTY' })), true);
  assert.equal(isDeadTerminalError(new Error('Input/output error')), true);
  assert.equal(isDeadTerminalError(new Error('some other error')), false);
  assert.equal(isDeadTerminalError(undefined), false);
  assert.equal(isDeadTerminalError('EIO' as unknown), false);
});

// Invoke the listeners the installer prepended, without emitting on the
// real process (vitest installs its own fatal-error listeners).
function captureAdded<T extends (...args: never[]) => void>(get: () => T[], added: number): T[] {
  return get().slice(0, added);
}

test('uncaughtException stops the TUI and exits 1', () => {
  const before = process.listeners('uncaughtException');
  const { exits, streamA, uninstall, calls } = install();
  const [handler] = captureAdded(() => process.listeners('uncaughtException'), 1);
  assert.ok(handler, 'handler installed');
  (handler as (e: Error) => void)(new Error('boom'));
  uninstall();
  assert.equal(process.listeners('uncaughtException').length, before.length);
  assert.deepEqual(exits, [1]);
  assert.deepEqual(calls, ['stop']);
  assert.equal(streamA.listenerCount('error'), 0);
});

test('unhandledRejection stops the TUI and exits 1', () => {
  const { exits, uninstall, calls } = install();
  const [handler] = captureAdded(() => process.listeners('unhandledRejection'), 1);
  assert.ok(handler, 'handler installed');
  (handler as (reason: unknown) => void)(new Error('boom'));
  uninstall();
  assert.deepEqual(exits, [1]);
  assert.deepEqual(calls, ['stop']);
});

test('a dead-terminal stream error stops the TUI and exits 129', () => {
  const { exits, streamA, uninstall, calls } = install();
  const error = Object.assign(new Error('write EIO'), { code: 'EIO' });
  streamA.emit('error', error);
  uninstall();
  assert.deepEqual(exits, [TERMINAL_LOST_EXIT_CODE]);
  assert.deepEqual(calls, ['stop']);
});

test('a non-terminal stream error is ignored', () => {
  const { exits, streamA, uninstall, calls } = install();
  const error = Object.assign(new Error('busy'), { code: 'EBUSY' });
  streamA.emit('error', error);
  uninstall();
  assert.deepEqual(exits, []);
  assert.deepEqual(calls, []);
});

test('first crash wins; later crashes do not re-enter shutdown', () => {
  const { exits, streamA, uninstall, calls } = install();
  const error = Object.assign(new Error('write EIO'), { code: 'EIO' });
  streamA.emit('error', error);
  const [handler] = captureAdded(() => process.listeners('uncaughtException'), 1);
  (handler as (e: Error) => void)(new Error('second'));
  uninstall();
  assert.deepEqual(exits, [TERMINAL_LOST_EXIT_CODE]);
  assert.equal(calls.length, 1);
});

test('tui.stop() throwing does not prevent exit', () => {
  const exits: number[] = [];
  const uninstall = installCrashHandlers({
    tui: {
      stop: () => {
        throw new Error('stop failed');
      },
    } as never,
    exit: (code) => exits.push(code),
    log: () => {},
    streams: [],
  });
  const [handler] = captureAdded(() => process.listeners('uncaughtException'), 1);
  (handler as (e: Error) => void)(new Error('boom'));
  uninstall();
  assert.deepEqual(exits, [1]);
});

test('uninstall removes every listener it added', () => {
  const beforeUncaught = process.listenerCount('uncaughtException');
  const beforeRejection = process.listenerCount('unhandledRejection');
  const { uninstall, streamA } = install();
  assert.equal(process.listenerCount('uncaughtException'), beforeUncaught + 1);
  assert.equal(process.listenerCount('unhandledRejection'), beforeRejection + 1);
  assert.equal(streamA.listenerCount('error'), 1);
  uninstall();
  assert.equal(process.listenerCount('uncaughtException'), beforeUncaught);
  assert.equal(process.listenerCount('unhandledRejection'), beforeRejection);
  assert.equal(streamA.listenerCount('error'), 0);
});
