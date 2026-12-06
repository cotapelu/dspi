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
import type { Context } from '@deepseek-ai/cordis';
export interface AutoSaveConfig {
    enabled?: boolean;
    intervalMs?: number;
}
export declare const name = "auto-save";
export declare function apply(ctx: Context, config?: AutoSaveConfig): void;
