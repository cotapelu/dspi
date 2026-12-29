/**
 * The local `opencode serve` lifecycle — spawn deadline, readiness-line watch,
 * and basic-auth headers — split out of ./opencode-sdk.ts. No turn logic.
 */

import { spawn } from 'node:child_process';

/** The server's readiness line: its url, plus the password printed beside it. */
/** The readiness deadline: kills the process and rejects when it fires. */
function armSpawnDeadline(
  ms: number,
  proc: ReturnType<typeof spawn>,
  onExpiry: () => void
): ReturnType<typeof setTimeout> {
  const timer = setTimeout(() => {
    proc.kill();
    onExpiry();
  }, ms);
  return timer;
}

/** Detach the output listeners once the ready line was seen. */
function detachOutputListeners(
  proc: ReturnType<typeof spawn>,
  onData: (chunk: Buffer) => void
): void {
  proc.stdout?.removeListener('data', onData);
  proc.stderr?.removeListener('data', onData);
}

/** One output line's signal: the password it prints, or the url it announces. */
function readySignal(line: string): { password?: string; url?: string } {
  const passMatch = line.match(/server password\s+(\S+)/);
  const password = passMatch?.[1];
  const listening =
    line.startsWith('server listening') || line.startsWith('opencode server listening');
  if (listening) {
    const match = line.match(/on\s+(https?:\/\/[^\s]+)/);
    if (match) return { password, url: match[1] };
  }
  return password === undefined ? {} : { password };
}

/** The ready line arrived: disarm the deadline, detach, hand back the url. */
function resolveReady(
  timeout: ReturnType<typeof setTimeout>,
  proc: ReturnType<typeof spawn>,
  onData: (chunk: Buffer) => void,
  resolve: (ready: { url: string; password: string }) => void,
  url: string,
  password: string
): void {
  clearTimeout(timeout);
  detachOutputListeners(proc, onData);
  resolve({ url, password });
}

/**
 * Watch the server's output: accumulate it, capture the password the CLI
 * prints, and resolve on the readiness line.
 */
function serverLineWatch(
  proc: ReturnType<typeof spawn>,
  timeout: ReturnType<typeof setTimeout>,
  resolve: (ready: { url: string; password: string }) => void
): (chunk: Buffer) => void {
  let password = '';
  let output = '';
  const onData = (chunk: Buffer) => {
    output += chunk.toString();
    for (const line of output.split('\n')) {
      const signal = readySignal(line);
      if (signal.password !== undefined) password = signal.password;
      if (signal.url !== undefined) {
        resolveReady(timeout, proc, onData, resolve, signal.url, password);
        return;
      }
    }
  };
  return onData;
}

/** A spawn failure: disarm the deadline and reject with the spawn error. */
function onSpawnError(timeout: ReturnType<typeof setTimeout>, reject: (error: Error) => void) {
  return (err: Error) => {
    clearTimeout(timeout);
    reject(err);
  };
}

/**
 * An early exit: disarm the deadline and reject with the exit code. A settled
 * promise ignores a later settle, so a clean exit after the ready line cannot
 * reject the readiness wait — only an early exit reports its code.
 */
function onSpawnExit(timeout: ReturnType<typeof setTimeout>, reject: (error: Error) => void) {
  return (code: number) => {
    clearTimeout(timeout);
    reject(new Error(`opencode serve exited with code ${code}`));
  };
}

export function awaitServerReady(
  proc: ReturnType<typeof spawn>
): Promise<{ url: string; password: string }> {
  return new Promise((resolve, reject) => {
    const timeout = armSpawnDeadline(30000, proc, () =>
      reject(new Error('Timeout waiting for opencode server to start'))
    );
    const onData = serverLineWatch(proc, timeout, resolve);
    proc.stdout?.on('data', onData);
    proc.stderr?.on('data', onData);
    proc.on('error', onSpawnError(timeout, reject));
    proc.on('exit', onSpawnExit(timeout, reject));
  });
}

/** The local server speaks basic auth with the password it prints. */
export function serverHeaders(password: string): Record<string, string> {
  if (password === '') return {};
  const auth = Buffer.from(`opencode:${password}`).toString('base64');
  return { Authorization: `Basic ${auth}` };
}
