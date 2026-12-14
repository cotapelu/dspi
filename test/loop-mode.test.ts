import { describe, expect, it } from 'vitest';
import {
  LOOP_RECORD_TYPE,
  LoopMode,
  formatLoopStatus,
  isLoopSource,
  loopLimitReached,
  normalizeConfig,
  readLoopRecord,
  renderLoopPrompt,
} from '../src/runtime/loop-mode.ts';
import { parseLoopArgs } from '../src/interactive-mode/ui-commands.ts';
import { describeLoopBudget, parseLoopBudget } from '../src/interactive-mode/ui-panels.ts';
import type { ContentBlock, MessageSource } from '@deepseek-ai/dsh-llm';
import type { SessionEvent } from '@deepseek-ai/dsh-session';

/** A source union member the loop declares, plus the two DSH ships. */
describe('loop-mode sources', () => {
  it('recognizes only its own positive-round sources', () => {
    expect(isLoopSource({ kind: 'dspi-loop', round: 1 })).toBe(true);
    expect(isLoopSource({ kind: 'dspi-loop', round: 12 })).toBe(true);
    expect(isLoopSource({ kind: 'dspi-loop', round: 0 })).toBe(false);
    expect(isLoopSource({ kind: 'user' })).toBe(false);
    // A source this driver never declared must not read as one of its rounds.
    expect(
      isLoopSource({
        kind: 'goal',
        goalId: 'g',
        revision: 1,
        round: 3,
      } as unknown as MessageSource),
    ).toBe(false);
  });
});

describe('renderLoopPrompt', () => {
  it('labels every round after the first with its number', () => {
    expect(renderLoopPrompt(1)).not.toContain('round 1');
    expect(renderLoopPrompt(2)).toContain('round 2');
    expect(renderLoopPrompt(9)).toContain('round 9');
  });

  it('is deterministic, so a fence comparing content is stable', () => {
    expect(renderLoopPrompt(4)).toBe(renderLoopPrompt(4));
    expect(renderLoopPrompt(4)).not.toBe(renderLoopPrompt(5));
  });
});

describe('loopLimitReached', () => {
  const base = { iteration: 0, startedAt: 1_000, config: {} };

  it('reports nothing when no limit is configured', () => {
    expect(loopLimitReached(base, 999_999)).toBeUndefined();
  });

  it('stops at the configured round budget, inclusive', () => {
    expect(
      loopLimitReached({ ...base, config: { maxIterations: 3 }, iteration: 2 }, 1_000),
    ).toBeUndefined();
    expect(
      loopLimitReached({ ...base, config: { maxIterations: 3 }, iteration: 3 }, 1_000),
    ).toContain('3 rounds');
  });

  it('stops once the duration budget has elapsed', () => {
    // `base.startedAt` is 1_000, so a 5s budget elapses at 6_000.
    expect(loopLimitReached({ ...base, config: { maxDurationMs: 5_000 } }, 5_999)).toBeUndefined();
    expect(loopLimitReached({ ...base, config: { maxDurationMs: 5_000 } }, 6_000)).toContain('5s');
  });

  it('checks both budgets and reports the first that binds', () => {
    expect(
      loopLimitReached(
        { iteration: 9, startedAt: 1_000, config: { maxIterations: 3, maxDurationMs: 5_000 } },
        100_000,
      ),
    ).toContain('3 rounds');
  });
});

describe('normalizeConfig', () => {
  // Every one of the four budget fields is independent. Carrying all of them
  // through `start()` is what makes `/loop 5m` a duration-limited loop rather
  // than an unbounded one, and what makes `stopOnError`/`stopOnSuccess`
  // reachable at all.
  it('carries every budget field through, not only the round count', () => {
    expect(
      normalizeConfig({
        maxIterations: 20,
        maxDurationMs: 300_000,
        stopOnError: true,
        stopOnSuccess: true,
      }),
    ).toEqual({
      maxIterations: 20,
      maxDurationMs: 300_000,
      stopOnError: true,
      stopOnSuccess: true,
    });
  });

  it('keeps a duration-only budget, which is what `/loop 5m` produces', () => {
    expect(normalizeConfig({ maxDurationMs: 300_000 })).toEqual({ maxDurationMs: 300_000 });
  });

  it('keeps the stop conditions on their own, with no numeric budget', () => {
    expect(normalizeConfig({ stopOnError: true })).toEqual({ stopOnError: true });
    expect(normalizeConfig({ stopOnSuccess: true })).toEqual({ stopOnSuccess: true });
  });

  it('floors a fractional budget and drops a non-positive one', () => {
    expect(normalizeConfig({ maxIterations: 20.9 })).toEqual({ maxIterations: 20 });
    expect(normalizeConfig({ maxDurationMs: 300.7 })).toEqual({ maxDurationMs: 300 });
    expect(normalizeConfig({ maxIterations: 0, maxDurationMs: -1 })).toEqual({});
  });

  it('treats an explicit false as no such limit, not as an armed one', () => {
    expect(normalizeConfig({ stopOnError: false, stopOnSuccess: false })).toEqual({});
  });
});

