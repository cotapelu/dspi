/**
 * Runtime Run type contracts — the small state shapes shared by the turn
 * execution in ./runtime-run.ts. Pure types, no runtime imports.
 */

type SessionEvent = import('@deepseek-ai/dsh-session').SessionEvent;

/** The per-turn opening bookkeeping: command input flag, concurrency scope,
 * collected events, mutable run state, and disposers for the turn. */
export interface RunOpening {
  commandInput: boolean;
  concurrent: boolean;
  scope: { signal: AbortSignal; release(): void } | undefined;
  events: SessionEvent[];
  state: RunState;
  disposers: (() => void)[];
}

/** Mutable state one turn carries through auth retry and failure paths. */
export interface RunState {
  retriedAuth: boolean;
  commandAuthDisabled: boolean;
  failure?: Error;
}
