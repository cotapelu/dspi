import { describe, expect, it, vi } from 'vitest';
import type { Context } from '@deepseek-ai/cordis';
import { RuntimeShell } from '../src/runtime/runtime-shell.ts';

function makeCtx(executor: unknown): Context {
  return {
    get: vi.fn((key: string) => (key === 'shell' ? executor : undefined)),
  } as unknown as Context;
}

function makeExecutor() {
  return {
    resolve: vi.fn(),
    execute: vi.fn(),
  };
}

describe('RuntimeShell', () => {
  it('throws when the shell executor is not mounted', async () => {
    const shell = new RuntimeShell(makeCtx(undefined));
    await expect(shell.shell('ls')).rejects.toThrow(
      'Shell executor is unavailable; is the tool set loaded?'
    );
  });

  it('resolves, executes, and awaits the foreground result', async () => {
    const executor = makeExecutor();
    const spec = { command: 'ls -la' };
    const result = { exitCode: 0, text: 'file' };
    executor.resolve.mockReturnValue(spec);
    executor.execute.mockResolvedValue({ result: vi.fn().mockResolvedValue(result) });

    const outcome = await new RuntimeShell(makeCtx(executor)).shell('ls -la');

    expect(executor.resolve).toHaveBeenCalledWith({ command: 'ls -la' });
    expect(executor.execute).toHaveBeenCalledWith(spec);
    expect(outcome).toBe(result);
  });

  it('forwards timeoutMs and signal into the resolved spec', async () => {
    const executor = makeExecutor();
    executor.resolve.mockReturnValue({});
    executor.execute.mockResolvedValue({ result: vi.fn().mockResolvedValue({}) });
    const signal = new AbortController().signal;

    await new RuntimeShell(makeCtx(executor)).shell('cmd', { timeoutMs: 5000, signal });

    expect(executor.resolve).toHaveBeenCalledWith({ command: 'cmd', timeoutMs: 5000, signal });
  });
});
