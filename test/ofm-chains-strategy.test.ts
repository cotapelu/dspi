import { describe, expect, it } from 'vitest';
import {
  decideLink,
  intersectCapabilities,
  isAdvanceable,
} from '../src/runtime/custom-providers/ofm-provider/chains-strategy.ts';

/**
 * Behavior tests for the chain decision half: capability intersection, the
 * per-request link decision across all five strategies and every failure
 * reason, and the advanceability rule. All inputs are plain objects — the
 * module is pure decision logic over untrusted stored shapes.
 */

const members = [
  { provider: 'p', id: 'a' },
  { provider: 'p', id: 'b' },
  { provider: 'p', id: 'c' },
];

const addr = (member: { provider: string; id: string }) => `${member.provider}/${member.id}`;

describe('intersectCapabilities', () => {
  it('returns an empty contract for an empty chain', () => {
    expect(intersectCapabilities([])).toEqual({});
    expect(intersectCapabilities([null, undefined])).toEqual({});
  });

  it('intersects input kinds — never the union', () => {
    const both = intersectCapabilities([
      { input: ['text', 'image'], contextWindow: 100, maxTokens: 10 },
      { input: ['text', 'image'], contextWindow: 200, maxTokens: 20 },
    ]);
    expect(both.input).toEqual(['text', 'image']);
    const oneTextOnly = intersectCapabilities([
      { input: ['text', 'image'], contextWindow: 100, maxTokens: 10 },
      { input: ['text'], contextWindow: 200, maxTokens: 20 },
    ]);
    expect(oneTextOnly.input).toEqual(['text']);
  });

  it('takes the honest minimum of window and max tokens', () => {
    const caps = intersectCapabilities([
      { contextWindow: 1_000_000, maxTokens: 100 },
      { contextWindow: 128_000, maxTokens: 50 },
    ]);
    expect(caps.contextWindow).toBe(128_000);
    expect(caps.maxTokens).toBe(50);
  });

  it('treats a missing window as unbounded, never dragging the minimum down', () => {
    const caps = intersectCapabilities([{ contextWindow: 500 }, { maxTokens: 20 }]);
    // A missing value becomes MAX_SAFE_INTEGER, so the other member's value wins.
    expect(caps.contextWindow).toBe(500);
    expect(caps.maxTokens).toBe(20);
  });

  it('offers only levels every member supports, falling back to off', () => {
    const withLow = { thinkingLevelMap: { low: 'low', off: 'off' } };
    const withoutOff = { thinkingLevelMap: { low: 'low' } };
    const shared = intersectCapabilities([
      withLow,
      { thinkingLevelMap: { low: 'low', off: 'off' } },
    ]);
    expect(shared.thinkingLevels).toEqual(['off', 'low']);
    // 'low' survives the intersection; 'off' drops (one member's map refuses
    // it). The ['off'] fallback only fires when NO level survives.
    const partial = intersectCapabilities([withLow, withoutOff]);
    expect(partial.thinkingLevels).toEqual(['low']);
  });

  it('treats members without a level map as off-only', () => {
    const caps = intersectCapabilities([
      { contextWindow: 1, maxTokens: 1 },
      { contextWindow: 1, maxTokens: 1, thinkingLevelMap: { low: 'low' } },
    ]);
    expect(caps.thinkingLevels).toEqual(['off']);
  });
});

