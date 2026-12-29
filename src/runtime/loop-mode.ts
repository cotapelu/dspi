/**
 * Event-driven loop mode — the public surface.
 *
 * One instance serves one `Context`; state is per-agent, so a subagent keeps
 * its own loop and never inherits the parent's. Installation is idempotent per
 * context — the returned disposer removes every listener.
 *
 * The implementation is split: `./loop-mode-core.ts` holds the durable record
 * contract and the pure helpers, `./loop-mode-driver.ts` the LoopMode class,
 * and `./loop-mode-manifest.ts` the hook declaration. This file re-exports
 * the original public API so every existing import site keeps working.
 */

export {
  FIBER_STATE_ACTIVE,
  LOOP_RECORD_TYPE,
  LOOP_ITERATION_DELAY_MS,
  formatLoopStatus,
  isLoopSource,
  loopLimitReached,
  normalizeConfig,
  readLoopRecord,
  renderLoopPrompt,
  type LoopConfig,
  type LoopRecordData,
  type LoopStatus,
} from './loop-mode-core.ts';
export { LoopMode } from './loop-mode-driver.ts';
export { default } from './loop-mode-driver.ts';
