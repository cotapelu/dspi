/**
 * Runtime User Questions — extracted from Runtime class.
 * Handles user questions service for tool-facing human questions.
 */

import type { Context } from '@deepseek-ai/cordis';
import type { UserQuestionService } from '@deepseek-ai/dsh-user-questions';

export class RuntimeUserQuestions {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get userQuestions(): import('@deepseek-ai/dsh-user-questions').UserQuestionService {
    const svc = this.ctx.get('userQuestions');
    if (!svc)
      throw new Error('User questions service unavailable; deferred plugins not attached yet');
    return svc as import('@deepseek-ai/dsh-user-questions').UserQuestionService;
  }

  /** Get the raw user questions service for getters that need it. */
  getService(): import('@deepseek-ai/dsh-user-questions').UserQuestionService {
    return this.userQuestions;
  }
}
