/**
 * Slash-command shared primitives — the result/handler contract, the
 * HANDLED sentinel, settings persistence, and the loop/vibe argument
 * parsers, split out of ./ui-commands.ts.
 */

import type { UIContext } from './ui-types.ts';
import { writeUiSettings } from './settings-store.ts';

export async function saveUiSettings(ctx: UIContext): Promise<void> {
  await writeUiSettings(ctx.uiSettings);
}

/** One of the three vibe levels, or `undefined` for anything else. */
export function parseVibeLevel(token: string): 'explore' | 'build' | 'anything' | undefined {
  return token === 'explore' || token === 'build' || token === 'anything' ? token : undefined;
}

/**
 * One `/loop` budget token: a bare integer is a round count (`20`), an
 * `s`/`m`/`h` suffixed number a wall-clock duration (`5m`). Returns
 * `undefined` for anything else, so the caller can print usage instead of
 * guessing — the duplicate detection is the caller's, since it owns the
 * accumulated budgets.
 */
function parseLoopBudget(
  token: string
): { maxIterations?: number; maxDurationMs?: number } | undefined {
  const rounds = /^(\d+)$/.exec(token);
  if (rounds !== null) {
    const value = Number(rounds[1]);
    if (!Number.isSafeInteger(value) || value < 1) return undefined;
    return { maxIterations: value };
  }
  const duration = /^(\d+)(s|m|h)$/.exec(token);
  if (duration !== null) {
    const value = Number(duration[1]);
    if (!Number.isSafeInteger(value) || value < 1) return undefined;
    const unit = duration[2];
    return {
      maxDurationMs:
        unit === 's' ? value * 1_000 : unit === 'm' ? value * 60_000 : value * 3_600_000,
    };
  }
  return undefined;
}

/**
 * Merge one budget into the accumulated config. Returns false on a duplicate
 * budget (`/loop 10 20` names the round budget twice) — refused rather than
 * silently keeping the first.
 */
function mergeLoopBudget(
  config: { maxIterations?: number; maxDurationMs?: number },
  budget: { maxIterations?: number; maxDurationMs?: number }
): boolean {
  if (budget.maxIterations !== undefined) {
    if (config.maxIterations !== undefined) return false;
    config.maxIterations = budget.maxIterations;
  }
  if (budget.maxDurationMs !== undefined) {
    if (config.maxDurationMs !== undefined) return false;
    config.maxDurationMs = budget.maxDurationMs;
  }
  return true;
}

/**
 * Parse `/loop` arguments into a loop configuration.
 *
 * Two independent budgets in either order, either may be omitted. A duplicate
 * budget is refused so the caller prints usage instead of guessing.
 */
export function parseLoopArgs(
  args: string
): { maxIterations?: number; maxDurationMs?: number } | undefined {
  const config: { maxIterations?: number; maxDurationMs?: number } = {};
  for (const token of args.split(/\s+/)) {
    const budget = parseLoopBudget(token);
    if (budget === undefined || !mergeLoopBudget(config, budget)) return undefined;
  }
  if (config.maxIterations === undefined && config.maxDurationMs === undefined) return undefined;
  return config;
}

// ===== Dispatch machinery =====

/**
 * What a slash command reports back to the submit path.
 * - handled: true if the command was recognized
 * - shouldReturn: true if processing should stop after this command
 */
export type CommandResult = { handled: boolean; shouldReturn: boolean };

/**
 * One table entry. Returns a result when it owns the line, `undefined` when
 * the next handler should try — so the dispatcher stays a loop, and adding a
 * command never grows the dispatcher's complexity.
 */
export type CommandHandler = (
  ctx: UIContext,
  trimmed: string
) => Promise<CommandResult | undefined>;

export const HANDLED: CommandResult = { handled: true, shouldReturn: true };
