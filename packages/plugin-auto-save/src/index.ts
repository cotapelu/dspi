/**
 * @dspi/plugin-auto-save — Example custom plugin
 *
 * Demonstrates how to add a new plugin without touching dspi source code.
 * Just register it in config/custom-plugins.json with `"ui": true` to
 * receive the extension UI context (notify, select, confirm, widgets, …).
 *
 * Note: plugins log through `ctx.logger`, never `console.log` — the TUI owns
 * the terminal and captures `ctx.logger` into `$DSH_HOME/cache/dspi/tui.log`,
 * while raw `console.*` corrupts the chat area.
 *
 * @module @dspi/plugin-auto-save
 */

import type { Context } from '@deepseek-ai/cordis';
import type { SessionEvent } from '@deepseek-ai/dsh-session';

export interface AutoSaveConfig {
  enabled?: boolean;
  intervalMs?: number;
}

/** Minimal subset of ExtensionUIContext this plugin uses. */
export interface ExtensionUI {
  notify: (message: string, type?: 'info' | 'warning' | 'error') => void;
}

export const name = 'auto-save';

export function apply(ctx: Context, config: AutoSaveConfig & { extensionUi?: unknown } = {}): void {
  const { enabled = true, intervalMs = 300_000 } = config;
  if (!enabled) return;

  const extUi = config.extensionUi as ExtensionUI | undefined;

  ctx.on('session/event', (_session, event: SessionEvent) => {
    if (event.type !== 'turn/end') return;
    extUi?.notify(`Turn ${event.data.turn} ended — checkpoint saved`);
    ctx.logger.info(`turn %d ended — checkpoint would run here`, event.data.turn);
  });

  // Optional periodic checkpoint. A disposable effect, so the timer stops when
  // the plugin unloads.
  ctx.effect(() => {
    const timer = setInterval(() => {
      ctx.logger.info('periodic checkpoint tick');
      extUi?.notify('periodic checkpoint tick', 'info');
    }, intervalMs);
    return () => clearInterval(timer);
  }, 'plugin-auto-save');
}
