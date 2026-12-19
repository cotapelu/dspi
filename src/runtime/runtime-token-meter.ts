/**
 * Runtime Token Meter — extracted from Runtime class.
 * Handles context pressure and token measurement.
 */

import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';

export class RuntimeTokenMeter {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get tokenMeter(): import('./contract.ts').TokenMeter {
    const svc = this.ctx.get('tokenMeter');
    if (!svc) throw new Error('Token meter unavailable; deferred plugins not attached yet');
    return svc as import('./contract.ts').TokenMeter;
  }

  /** Expose the raw token meter for getters that need it. */
  getMeter(): import('./contract.ts').TokenMeter {
    return this.tokenMeter;
  }

  /** Get context pressure. */
  getContextPressure(
    agent: Agent,
  ): Pick<import('./contract.ts').ContextPressureProjection, 'pressureTokens' | 'contextWindow'> {
    return this.tokenMeter.contextPressure(agent.session);
  }

  /** Measure token usage. */
  measureTokens(
    agent: Agent,
    requestHeader?: import('@deepseek-ai/dsh-session').EpochHeader,
  ): import('./contract.ts').TokenMeasurement {
    return this.tokenMeter.measure(agent.session, requestHeader);
  }

  /** Estimate message tokens. */
  estimateMessageTokens(agent: Agent, message: import('@deepseek-ai/dsh-llm').Message): number {
    return this.tokenMeter.estimateMessage(message);
  }
}
