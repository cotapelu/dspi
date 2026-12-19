/**
 * Runtime Shell — extracted from Runtime class.
 * Handles local shell command execution through DSH's executor.
 */

import type { Context } from '@deepseek-ai/cordis';
import type ShellExecutor from '@deepseek-ai/dsh-shell';
import type { ShellRunResult } from '@deepseek-ai/dsh-shell';

export class RuntimeShell {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get executor(): ShellExecutor | undefined {
    return this.ctx.get('shell') as ShellExecutor | undefined;
  }

  /**
   * Run a local shell command through DSH's executor, so the profile's sandbox
   * policy applies exactly as it does to the agent's own bash tool. Resolves
   * with the foreground result (exit code, captured output, truncation facts).
   * Throws when no shell service is mounted (the deferred rows have not
   * attached yet).
   */
  async shell(
    command: string,
    options: { timeoutMs?: number; signal?: AbortSignal } = {},
  ): Promise<ShellRunResult> {
    const executor = this.executor;
    if (!executor) throw new Error('Shell executor is unavailable; is the tool set loaded?');
    const spec = executor.resolve({ command, ...options });
    const execution = await executor.execute(spec);
    return await execution.result();
  }
}
