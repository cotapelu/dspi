/**
 * Runtime Vibe Mode — extracted from Runtime class.
 * Handles the vibe profile for delegation latitude.
 */

import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { VibeLevel } from './vibe-mode.ts';
import { VibeMode } from './vibe-mode.ts';

export class RuntimeVibe {
  private readonly vibeMode: VibeMode;

  constructor(ctx: Context, vibeMode?: VibeMode) {
    this.vibeMode = vibeMode ?? new VibeMode(ctx);
  }

  /** Arm the vibe profile for the current agent. */
  start(agent: Agent, level: VibeLevel = 'build'): void {
    this.vibeMode.start(agent, level);
  }

  /** Stop the vibe profile for the current agent. */
  stop(agent: Agent): void {
    this.vibeMode.stop(agent);
  }

  /** Read the vibe profile's live status for the current agent. */
  status(agent: Agent): { enabled: boolean; level: VibeLevel } {
    return this.vibeMode.status(agent);
  }

  /** Get the vibe mode instance for hook registration. */
  getVibeMode(): VibeMode {
    return this.vibeMode;
  }
}
