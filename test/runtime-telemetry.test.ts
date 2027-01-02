import { describe, expect, it, vi } from 'vitest';
import type { Context } from '@deepseek-ai/cordis';
import { RuntimeTelemetry } from '../src/runtime/runtime-telemetry.ts';

function makeCtx(service: unknown) {
  return {
    get: vi.fn((key: string) => (key === 'sessionTelemetry' ? service : undefined)),
  } as unknown as Context;
}

describe('RuntimeTelemetry', () => {
  it('exposes the mounted backend', () => {
    const service = { tag: 'sessionTelemetry' };
    expect(new RuntimeTelemetry(makeCtx(service)).getBackend()).toBe(service);
  });

  it('emits, flushes and shuts down through the backend', async () => {
    const service = {
      emit: vi.fn(),
      flush: vi.fn(),
      shutdown: vi.fn().mockResolvedValue(undefined),
    };
    const telemetry = new RuntimeTelemetry(makeCtx(service));
    const record = { type: 'x' };
    telemetry.emitTelemetry(record as never);
    expect(service.emit).toHaveBeenCalledWith(record);
    telemetry.flushTelemetry();
    expect(service.flush).toHaveBeenCalled();
    await telemetry.shutdownTelemetry();
    expect(service.shutdown).toHaveBeenCalled();
  });

  it('throws when the backend is absent', () => {
    const telemetry = new RuntimeTelemetry(makeCtx(undefined));
    expect(() => telemetry.getBackend()).toThrow('Session telemetry backend unavailable');
  });
});