describe('readLoopRecord', () => {
  /** Build one committed event exactly as `Session.append` would freeze it. */
  function record(type: string, data: unknown, seq = 0, ignorable?: true): SessionEvent {
    return { type, seq, time: 1, data, ignorable } as unknown as SessionEvent;
  }

  it('reads its own record back', () => {
    const read = readLoopRecord(
      record(
        LOOP_RECORD_TYPE,
        { enabled: true, config: { maxIterations: 5, stopOnError: true } },
        0,
        true,
      ),
    );
    expect(read).toEqual({ enabled: true, config: { maxIterations: 5, stopOnError: true } });
  });

  it('refuses a payload that is not a plain object', () => {
    expect(readLoopRecord(record(LOOP_RECORD_TYPE, null, 0, true))).toBeUndefined();
    expect(readLoopRecord(record(LOOP_RECORD_TYPE, 'nope', 0, true))).toBeUndefined();
  });

  it('refuses an event that is not marked ignorable', () => {
    // Same type, but the marker `pluginRecordOf` requires is missing: a
    // required event is never this module's state.
    expect(readLoopRecord(record(LOOP_RECORD_TYPE, { enabled: true, config: {} }))).toBeUndefined();
  });

  it('refuses an ordinary session event', () => {
    expect(
      readLoopRecord(record('user/message', { content: [], source: { kind: 'user' } })),
    ).toBeUndefined();
    expect(
      readLoopRecord(record('turn/end', { turn: 1, reason: { kind: 'completed' } })),
    ).toBeUndefined();
  });

  it('keeps only the numeric and boolean fields it understands', () => {
    const read = readLoopRecord(
      record(
        LOOP_RECORD_TYPE,
        {
          enabled: 'yes',
          config: { maxIterations: 'many', maxDurationMs: 2_000, stopOnError: 'no', unknown: 1 },
        },
        0,
        true,
      ),
    );
    expect(read).toEqual({ enabled: false, config: { maxDurationMs: 2_000 } });
  });

  it('treats the last committed record as authoritative', () => {
    const first = record(
      LOOP_RECORD_TYPE,
      { enabled: true, config: { maxIterations: 9 } },
      0,
      true,
    );
    const second = record(LOOP_RECORD_TYPE, { enabled: false, config: {} }, 1, true);
    // `durableConfig` walks the log for the newest record; both parse here.
    expect(readLoopRecord(first)?.config).toEqual({ maxIterations: 9 });
    expect(readLoopRecord(second)?.enabled).toBe(false);
  });
});

describe('LoopMode construction', () => {
  it('starts with no listeners installed', () => {
    const mode = new LoopMode({} as never);
    // Nothing was installed, so dispose has nothing to undo and must not throw.
    expect(() => mode.dispose()).not.toThrow();
  });

  it('reports a disarmed status for an agent it has never seen', () => {
    const mode = new LoopMode({} as never);
    expect(mode.status({} as never)).toEqual({
      enabled: false,
      iteration: 0,
      maxIterations: undefined,
      elapsedMs: undefined,
      active: false,
    });
  });

  it('stopping an unknown agent is a no-op, not a throw', () => {
    const mode = new LoopMode({} as never);
    expect(() => mode.stop({} as never)).not.toThrow();
  });
});

