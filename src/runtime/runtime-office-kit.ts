/**
 * Runtime Office Kit — extracted from Runtime class.
 * Handles document conversion, rendering, recalculation.
 */

import type { Context } from '@deepseek-ai/cordis';

export class RuntimeOfficeKit {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get officeKit(): import('./contract.ts').OfficeKit {
    const svc = this.ctx.get('officeKit');
    if (!svc) throw new Error('Office Kit unavailable; deferred plugins not attached yet');
    return svc as import('./contract.ts').OfficeKit;
  }

  /** Get the raw service for getters that need it. */
  getService(): import('./contract.ts').OfficeKit {
    return this.officeKit;
  }
}
