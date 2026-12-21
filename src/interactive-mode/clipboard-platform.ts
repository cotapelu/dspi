/**
 * Platform-specific clipboard read helpers for clipboard.ts.
 * Split out to keep clipboard.ts under the max-lines lint rule.
 */

import { spawn } from 'node:child_process';
import { withTimeout, withRetry } from '../utils/resilience.js';

export function run(
  command: string,
  args: string[],
  input?: string
): Promise<boolean> {
  return withTimeout(
    withRetry(
      () =>
        new Promise<boolean>((resolve) => {
          const child = spawn(command, args, { stdio: ['pipe', 'ignore', 'ignore'] });
          if (input !== undefined && child.stdin !== null) {
            child.stdin.on('error', () => resolve(false));
            child.stdin.end(input);
          }
          child.on('error', () => resolve(false));
          child.on('close', (code) => resolve(code === 0));
        }),
      { maxAttempts: 2, baseDelayMs: 100 }
    ),
    { timeoutMs: 5000, message: `Clipboard command '${command}' timed out` }
  );
}

export async function readClipboardDarwin(command: string): Promise<string | null> {
  return withTimeout(
    withRetry(
      () =>
        new Promise<string | null>((resolve) => {
          const child = spawn(command, [], { stdio: ['ignore', 'pipe', 'ignore'] });
          const chunks: Buffer[] = [];
          child.stdout.on('data', (chunk) => chunks.push(chunk));
          child.on('close', () => resolve(Buffer.concat(chunks).toString('utf8') || null));
          child.on('error', () => resolve(null));
        }),
      { maxAttempts: 2, baseDelayMs: 100 }
    ),
    { timeoutMs: 5000, message: `Clipboard read '${command}' timed out` }
  );
}

export async function readClipboardWin32(): Promise<string | null> {
  return withTimeout(
    withRetry(
      () =>
        new Promise<string | null>((resolve) => {
          const child = spawn('powershell', ['-command', 'Get-Clipboard'], {
            stdio: ['ignore', 'pipe', 'ignore'],
          });
          const chunks: Buffer[] = [];
          child.stdout.on('data', (chunk) => chunks.push(chunk));
          child.on('close', () => resolve(Buffer.concat(chunks).toString('utf8') || null));
          child.on('error', () => resolve(null));
        }),
      { maxAttempts: 2, baseDelayMs: 100 }
    ),
    { timeoutMs: 5000, message: 'Clipboard read (powershell) timed out' }
  );
}

export async function readClipboardLinux(command: string, args: string[]): Promise<string | null> {
  return withTimeout(
    withRetry(
      () =>
        new Promise<string | null>((resolve) => {
          const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'ignore'] });
          const chunks: Buffer[] = [];
          child.stdout.on('data', (chunk) => chunks.push(chunk));
          child.on('close', () => resolve(Buffer.concat(chunks).toString('utf8') || null));
          child.on('error', () => resolve(null));
        }),
      { maxAttempts: 2, baseDelayMs: 100 }
    ),
    { timeoutMs: 5000, message: `Clipboard read '${command}' timed out` }
  );
}
