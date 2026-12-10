/**
 * App entry for `test/runtime-services.test.ts`.
 *
 * The row must carry the id `dspi` with no `command` in its config, which
 * is what puts `runProfile` on the interactive path (`fullDefer`): only the
 * launcher mounts at boot and every other row activates through
 * `activateDeferredPlugins`. That is the path a real TUI session takes, so
 * probing it here exercises the same row set the app does.
 *
 * It provides `dspiTest` — the service `dsh-schedule` injects; the real app
 * provides `dspiApp` from `src/plugin.ts`. It deliberately declares NO
 * `inject` of its own: the launcher is the row everything else waits on, so
 * listing the 14 core services here would leave it pending until they mount
 * and blow the 5-second per-row activation budget.
 */
import type { Context } from '@deepseek-ai/cordis';

export const name = 'dspi-services-app';

export async function apply(ctx: Context) {
  ctx.provide('dspiTest', { done: Promise.resolve() });
}