describe('decideLink — default and user reasons', () => {
  it('starts at index 0 and stamps the last pick', () => {
    const result = decideLink({ chain: { strategy: 'fallback' }, members, request: {} });
    expect(result.index).toBe(0);
    expect(result.state.lastPick).toBe('p/a');
  });

  it('advances past a dead last pick when the last answer came from elsewhere', () => {
    const result = decideLink({
      chain: { strategy: 'fallback' },
      members,
      request: { reason: 'user', state: { index: 1, lastPick: 'p/b' } },
    });
    // p/b is at position 1 → advance to 2; the failure streak counts.
    expect(result.index).toBe(2);
    expect(result.state.walks).toBe(1);
    expect(result.state.turn).toBe(0);
    expect(result.state.lastPick).toBe('p/c');
  });

  it('resets the walk streak when the last pick answered', () => {
    const result = decideLink({
      chain: { strategy: 'fallback' },
      members,
      request: {
        reason: 'user',
        state: { index: 1, lastPick: 'p/b', walks: 2 },
        previous: { model: { provider: 'p', id: 'b' } },
      },
    });
    expect(result.state.walks).toBe(0);
    expect(result.index).toBe(0); // dead path cleared → default user state
  });

  it('never walks past the cap (links - 1)', () => {
    const result = decideLink({
      chain: { strategy: 'fallback' },
      members,
      request: { reason: 'user', state: { index: 1, lastPick: 'p/b', walks: 2 } },
    });
    // walks (2) >= max(1, total-1) = 2 → the dead pick is forgiven.
    expect(result.index).toBe(0);
  });

  it('ignores an empty last pick', () => {
    const result = decideLink({
      chain: { strategy: 'fallback' },
      members,
      request: { reason: 'user', state: { index: 2, lastPick: '' } },
    });
    expect(result.index).toBe(0);
  });

  it('advances on an authoritative pi failure that is advanceable', () => {
    const result = decideLink({
      chain: { strategy: 'fallback' },
      members,
      request: {
        reason: 'user',
        failed: { model: { provider: 'p', id: 'c' }, message: { errorMessage: '429 rate limit' } },
      },
    });
    // p/c is last → wraps to 0.
    expect(result.index).toBe(0);
    expect(result.state.walks).toBe(1);
  });

  it('does not move the chain for a context overflow failure', () => {
    const result = decideLink({
      chain: { strategy: 'fallback' },
      members,
      request: {
        reason: 'user',
        failed: {
          model: { provider: 'p', id: 'c' },
          message: { errorMessage: 'context length exceeded' },
        },
      },
    });
    expect(result.index).toBe(0);
    expect(result.state.walks).toBe(0);
  });

  it('advances on a retry reason when the dead pick is known', () => {
    const result = decideLink({
      chain: { strategy: 'fallback' },
      members,
      request: { reason: 'retry', state: { index: 0, lastPick: 'p/a', turn: 4 } },
    });
    expect(result.index).toBe(1);
    expect(result.state.turn).toBe(4); // retry keeps the turn counter
  });

  it('stays on the answering link for a continuation', () => {
    const result = decideLink({
      chain: { strategy: 'fallback' },
      members,
      request: {
        reason: 'continuation',
        state: { index: 0 },
        previous: { model: { provider: 'p', id: 'b' } },
      },
    });
    expect(result.index).toBe(1);
  });

  it('leaves the state untouched when a continuation has no member address', () => {
    const result = decideLink({
      chain: { strategy: 'fallback' },
      members,
      request: {
        reason: 'continuation',
        state: { index: 2 },
        previous: { model: { provider: 'other', id: 'x' } },
      },
    });
    expect(result.index).toBe(2);
  });

  it('falls back to the last non-error assistant message for the previous address', () => {
    const result = decideLink({
      chain: { strategy: 'fallback' },
      members,
      request: {
        reason: 'user',
        state: { index: 1, lastPick: 'p/b' },
        messages: [
          { role: 'assistant', provider: 'p', id: 'x', stopReason: 'error' },
          { role: 'user', content: 'hi' },
          { role: 'assistant', provider: 'p', model: 'b', stopReason: 'stop' },
        ],
      },
    });
    // The transcript says p/b answered last → the streak resets, no dead pick.
    expect(result.state.walks).toBe(0);
    expect(result.index).toBe(0);
  });
});

