import { describe, expect, it, vi } from 'vitest';
import type { Context } from '@deepseek-ai/cordis';
import { RuntimeTokenMeter } from '../src/runtime/runtime-token-meter.ts';

function makeCtx(service: unknown) {
  return {
    get: vi.fn((key: string) => (key === 'tokenMeter' ? service : undefined)),
  } as unknown as Context;
}

describe('RuntimeTokenMeter', () => {
  it('exposes the mounted token meter', () => {
    const service = { tag: 'tokenMeter' };
    expect(new RuntimeTokenMeter(makeCtx(service)).getMeter()).toBe(service);
  });

  it('gets context pressure from the meter', () => {
    const service = {
      contextPressure: vi.fn().mockReturnValue({ pressureTokens: 5, contextWindow: 100 }),
    };
    const meter = new RuntimeTokenMeter(makeCtx(service));
    expect(meter.getContextPressure({} as never)).toEqual({
      pressureTokens: 5,
      contextWindow: 100,
    });
    expect(service.contextPressure).toHaveBeenCalled();
  });

  it('measures tokens and estimates message tokens', () => {
    const service = {
      measure: vi.fn().mockReturnValue({ inputTokens: 1 }),
      estimateMessage: vi.fn().mockReturnValue(7),
    };
    const meter = new RuntimeTokenMeter(makeCtx(service));
    expect(meter.measureTokens({} as never)).toEqual({ inputTokens: 1 });
    expect(meter.estimateMessageTokens({} as never, {} as never)).toBe(7);
  });

  it('throws when the token meter is absent', () => {
    const meter = new RuntimeTokenMeter(makeCtx(undefined));
    expect(() => meter.getMeter()).toThrow('Token meter unavailable');
  });
});
