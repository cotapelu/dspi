/**
 * The `/gndsp` auto-continue driver — idle timer, file read, toggle —
 * split out of ./ui-streaming.ts. Fires through handleSubmit at run
 * time, so the module pair stays call-time-coupled, not load-time.
 */

import type { UIContext } from './ui-types.ts';
import { readFirstReadable } from './ui-helpers.ts';
import { join } from 'node:path';
import { handleSubmit } from './ui-streaming.ts';

/** Idle delay before `/gndsp` fires the next continuation prompt. */
export const GNDSP_DELAY_MS = 45_000;

/** Cancel a pending auto-continue (user typed, pressed Escape/Ctrl+C, or exited). */
export function clearGndspTimer(ctx: UIContext): void {
  if (ctx.gndspTimer !== undefined) {
    clearTimeout(ctx.gndspTimer);
    ctx.gndspTimer = undefined;
  }
}

/**
 * Arm the auto-continue timer after a completed turn. The timer submits the
 * GNDSP file exactly like `/goaldsp` does: the content is read when the timer
 * fires (not at arm time), so editing the file takes effect on the next round.
 */
export function armGndsp(ctx: UIContext): void {
  clearGndspTimer(ctx);
  ctx.gndspTimer = setTimeout(() => fireGndsp(ctx), GNDSP_DELAY_MS);
}

function fireGndsp(ctx: UIContext): void {
  ctx.gndspTimer = undefined;
  if (ctx.closing || ctx.stopping || ctx.running) return;
  const content = readFirstReadable([
    join(ctx.options.cwd, 'GNDSP.md'),
    join(ctx.options.cwd, 'AUTO-CONTINUE.md'),
  ]);
  if (content === undefined) {
    ctx.add(
      'Goal',
      'Auto-continue is on but GNDSP.md (or AUTO-CONTINUE.md) is missing — skipping this round.'
    );
    return;
  }
  if (content.startsWith('/')) {
    ctx.add('Goal', 'GNDSP file must not start with "/" — it would run as a slash command.');
    return;
  }
  void handleSubmit(ctx, content);
}

/**
 * Toggle `/gndsp`. Returns the new state. Enabling while the agent is idle
 * arms the timer immediately (nothing else will re-arm it otherwise);
 * enabling mid-turn arms once that turn completes (see the executeTurn tail).
 */
export function toggleGndsp(ctx: UIContext): boolean {
  ctx.gndspOn = !ctx.gndspOn;
  if (!ctx.gndspOn) {
    clearGndspTimer(ctx);
    return false;
  }
  if (!ctx.running) armGndsp(ctx);
  return true;
}
