/**
 * Runtime Schedule — extracted from Runtime class.
 * Handles reminders and recurring tasks.
 */

import type { Context } from '@deepseek-ai/cordis';

export class RuntimeSchedule {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get schedule(): import('./contract.ts').ScheduleService {
    const svc = this.ctx.get('schedule');
    if (!svc) throw new Error('Schedule service unavailable; deferred plugins not attached yet');
    return svc;
  }

  /** Get the raw schedule service for getters that need it. */
  getSchedule(): import('./contract.ts').ScheduleService {
    return this.schedule;
  }
}
