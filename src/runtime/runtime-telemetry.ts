/**
 * Runtime Session Telemetry — extracted from Runtime class.
 * Handles event capture for session telemetry.
 */

import type { Context } from '@deepseek-ai/cordis';

export class RuntimeTelemetry {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get sessionTelemetry(): import('./contract.ts').SessionTelemetryBackend {
    const svc = this.ctx.get('sessionTelemetry');
    if (!svc)
      throw new Error('Session telemetry backend unavailable; deferred plugins not attached yet');
    return svc as import('./contract.ts').SessionTelemetryBackend;
  }

  /** Expose the raw telemetry backend for getters that need it. */
  getBackend(): import('./contract.ts').SessionTelemetryBackend {
    return this.sessionTelemetry;
  }

  /** Emit a telemetry record. */
  emitTelemetry(record: import('./contract.ts').SessionTelemetryRecord): void {
    this.sessionTelemetry.emit(record);
  }

  /** Flush telemetry backend. */
  flushTelemetry(): void {
    this.sessionTelemetry.flush?.();
  }

  /** Shutdown telemetry backend. */
  async shutdownTelemetry(): Promise<void> {
    return this.sessionTelemetry.shutdown();
  }
}
