/**
 * Runtime PTC — extracted from Runtime class.
 * Handles executing model-written programs.
 */

import type { Context } from '@deepseek-ai/cordis';

export class RuntimePtc {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get ptcRuntime(): import('./contract.ts').PtcRuntime {
    const svc = this.ctx.get('ptcRuntime');
    if (!svc) throw new Error('PTC runtime unavailable; deferred plugins not attached yet');
    return svc as import('./contract.ts').PtcRuntime;
  }

  /** Get PTC runtime language. */
  getLanguage(): string {
    return this.ptcRuntime.language;
  }

  /** Get the raw service for getters that need it. */
  getService(): import('./contract.ts').PtcRuntime {
    return this.ptcRuntime;
  }
}
