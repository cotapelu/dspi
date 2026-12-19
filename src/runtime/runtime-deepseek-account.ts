/**
 * Runtime DeepSeek Account — extracted from Runtime class.
 * Handles profile, balance, notifications.
 */

import type { Context } from '@deepseek-ai/cordis';

export class RuntimeDeepSeekAccount {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get deepseekAccount(): import('./contract.ts').DeepSeekAccount {
    const svc = this.ctx.get('deepseekAccount');
    if (!svc) throw new Error('DeepSeek account unavailable; deferred plugins not attached yet');
    return svc as import('./contract.ts').DeepSeekAccount;
  }

  /** Get the raw service for getters that need it. */
  getService(): import('./contract.ts').DeepSeekAccount {
    return this.deepseekAccount;
  }
}
