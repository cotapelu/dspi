/**
 * Runtime Plugin Market — extracted from Runtime class.
 * Handles browsing and installing plugins.
 */

import type { Context } from '@deepseek-ai/cordis';

export class RuntimePluginMarket {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get pluginMarket(): import('./contract.ts').PluginMarket {
    const svc = this.ctx.get('pluginMarket');
    if (!svc) throw new Error('Plugin market unavailable; deferred plugins not attached yet');
    return svc as import('./contract.ts').PluginMarket;
  }

  /** List plugin market indexes. */
  listIndexes(): import('./contract.ts').MarketIndexSummary[] {
    return this.pluginMarket.listIndexes();
  }

  /** Get the raw service for getters that need it. */
  getService(): import('./contract.ts').PluginMarket {
    return this.pluginMarket;
  }
}
