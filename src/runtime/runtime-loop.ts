/**
 * Runtime Loop Mode — extracted from Runtime class.
 * Handles automatic continuation loop.
 */

import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { LoopConfig, LoopStatus } from './loop-mode.ts';
import { LoopMode } from './loop-mode.ts';

export class RuntimeLoop {
  private readonly loopMode: LoopMode;

  constructor(ctx: Context, loopMode?: LoopMode) {
    this.loopMode = loopMode ?? new LoopMode(ctx);
  }

  /** Arm the automatic continuation loop for the current agent. */
  start(agent: Agent, config: LoopConfig = {}): void {
    this.loopMode.start(agent, config);
  }

  /** Stop the loop for the current agent and withdraw any pending round. */
  stop(agent: Agent): void {
    this.loopMode.stop(agent);
  }

  /** Read the loop's live status for the current agent. */
  status(agent: Agent): LoopStatus {
    return this.loopMode.status(agent);
  }

  /** Get the loop mode instance for hook registration. */
  getLoopMode(): LoopMode {
    return this.loopMode;
  }
}
