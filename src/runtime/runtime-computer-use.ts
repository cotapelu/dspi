/**
 * Runtime Computer Use — extracted from Runtime class.
 * Handles computer use providers.
 */

import type { Context } from '@deepseek-ai/cordis';

export class RuntimeComputerUse {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get computerUse(): import('./contract.ts').ComputerUseRegistry {
    const svc = this.ctx.get('computerUse');
    if (!svc)
      throw new Error('Computer use registry unavailable; deferred plugins not attached yet');
    return svc as import('./contract.ts').ComputerUseRegistry;
  }

  /** Get registered computer use provider name. */
  getProviderName(): string | undefined {
    return this.computerUse.providerName;
  }

  /** Get the raw service for getters that need it. */
  getService(): import('./contract.ts').ComputerUseRegistry {
    return this.computerUse;
  }
}
