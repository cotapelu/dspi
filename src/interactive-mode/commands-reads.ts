/**
 * Read-only commands and the auth-failure guard, split out of ./ui-commands.ts.
 */

import type { UIContext } from './ui-types.ts';
import { HANDLED, type CommandResult } from './commands-core.ts';
import { StatusPanel } from './presentation.ts';

// ===== Reads =====

/**
 * After an auth failure only reads and the recovery commands stay usable;
 * everything else gets the login hint.
 */
export async function cmdAuthFailedGuard(
  ctx: UIContext,
  trimmed: string
): Promise<CommandResult | undefined> {
  if (!ctx.runtime.authFailed || !trimmed.startsWith('/') || trimmed === '/status')
    return undefined;
  ctx.add('Error', 'Login failed. Run /login.');
  return HANDLED;
}

export async function cmdSession(
  ctx: UIContext,
  trimmed: string
): Promise<CommandResult | undefined> {
  if (trimmed !== '/session') return undefined;
  ctx.add('Session', ctx.runtime.session?.id ?? 'No active session.');
  return HANDLED;
}

export async function cmdStatus(
  ctx: UIContext,
  trimmed: string
): Promise<CommandResult | undefined> {
  if (trimmed !== '/status') return undefined;
  // Read-only: no busy slot, no editor gate, no status-row clobber while a
  // turn streams — the row simply appears when the stats read lands.
  ctx.update();
  let panel: StatusPanel | undefined;
  const showSnapshot = (next: import('../utils/stats.ts').SessionStats) => {
    if (ctx.closing) return;
    ctx.stats = next;
    if (panel) panel.updateStats(next);
    else {
      panel = new StatusPanel(next);
      ctx.transcript.addChild(panel);
    }
    ctx.tui.requestRender();
  };
  void ctx.runtime
    .stats(!ctx.running, showSnapshot)
    .then(showSnapshot)
    .catch((error: unknown) => {
      if (panel) ctx.transcript.removeChild(panel);
      ctx.stats = undefined;
      ctx.add('Error', error instanceof Error ? error.message : String(error));
    })
    .finally(() => {
      ctx.update();
    });
  return HANDLED;
}
