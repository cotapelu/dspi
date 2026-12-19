/**
 * Runtime Session Log DeepSeek — extracted from Runtime class.
 * Handles incremental log uploads.
 */

import type { Context } from '@deepseek-ai/cordis';

export class RuntimeSessionLogDeepSeek {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get sessionLogDeepSeek(): import('./contract.ts').SessionLogDeepSeekService {
    const svc = this.ctx.get('sessionLogDeepSeek');
    if (!svc)
      throw new Error(
        'Session log DeepSeek service unavailable; deferred plugins not attached yet',
      );
    return svc as import('./contract.ts').SessionLogDeepSeekService;
  }

  /** Get the raw service for getters that need it. */
  getService(): import('./contract.ts').SessionLogDeepSeekService {
    return this.sessionLogDeepSeek;
  }
}
