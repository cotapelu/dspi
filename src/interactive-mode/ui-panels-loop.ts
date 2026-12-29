/**
 * Loop and vibe mode panels.
 *
 * Extracted from `ui-panels.ts`.
 */

import type { UIContext } from './ui-types.ts';
import { safeRead } from './ui-helpers.ts';
import { writeUiSettings } from './settings-store.ts';

/** Arm or reconfigure the loop.
 *
 * The budget fields default to whatever the user last armed with (or to no
 * limit, which is the state `/loop` alone enters). An empty answer on the
 * round budget means "no round limit", so the panel can express *either* budget
 * without a sentinel value the parser would have to agree on.
 */
export async function openLoopPanel(ctx: UIContext): Promise<void> {
  const current = ctx.uiSettings.loopConfig ?? {};
  const status = safeRead(ctx.runtime, () => ctx.runtime.loopStatus());

  if (status?.enabled === true) {
    ctx.runtime.stopLoop();
    ctx.add('Loop', 'Off.');
    return;
  }

  const rounds = await ctx.ask(
    `Loop rounds (empty = no limit${current.maxIterations === undefined ? '' : `, last ${current.maxIterations}`}), Esc to cancel`
  );
  if (rounds === null) return;
  const secondsAnswer = await ctx.ask(
    `Loop duration in seconds (empty = no limit${current.maxDurationMs === undefined ? '' : `, last ${Math.round(current.maxDurationMs / 1000)}`}), Esc to cancel`
  );
  if (secondsAnswer === null) return;

  const parsed = parseLoopBudget(rounds, secondsAnswer);
  if (parsed === undefined) {
    ctx.add(
      'Loop',
      'Rounds must be a whole number ≥ 1 and duration a whole number ≥ 0. Nothing was armed.'
    );
    return;
  }

  ctx.uiSettings.loopConfig = parsed;
  void writeUiSettings(ctx.uiSettings);
  ctx.runtime.startLoop(parsed);
  const budget = describeLoopBudget(parsed);
  ctx.add('Loop', `On — ${budget === '' ? 'unbounded' : budget}.`);
}

/** The budget one line of prose, empty when both limits are absent. */
export function describeLoopBudget(config: {
  maxIterations?: number;
  maxDurationMs?: number;
}): string {
  const parts: string[] = [];
  if (config.maxIterations !== undefined) parts.push(`${config.maxIterations} rounds`);
  if (config.maxDurationMs !== undefined) parts.push(`${Math.round(config.maxDurationMs / 1000)}s`);
  return parts.join(' or ');
}

/**
 * Parse the two panel answers into a loop config.
 *
 * `parseLoopArgs` already validates the slash-command form; this accepts the
 * panel's separate round and duration answers, where either may be empty
 * meaning "no limit". Returns `undefined` for a non-numeric or out-of-range
 * answer so the caller can report it without guessing.
 */
export function parseLoopBudget(
  rounds: string,
  durationSeconds: string
): { maxIterations?: number; maxDurationMs?: number; stopOnError?: boolean } | undefined {
  const config: { maxIterations?: number; maxDurationMs?: number; stopOnError?: boolean } = {};
  const trimmedRounds = rounds.trim();
  if (trimmedRounds !== '') {
    if (!/^\d+$/.test(trimmedRounds)) return undefined;
    const value = Number(trimmedRounds);
    if (!Number.isSafeInteger(value) || value < 1) return undefined;
    config.maxIterations = value;
  }
  const trimmedDuration = durationSeconds.trim();
  if (trimmedDuration !== '') {
    if (!/^\d+$/.test(trimmedDuration)) return undefined;
    const value = Number(trimmedDuration);
    if (!Number.isSafeInteger(value) || value < 1) return undefined;
    config.maxDurationMs = value * 1_000;
  }
  return config;
}

/**
 * Toggle vibe mode from its keybinding.
 *
 * Arming re-arms the last level, which is the same bare-form behaviour `/vibe`
 * has; the explicit `/vibe <level>` command is how the level changes.
 */
export function toggleVibeMode(ctx: UIContext): void {
  const status = safeRead(ctx.runtime, () => ctx.runtime.vibeStatus());
  if (status?.enabled === true) {
    ctx.runtime.stopVibe();
    ctx.add('Vibe', 'Off.');
    return;
  }
  const level = ctx.uiSettings.vibeLevel ?? 'build';
  ctx.uiSettings.vibeLevel = level;
  void writeUiSettings(ctx.uiSettings);
  ctx.runtime.startVibe(level);
  ctx.add('Vibe', `On — level ${level}. Press Ctrl+Shift+Y again to stop.`);
}

/**
 * Toggle the loop from its keybinding.
 *
 * Arming reuses the last budget the user asked for, so the key is a real toggle
 * rather than a second way to open the panel; `/loop` and the panel remain the
 * way to change the numbers.
 */
export function toggleLoopMode(ctx: UIContext): void {
  const status = safeRead(ctx.runtime, () => ctx.runtime.loopStatus());
  if (status?.enabled === true) {
    ctx.runtime.stopLoop();
    ctx.add('Loop', 'Off.');
    return;
  }
  const config = ctx.uiSettings.loopConfig ?? {};
  ctx.uiSettings.loopConfig = config;
  void writeUiSettings(ctx.uiSettings);
  ctx.runtime.startLoop(config);
  const budget = describeLoopBudget(config);
  ctx.add('Loop', `On — ${budget === '' ? 'unbounded' : budget}. Press Ctrl+Y again to stop.`);
}
