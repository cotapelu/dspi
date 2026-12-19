/**
 * Runtime Approval — extracted from Runtime class.
 * Handles tool approval service.
 */

import type { Context } from '@deepseek-ai/cordis';
import type { ApprovalService } from '@deepseek-ai/dsh-user-approval';

export class RuntimeApproval {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get approval(): ApprovalService {
    const svc = this.ctx.get('approval');
    if (!svc) throw new Error('Approval service unavailable; deferred plugins not attached yet');
    return svc as ApprovalService;
  }

  /** Get the raw approval service for getters that need it. */
  getService(): ApprovalService {
    return this.approval;
  }
}