describe('decideLink — smart family', () => {
  const quotaFor = (
    address: string,
    windows: {
      remainingPercent: number;
      kind?: string;
      resetsAt?: string;
      windowSeconds?: number;
    }[]
  ) => ({ [address]: { status: 'ok', checkedAt: new Date().toISOString(), windows } });

  it('prefers a known member over an unknown one', () => {
    const now = Date.now();
    const reset = new Date(now + 3_600_000).toISOString();
    const result = decideLink({
      chain: { strategy: 'smart' },
      members,
      request: {
        reason: 'user',
        quota: quotaFor('p/a', [{ remainingPercent: 80, resetsAt: reset }]),
      },
    });
    expect(result.index).toBe(0); // p/a known beats p/b/p/c unknown
  });

  it('filters exhausted members out of the pick', () => {
    const result = decideLink({
      chain: { strategy: 'smart' },
      members,
      request: {
        reason: 'user',
        quota: {
          'p/a': {
            status: 'ok',
            checkedAt: new Date().toISOString(),
            windows: [{ remainingPercent: 0, resetsAt: new Date().toISOString() }],
          },
        },
      },
    });
    expect(result.index).not.toBe(0);
  });

  it('ignores stale, future, or malformed quota readings', () => {
    const old = new Date(Date.now() - 20 * 60_000).toISOString();
    const future = new Date(Date.now() + 5 * 60_000).toISOString();
    const result = decideLink({
      chain: { strategy: 'smart' },
      members,
      request: {
        reason: 'user',
        quota: {
          'p/a': { status: 'ok', checkedAt: old, windows: [{ remainingPercent: 50 }] },
          'p/b': { status: 'error', checkedAt: new Date().toISOString(), windows: [] },
          'p/c': {
            status: 'ok',
            checkedAt: future,
            windows: [{ remainingPercent: 150 }],
          },
        },
      },
    });
    // None of the three readings is usable → all unknown → index order wins.
    expect(result.index).toBe(0);
  });

  it('orders usage ascending and treats malformed usage as unknown', () => {
    const result = decideLink({
      chain: { strategy: 'usage' },
      members,
      request: { reason: 'user', usage: { 'p/c': 5, 'p/a': -1, 'p/b': Number.POSITIVE_INFINITY } },
    });
    // Only p/c has a usable usage number.
    expect(result.index).toBe(2);
  });

  it('orders pace descending by weekly runway', () => {
    const now = Date.now();
    const resetFar = new Date(now + 10 * 3_600_000).toISOString();
    const resetSoon = new Date(now + 3_600_000).toISOString();
    const result = decideLink({
      chain: { strategy: 'pace' },
      members,
      request: {
        reason: 'user',
        quota: {
          'p/a': {
            status: 'ok',
            checkedAt: new Date().toISOString(),
            windows: [{ remainingPercent: 10, kind: 'weekly', resetsAt: resetFar }],
          },
          'p/b': {
            status: 'ok',
            checkedAt: new Date().toISOString(),
            windows: [{ remainingPercent: 90, kind: 'weekly', resetsAt: resetSoon }],
          },
        },
      },
    });
    // pace = percent-per-hour until reset: p/b 90/1h beats p/a 10/10h.
    expect(result.index).toBe(1);
  });

  it('falls back to index 0 when every member is exhausted', () => {
    const dead = {
      status: 'ok',
      checkedAt: new Date().toISOString(),
      windows: [{ remainingPercent: 0 }],
    };
    const result = decideLink({
      chain: { strategy: 'smart' },
      members,
      request: { reason: 'user', quota: { 'p/a': dead, 'p/b': dead, 'p/c': dead } },
    });
    expect(result.index).toBe(0);
  });
});

describe('decideLink — round-robin', () => {
  it('rotates the cursor and resets the window at the sticky limit', () => {
    const chain = { strategy: 'round-robin', stickyLimit: 2 };
    const first = decideLink({
      chain,
      members,
      request: { reason: 'user', state: {} },
    });
    expect(first.index).toBe(0);
    expect(first.state.windowTurn).toBe(1);
    expect(first.state.turn).toBe(1);

    // lastPick cleared: otherwise the previous turn's pick counts as a dead
    // address (no `previous` answer in this harness) and the dead path runs
    // ahead of the rotation. This test isolates the rotation itself.
    const second = decideLink({
      chain,
      members,
      request: { reason: 'user', state: { ...first.state, lastPick: '' } },
    });
    // The window fills on the second turn; the cursor advances for the NEXT
    // pick, and the window counter resets.
    expect(second.index).toBe(0);
    expect(second.state.windowTurn).toBe(0);
    expect(second.state.cursor).toBe(1);

    const third = decideLink({
      chain,
      members,
      request: { reason: 'user', state: { ...second.state, lastPick: '' } },
    });
    expect(third.index).toBe(1); // cursor 1 → the rotated pick
    expect(third.state.cursor).toBe(1);
    expect(third.state.windowTurn).toBe(1);
  });

  it('treats a missing cursor as zero', () => {
    const result = decideLink({
      chain: { strategy: 'round-robin', stickyLimit: 3 },
      members,
      request: { reason: 'user', state: { index: 2 } },
    });
    expect(result.index).toBe(0);
    expect(result.state.windowTurn).toBe(1);
  });
});

describe('isAdvanceable', () => {
  it('refuses non-objects and aborts', () => {
    expect(isAdvanceable(null)).toBe(false);
    expect(isAdvanceable('quota error')).toBe(false);
    expect(isAdvanceable({ stopReason: 'aborted' })).toBe(false);
  });

  it('refuses context-length failures in both spellings', () => {
    expect(isAdvanceable({ errorMessage: 'context length exceeded' })).toBe(false);
    expect(isAdvanceable({ errorMessage: 'context window overflow detected' })).toBe(false);
    expect(isAdvanceable({ errorMessage: 'Context Length Exceeded: 200000 tokens' })).toBe(false);
  });

  it('advances for quota, region, and transport failures', () => {
    expect(isAdvanceable({ errorMessage: '429 FreeUsageLimitError' })).toBe(true);
    expect(isAdvanceable({ errorMessage: 'RegionError: not available' })).toBe(true);
    expect(isAdvanceable({ errorMessage: 'socket hang up' })).toBe(true);
    expect(isAdvanceable({})).toBe(true); // no message at all still advances
  });
});
