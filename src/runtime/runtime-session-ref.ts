/**
 * Runtime Session Reference — extracted from Runtime class.
 * Handles cross-session references.
 */

import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { SessionReferenceResolver } from './contract.ts';
import { traceDelegateOperation } from './operation-trace.ts';

export class RuntimeSessionRef {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get sessionReference(): SessionReferenceResolver {
    const svc = this.ctx.get('sessionReferenceResolver');
    if (!svc)
      throw new Error('Session reference resolver unavailable; deferred plugins not attached yet');
    return svc;
  }

  /** Expose the raw resolver for getters that need it. */
  getResolver(): SessionReferenceResolver {
    return this.sessionReference;
  }

  /** List session reference candidates. */
  async listSessionReferenceCandidates(
    agent: Agent,
    query?: string,
    limit?: number,
    signal?: AbortSignal
  ): Promise<import('./contract.ts').SessionReferenceCandidate[]> {
    traceDelegateOperation('sessionRef', 'listSessionReferenceCandidates');
    return this.sessionReference.listCandidates(agent, query, limit, signal);
  }

  /** Prepare session references for a message. */
  async prepareSessionReferences(
    agent: Agent,
    content: import('@deepseek-ai/dsh-llm').ContentBlock[],
    references: import('./contract.ts').SessionReferenceInput[],
    route: { provider: string; model: string },
    signal?: AbortSignal
  ): Promise<import('./contract.ts').PreparedReferencedMessage> {
    traceDelegateOperation('sessionRef', 'prepareSessionReferences');
    return this.sessionReference.prepare(agent, content, references, route, signal);
  }

  /** Remote export of session reference candidates. */
  async remoteExportSessionReferenceCandidates(
    agent: Agent,
    query: string,
    signal: AbortSignal
  ): Promise<import('./contract.ts').SessionReferenceMentionCandidate[]> {
    traceDelegateOperation('sessionRef', 'remoteExportSessionReferenceCandidates');
    return this.sessionReference.remoteExportCandidates(agent, query, signal);
  }
}
