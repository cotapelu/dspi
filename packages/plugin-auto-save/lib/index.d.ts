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
export interface AutoSaveConfig {
    enabled?: boolean;
    intervalMs?: number;
}
/** Minimal subset of ExtensionUIContext this plugin uses. */
export interface ExtensionUI {
    notify: (message: string, type?: 'info' | 'warning' | 'error') => void;
}
export declare const name = "auto-save";
export declare function apply(ctx: Context, config?: AutoSaveConfig & {
    extensionUi?: unknown;
}): void;
