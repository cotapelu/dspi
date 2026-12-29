/**
 * Mode-arming commands (`/gndsp`, `/vibe`, `/loop`, `/goal`) and the simple
 * action map, split out of ./ui-commands.ts.
 */

import type { UIContext } from './ui-types.ts';
import {
  HANDLED,
  parseLoopArgs,
  parseVibeLevel,
  saveUiSettings,
  type CommandResult,
} from './commands-core.ts';
import { handleSubmit, toggleGndsp } from './ui-streaming.ts';
import { readFirstReadable } from './ui-helpers.ts';
import { join } from 'node:path';
import { cwd } from 'node:process';

// ===== Mode arming =====

export async function cmdGndsp(
  ctx: UIContext,
  trimmed: string
): Promise<CommandResult | undefined> {
  if (trimmed !== '/gndsp') return undefined;
  const on = toggleGndsp(ctx);
  ctx.add(
    'Goal',
    on
      ? 'Auto-continue on — after each completed turn, GNDSP.md is submitted as a prompt 45s later.'
      : 'Auto-continue off.'
  );
  return HANDLED;
}

/** A bare `/vibe on` re-arms the level the user last asked for. */
function startRememberedVibe(ctx: UIContext): void {
  const level = ctx.uiSettings.vibeLevel ?? 'build';
  ctx.runtime.startVibe(level);
  ctx.add('Vibe', `On — level ${level}.`);
}

/**
 * `/vibe`, `/vibe status`, `/vibe off`, `/vibe explore|build|anything|on`.
 * A bare `/vibe on` re-arms the level the user last asked for.
 */
export async function cmdVibe(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/vibe' && !trimmed.startsWith('/vibe ')) return undefined;
  const vibeArgs = trimmed.slice(5).trim();
  if (vibeArgs === '' || vibeArgs === 'status') {
    const vibe = ctx.runtime.vibeStatus();
    ctx.add('Vibe', vibe.enabled ? `On — level ${vibe.level}.` : 'Off.');
    return HANDLED;
  }
  if (vibeArgs === 'off' || vibeArgs === 'stop') {
    ctx.runtime.stopVibe();
    ctx.add('Vibe', 'Off.');
    return HANDLED;
  }
  const level = parseVibeLevel(vibeArgs);
  if (level !== undefined) {
    ctx.uiSettings.vibeLevel = level;
    await saveUiSettings(ctx);
    ctx.runtime.startVibe(level);
    ctx.add('Vibe', `On — level ${level}.`);
    return HANDLED;
  }
  if (vibeArgs === 'on') {
    startRememberedVibe(ctx);
    return HANDLED;
  }
  ctx.add('Vibe', 'Usage: /vibe explore | build | anything | on | off.');
  return HANDLED;
}

/**
 * `/loop`, `/loop 20`, `/loop 20 5m`, `/loop off`. The round budget and the
 * wall-clock budget are independent and either may be omitted.
 */
/** The one-line loop status row. */
function loopStatusText(status: {
  enabled: boolean;
  iteration: number;
  maxIterations?: number;
  active: boolean;
}): string {
  if (!status.enabled) return 'Off.';
  const rounds = `${status.iteration}${status.maxIterations === undefined ? '' : `/${status.maxIterations}`}`;
  return `On — round ${rounds}${status.active ? ' (round queued)' : ''}.`;
}

/** Arm the loop and announce both budgets. */
function startLoopWithBudget(
  ctx: UIContext,
  config: { maxIterations?: number; maxDurationMs?: number }
): void {
  ctx.runtime.startLoop(config);
  const parts: string[] = [];
  if (config.maxIterations !== undefined) parts.push(`${config.maxIterations} rounds`);
  if (config.maxDurationMs !== undefined) parts.push(`${Math.round(config.maxDurationMs / 1000)}s`);
  ctx.add('Loop', `On — ${parts.join(' or ') === '' ? 'unbounded' : parts.join(' or ')}.`);
}

export async function cmdLoop(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/loop' && !trimmed.startsWith('/loop ')) return undefined;
  const args = trimmed.slice(5).trim();
  if (args === '' || args === 'status') {
    ctx.add('Loop', loopStatusText(ctx.runtime.loopStatus()));
    return HANDLED;
  }
  if (args === 'off' || args === 'stop') {
    ctx.runtime.stopLoop();
    ctx.add('Loop', 'Off.');
    return HANDLED;
  }
  if (args === 'config' || args === 'setup') {
    // The budget panel asks through the same `ctx.ask` seam `/import` uses, so
    // it works during boot recovery and mid-turn alike.
    void ctx.openLoopPanel();
    return HANDLED;
  }
  const config = parseLoopArgs(args);
  if (config === undefined) {
    ctx.add(
      'Loop',
      'Usage: /loop [rounds] [duration] — e.g. `/loop 20 5m`, `/loop 10`, `/loop 5m`, off.'
    );
    return HANDLED;
  }
  startLoopWithBudget(ctx, config);
  return HANDLED;
}

/**
 * Submit GOAL.md (or AUTO-CONTINUE.md) as a prompt — exactly like a typed
 * line: one `You` row plus a real turn.
 */
export async function cmdGoal(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/goaldsp') return undefined;
  const content = readFirstReadable([join(cwd(), 'GOAL.md'), join(cwd(), 'AUTO-CONTINUE.md')]);
  if (!content) {
    ctx.add('Goal', 'Không có nội dung mục tiêu nào.');
    return HANDLED;
  }
  // A leading "/" makes `handleSubmit` route the line through
  // `handleSlashCommand`, so the file would run as a command instead of
  // reaching the model. Refuse it loudly instead.
  if (content.startsWith('/')) {
    ctx.add('Error', 'Goal file must not start with "/" — it would run as a slash command.');
    return HANDLED;
  }
  // Submit exactly like a typed prompt: one `You` row plus a real turn. While
  // a turn runs the mid-turn guard above queues this command, so the prompt
  // is never dropped on a busy session.
  await handleSubmit(ctx, content);
  return HANDLED;
}

/** Actions that fire-and-forget on the orchestrator. */
const SIMPLE_ACTIONS: Record<string, (ctx: UIContext) => void> = {
  '/reload': (ctx) => void ctx.reloadResources(),
  '/model': (ctx) => void ctx.pickModel(),
  '/effort': (ctx) => void ctx.openThinkingSelector(),
  '/new': (ctx) => void ctx.startNewConversation(false),
};

export async function cmdSimpleActions(
  ctx: UIContext,
  trimmed: string
): Promise<CommandResult | undefined> {
  const action = SIMPLE_ACTIONS[trimmed];
  if (action === undefined) return undefined;
  action(ctx);
  return HANDLED;
}
