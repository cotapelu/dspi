/**
 * Runtime Action Cards — extracted from Runtime class.
 * Handles interactive action cards.
 */

import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { ToolCallId } from '@deepseek-ai/dsh-llm';
import type { ActionCardId } from '@deepseek-ai/dsh-action-cards';

export class RuntimeActionCards {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get actionCards(): import('./contract.ts').ActionCards {
    const svc = this.ctx.get('actionCards');
    if (!svc)
      throw new Error('Action cards service unavailable; deferred plugins not attached yet');
    return svc;
  }

  /** Expose the raw action cards for getters that need it. */
  getActionCards(): import('./contract.ts').ActionCards {
    return this.actionCards;
  }

  /** Register an action card kind. */
  registerActionCardKind<Details>(
    kind: import('./contract.ts').ActionCardKind<Details>
  ): () => void {
    return this.actionCards.register(kind);
  }

  /** Record an action card decision. */
  recordActionCardDecision(
    agent: Agent,
    decision: import('./contract.ts').ActionCardDecision
  ): void {
    this.actionCards.record(agent, decision);
  }

  /** View action cards for a session. */
  viewActionCards(
    _agent: Agent,
    session: import('@deepseek-ai/dsh-session').Session
  ): import('./contract.ts').ActionCardView {
    return this.actionCards.view(session);
  }

  /** Act on an action card. */
  async actOnActionCard(
    agent: Agent,
    callId: ToolCallId,
    verb: string,
    payload?: Record<string, import('@deepseek-ai/dsh-util-values').JsonValue>
  ): Promise<import('./contract.ts').ActionCardResult> {
    return this.actionCards.act(
      agent,
      callId as unknown as ActionCardId,
      verb,
      payload
    );
  }
}
