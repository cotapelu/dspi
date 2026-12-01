/**
 * @lazydsh/plugin-auto-save — Example custom plugin
 *
 * Demonstrates how to add a new plugin without touching lazydsh source code.
 * Just register it in config/custom-plugins.json.
 *
 * Note: plugins log through `ctx.logger`, never `console.log` — the TUI owns
 * the terminal and captures `ctx.logger` into `$DSH_HOME/cache/lazydsh/tui.log`,
 * while raw `console.*` corrupts the chat area.
 *
 * @module @lazydsh/plugin-auto-save
 */

import type { Context } from "@deepseek-ai/cordis";
import type { SessionEvent } from "@deepseek-ai/dsh-session";

export interface AutoSaveConfig {
  enabled?: boolean;
  intervalMs?: number;
}

export const name = "auto-save";

export function apply(ctx: Context, config: AutoSaveConfig = {}): void {
  const { enabled = true, intervalMs = 300_000 } = config;
  if (!enabled) return;

  ctx.on("session/event", (_session, event: SessionEvent) => {
    if (event.type !== "turn/end") return;
    // Replace with the real checkpoint call for your deployment.
    ctx.logger.info(`turn %d ended — checkpoint would run here`, event.data.turn);
  });

  // Optional periodic checkpoint. A disposable effect, so the timer stops when
  // the plugin unloads.
  ctx.effect(() => {
    const timer = setInterval(() => {
      ctx.logger.info("periodic checkpoint tick");
    }, intervalMs);
    return () => clearInterval(timer);
  }, "plugin-auto-save");
}
