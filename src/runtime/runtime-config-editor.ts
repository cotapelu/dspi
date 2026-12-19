/**
 * Runtime Config Editor — extracted from Runtime class.
 * Handles persistent profile configuration edits.
 */

import type { Context } from '@deepseek-ai/cordis';

export class RuntimeConfigEditor {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get configEditor(): import('./contract.ts').ConfigEditor {
    const svc = this.ctx.get('configEditor');
    if (!svc) throw new Error('Config editor unavailable; deferred plugins not attached yet');
    return svc as import('./contract.ts').ConfigEditor;
  }

  /** Get the raw service for getters that need it. */
  getService(): import('./contract.ts').ConfigEditor {
    return this.configEditor;
  }
}
