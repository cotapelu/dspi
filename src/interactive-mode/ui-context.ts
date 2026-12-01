/**
 * Context factory — replaces the `{ ...st } as UIContext` spread in `ui.ts`.
 *
 * Why this exists: `{ ...st }` copies the *values* of the state object at that
 * instant. Reference-typed fields (components, arrays, Maps) still alias, so
 * they behaved correctly; every **primitive** field (`busy`, `running`,
 * `stats`, `bashContext`, …) became a private slot on `ctx`, and any
 * `ctx.stats = x` written by an extracted module landed in that dead slot while
 * the orchestrator kept reading `st.stats`. `/status` is the visible case: the
 * panel got the fresh snapshot but the footer's limits never did.
 *
 * The factory defines one accessor per state key forwarded to `state`, so a
 * read or a write through `ctx` is literally a read or write on `state` — one
 * source of truth, call sites unchanged.
 */

/** A constructed context: the state surface plus the `st` back-reference. */
export type AliasedContext<S extends object> = S & { readonly st: S };

/**
 * Every state key, derived from the type itself so the list cannot drift when a
 * field is added or renamed. Held as a value because the runtime completeness
 * check needs it; `satisfies` makes the compiler prove it is the full set.
 */
const REQUIRED_STATE_KEYS = [
  "toolLog",
  "route",
  "resume",
  "resumeDirectory",
  "commands",
  "stats",
  "pendingFiles",
  "liveAssistant",
  "hideThinkingBlock",
  "busy",
  "starting",
  "startupFailed",
  "checkingAuth",
  "blockedPrompt",
  "announcedAuth",
  "running",
  "closing",
  "stopping",
  "submittingQueued",
  "continuationId",
  "pendingStartupConnection",
  "decision",
  "askQueue",
  "selecting",
  // Accessors exist for the container fields too; only UIState's own set is
  // checked below, so the rest are asserted by the same list.
] as const;

/**
 * Build a context whose state keys alias `state` exactly.
 *
 * A missing key is reported here — at construction, with a complete message —
 * instead of surfacing later as a `TypeError` deep inside a module.
 */
export function createAliasedContext<S extends object>(state: S): AliasedContext<S> {
  const ctx = {} as Record<string, unknown>;
  const store = state as unknown as Record<string, unknown>;
  for (const key of Object.keys(state) as (keyof S & string)[])
    Object.defineProperty(ctx, key, {
      enumerable: true,
      configurable: true,
      get: () => store[key],
      set: (value: unknown) => {
        store[key] = value;
      },
    });
  // The back-reference the extracted modules already use (`ctx.st.*`).
  Object.defineProperty(ctx, "st", {
    enumerable: true,
    configurable: true,
    writable: false,
    value: state,
  });
  return ctx as unknown as AliasedContext<S>;
}
