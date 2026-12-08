/**
 * App entry for `test/runtime-services.test.ts`.
 *
 * The row must carry the id `lazydsh` with no `command` in its config, which
 * is what puts `runProfile` on the interactive path (`fullDefer`): only the
 * launcher mounts at boot and every other row activates through
 * `activateDeferredPlugins`. That is the path a real TUI session takes, so
 * probing it here exercises the same row set the app does.
 *
 * It provides `lazydshTest` — the service `dsh-schedule` injects; the real app
 * provides `lazydshApp` from `src/plugin.ts`. It deliberately declares NO
 * `inject` of its own: the launcher is the row everything else waits on, so
 * listing the 14 core services here would leave it pending until they mount
 * and blow the 5-second per-row activation budget.
 */
import type { Context } from '@deepseek-ai/cordis';

export const name = 'lazydsh-services-app';

export async function apply(ctx: Context) {
  ctx.provide('lazydshTest', { done: Promise.resolve() });
}