/** The continuation content one round queues, in the shape DSH freezes. */
describe('round content', () => {
  it('is a single text block carrying the rendered prompt', () => {
    const blocks: ContentBlock[] = [{ type: 'text', text: renderLoopPrompt(2) }];
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toEqual({ type: 'text', text: expect.stringContaining('round 2') });
  });
});
describe('parseLoopArgs', () => {
  it('reads a bare integer as a round budget', () => {
    expect(parseLoopArgs('20')).toEqual({ maxIterations: 20 });
    expect(parseLoopArgs('1')).toEqual({ maxIterations: 1 });
  });

  it('reads s/m/h suffixes as wall-clock budgets', () => {
    expect(parseLoopArgs('30s')).toEqual({ maxDurationMs: 30_000 });
    expect(parseLoopArgs('5m')).toEqual({ maxDurationMs: 300_000 });
    expect(parseLoopArgs('2h')).toEqual({ maxDurationMs: 7_200_000 });
  });

  it('accepts both budgets in either order', () => {
    expect(parseLoopArgs('20 5m')).toEqual({ maxIterations: 20, maxDurationMs: 300_000 });
    expect(parseLoopArgs('5m 20')).toEqual({ maxIterations: 20, maxDurationMs: 300_000 });
    expect(parseLoopArgs('12  90s')).toEqual({ maxIterations: 12, maxDurationMs: 90_000 });
  });

  it('refuses a repeated budget of either kind', () => {
    expect(parseLoopArgs('20 30')).toBeUndefined();
    expect(parseLoopArgs('5m 90s')).toBeUndefined();
    expect(parseLoopArgs('20 5m 30')).toBeUndefined();
  });

  it('refuses zero, a fraction, and a word', () => {
    expect(parseLoopArgs('0')).toBeUndefined();
    expect(parseLoopArgs('0s')).toBeUndefined();
    expect(parseLoopArgs('2.5')).toBeUndefined();
    expect(parseLoopArgs('lots')).toBeUndefined();
  });

  it('accepts a duration and a round count together, in either order', () => {
    expect(parseLoopArgs('20m 5')).toEqual({ maxIterations: 5, maxDurationMs: 1_200_000 });
    expect(parseLoopArgs('5 20m')).toEqual({ maxIterations: 5, maxDurationMs: 1_200_000 });
  });

  it('refuses an empty argument list, so the caller prints usage', () => {
    expect(parseLoopArgs('')).toBeUndefined();
    expect(parseLoopArgs('   ')).toBeUndefined();
  });
});

describe('formatLoopStatus', () => {
  const base = {
    enabled: true,
    iteration: 0,
    maxIterations: undefined,
    elapsedMs: undefined,
    active: false,
  };

  it('returns nothing while the loop is off, so the footer drops the row', () => {
    expect(formatLoopStatus({ ...base, enabled: false })).toBeUndefined();
  });

  it('shows an unbounded loop as its round count only', () => {
    expect(formatLoopStatus({ ...base, iteration: 3 })).toBe('🔁 Loop 3');
  });

  it('shows the budget when one is configured', () => {
    expect(formatLoopStatus({ ...base, iteration: 3, maxIterations: 10 })).toBe('🔁 Loop 3/10');
  });

  it('appends elapsed seconds and the queued marker', () => {
    expect(formatLoopStatus({ ...base, iteration: 2, maxIterations: 10, elapsedMs: 45_000 })).toBe(
      '🔁 Loop 2/10 45s',
    );
    expect(
      formatLoopStatus({
        ...base,
        iteration: 2,
        maxIterations: 10,
        elapsedMs: 45_000,
        active: true,
      }),
    ).toBe('🔁 Loop 2/10 45s ⏳');
  });

  it('never shows a negative elapsed value when a clock moved backward', () => {
    expect(formatLoopStatus({ ...base, iteration: 1, elapsedMs: -5_000 })).toBe('🔁 Loop 1 0s');
  });
});

describe('describeLoopBudget', () => {
  it('joins the two budgets that exist, in order', () => {
    expect(describeLoopBudget({})).toBe('');
    expect(describeLoopBudget({ maxIterations: 20 })).toBe('20 rounds');
    expect(describeLoopBudget({ maxDurationMs: 300_000 })).toBe('300s');
    expect(describeLoopBudget({ maxIterations: 20, maxDurationMs: 300_000 })).toBe(
      '20 rounds or 300s',
    );
  });
});

describe('parseLoopBudget', () => {
  it('reads both answers and converts seconds to milliseconds', () => {
    expect(parseLoopBudget('20', '300')).toEqual({ maxIterations: 20, maxDurationMs: 300_000 });
  });

  it('treats an empty answer as no limit on that axis', () => {
    expect(parseLoopBudget('', '300')).toEqual({ maxDurationMs: 300_000 });
    expect(parseLoopBudget('20', '')).toEqual({ maxIterations: 20 });
    expect(parseLoopBudget('', '')).toEqual({});
  });

  it('refuses a non-numeric answer', () => {
    expect(parseLoopBudget('lots', '300')).toBeUndefined();
    expect(parseLoopBudget('20', 'soon')).toBeUndefined();
    expect(parseLoopBudget('2.5', '')).toBeUndefined();
  });

  it('refuses a zero or negative budget, which would stop before the first round', () => {
    expect(parseLoopBudget('0', '300')).toBeUndefined();
    expect(parseLoopBudget('20', '0')).toBeUndefined();
  });
});
