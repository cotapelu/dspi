/**
 * Runtime Plugin Recommendations — extracted from Runtime class.
 * Handles official plugin cards.
 */

import type { Context } from '@deepseek-ai/cordis';

export class RuntimePluginRecommendations {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get pluginRecommendations(): import('./contract.ts').PluginRecommendations {
    const svc = this.ctx.get('pluginRecommendations');
    if (!svc)
      throw new Error('Plugin recommendations unavailable; deferred plugins not attached yet');
    return svc as import('./contract.ts').PluginRecommendations;
  }

  /** Get the raw service for getters that need it. */
  getService(): import('./contract.ts').PluginRecommendations {
    return this.pluginRecommendations;
  }
}
