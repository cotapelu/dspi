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
export const name = 'auto-save';
export function apply(ctx, config = {}) {
    const { enabled = true, intervalMs = 300_000 } = config;
    if (!enabled)
        return;
    const extUi = config.extensionUi;
    ctx.on('session/event', (_session, event) => {
        if (event.type !== 'turn/end')
            return;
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
