/**
 * Context factory — replaces the `{ ...st } as UIContext` spread in `ui.ts`.
 *
 * Why this exists: `{ ...st }` copies the *values* of the state object at that
 * instant. Reference-typed fields (components, arrays, Maps) still alias, so
 * they behaved correctly; every **primitive** field (`busyDepth`, `running`,
 * `stats`, `bashContext`, …) became a private slot on `ctx`, and any
 * `ctx.stats = X` written by an extracted module landed in that dead slot while
 * the orchestrator kept reading `st.stats`. `/status` is the visible case: the
 * panel got the fresh snapshot but the footer's limits never did.
 *
 * The factory defines one accessor per state key forwarded to `state`, so a
 * read or a write through `ctx` is literally a read or a write on `state` — one
 * source of truth, call sites unchanged.
 */

import type { UIState } from './ui-types.ts';

/** A constructed context: the state surface plus the `st` back-reference. */
export type AliasedContext = UIState & { readonly st: UIState };

/**
 * Every `UIState` key.
 *
 * Declared as a value (the runtime check needs it) but locked to the interface
 * by `satisfies`, so the compiler rejects the file when a field is added to
 * `UIState` and this list is not updated — the duplication cannot drift.
 */
const UI_STATE_KEYS = [
  'toolLog',
  'route',
  'resume',
  'resumeDirectory',
  'commands',
  'stats',
  'pendingFiles',
  'liveAssistant',
  'hideThinkingBlock',
  'busyDepth',
  'starting',
  'startupFailed',
  'checkingAuth',
  'blockedPrompt',
  'announcedAuth',
  'running',
  'closing',
  'stopping',
  'submittingQueued',
  'continuationId',
  'pendingStartupConnection',
  'decision',
  'askQueue',
  'selecting',
  'overlayHandles',
  'overlayPanels',
  'bashContext',
  'uiSettings',
  'themeSetting',
  'lastAssistant',
] as const satisfies readonly (keyof UIState)[];

/**
 * Build a context whose state keys alias `state` exactly.
 *
 * A missing key is reported here — at construction, with a complete message —
 * instead of surfacing later as a `TypeError` deep inside a module.
 */
export function createAliasedContext(state: UIState): AliasedContext {
  const ctx = {} as Record<string, unknown>;
  const store = state as unknown as Record<string, unknown>;
  for (const key of Object.keys(state))
    Object.defineProperty(ctx, key, {
      enumerable: true,
      configurable: true,
      get: () => store[key],
      set: (value: unknown) => {
        store[key] = value;
      },
    });
  // The back-reference the extracted modules already use (`ctx.st.*`).
  // Plain writable property, NOT a read-only one: `ui.ts` finishes the context
  // with `Object.assign(ctx, { …, st, … })`, and Object.assign uses [[Set]], so
  // an accessor-less non-writable property throws "Cannot assign to read only
  // property 'st'" in strict mode (every ESM module).
  Object.defineProperty(ctx, 'st', {
    enumerable: true,
    configurable: true,
    writable: true,
    value: state,
  });
  const missing = UI_STATE_KEYS.filter((key) => !(key in ctx));
  if (missing.length > 0)
    throw new Error(`lazydsh: context is missing state fields: ${missing.join(', ')}`);
  return ctx as unknown as AliasedContext;
}
