/**
 * Runtime Services — consolidated wrapper classes extracted from Runtime class.
 *
 * Each class wraps a single DSH cordis service, exposing it through a thin
 * typed facade so the Runtime orchestrator never reaches into ctx.get()
 * directly for these services.
 */

import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { ApprovalService } from '@deepseek-ai/dsh-user-approval';
import { LoopMode, type LoopConfig, type LoopStatus } from './loop-mode.ts';
import { VibeMode, type VibeLevel } from './vibe-mode.ts';

// ─────────────────────────────────────────────────────────────────────────────
// Pure service wrappers — getService() returns the raw DSH service.
// ─────────────────────────────────────────────────────────────────────────────

export class RuntimeApproval {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get approval(): ApprovalService {
    const svc = this.ctx.get('approval');
    if (!svc) throw new Error('Approval service unavailable; deferred plugins not attached yet');
    return svc;
  }

  /** Get the raw approval service for getters that need it. */
  getService(): ApprovalService {
    return this.approval;
  }
}

export class RuntimeUserQuestions {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get userQuestions(): import('@deepseek-ai/dsh-user-questions').UserQuestionService {
    const svc = this.ctx.get('userQuestions');
    if (!svc)
      throw new Error('User questions service unavailable; deferred plugins not attached yet');
    return svc;
  }

  /** Get the raw user questions service for getters that need it. */
  getService(): import('@deepseek-ai/dsh-user-questions').UserQuestionService {
    return this.userQuestions;
  }
}

export class RuntimeDeepSeekAccount {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get deepseekAccount(): import('./contract.ts').DeepSeekAccount {
    const svc = this.ctx.get('deepseekAccount');
    if (!svc) throw new Error('DeepSeek account unavailable; deferred plugins not attached yet');
    return svc;
  }

  /** Get the raw service for getters that need it. */
  getService(): import('./contract.ts').DeepSeekAccount {
    return this.deepseekAccount;
  }
}

export class RuntimeOfficeKit {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get officeKit(): import('./contract.ts').OfficeKit {
    const svc = this.ctx.get('officeKit');
    if (!svc) throw new Error('Office Kit unavailable; deferred plugins not attached yet');
    return svc;
  }

  /** Get the raw service for getters that need it. */
  getService(): import('./contract.ts').OfficeKit {
    return this.officeKit;
  }
}

export class RuntimeMcpResources {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get mcpResources(): import('./contract.ts').McpResourceRuntime {
    const svc = this.ctx.get('mcpResources');
    if (!svc) throw new Error('MCP resources unavailable; deferred plugins not attached yet');
    return svc;
  }

  /** Get the raw service for getters that need it. */
  getService(): import('./contract.ts').McpResourceRuntime {
    return this.mcpResources;
  }
}

export class RuntimeConfigEditor {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get configEditor(): import('./contract.ts').ConfigEditor {
    const svc = this.ctx.get('configEditor');
    if (!svc) throw new Error('Config editor unavailable; deferred plugins not attached yet');
    return svc;
  }

  /** Get the raw service for getters that need it. */
  getService(): import('./contract.ts').ConfigEditor {
    return this.configEditor;
  }
}

export class RuntimePluginRecommendations {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get pluginRecommendations(): import('./contract.ts').PluginRecommendations {
    const svc = this.ctx.get('pluginRecommendations');
    if (!svc)
      throw new Error('Plugin recommendations unavailable; deferred plugins not attached yet');
    return svc;
  }

  /** Get the raw service for getters that need it. */
  getService(): import('./contract.ts').PluginRecommendations {
    return this.pluginRecommendations;
  }
}

export class RuntimeSessionLogDeepSeek {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get sessionLogDeepSeek(): import('./contract.ts').SessionLogDeepSeekService {
    const svc = this.ctx.get('sessionLogDeepSeek');
    if (!svc)
      throw new Error(
        'Session log DeepSeek service unavailable; deferred plugins not attached yet'
      );
    return svc;
  }

  /** Get the raw service for getters that need it. */
  getService(): import('./contract.ts').SessionLogDeepSeekService {
    return this.sessionLogDeepSeek;
  }
}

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

// ─────────────────────────────────────────────────────────────────────────────
// Service wrappers with a small amount of their own logic.
// ─────────────────────────────────────────────────────────────────────────────

export class RuntimeComputerUse {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get computerUse(): import('./contract.ts').ComputerUseRegistry {
    const svc = this.ctx.get('computerUse');
    if (!svc)
      throw new Error('Computer use registry unavailable; deferred plugins not attached yet');
    return svc;
  }

  /** Get registered computer use provider name. */
  getProviderName(): string | undefined {
    return this.computerUse.providerName;
  }

  /** Get the raw service for getters that need it. */
  getService(): import('./contract.ts').ComputerUseRegistry {
    return this.computerUse;
  }
}

export class RuntimePluginMarket {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get pluginMarket(): import('./contract.ts').PluginMarket {
    const svc = this.ctx.get('pluginMarket');
    if (!svc) throw new Error('Plugin market unavailable; deferred plugins not attached yet');
    return svc;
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

export class RuntimePtc {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get ptcRuntime(): import('./contract.ts').PtcRuntime {
    const svc = this.ctx.get('ptcRuntime');
    if (!svc) throw new Error('PTC runtime unavailable; deferred plugins not attached yet');
    return svc;
  }

  /** Get PTC runtime language. */
  getLanguage(): string {
    return this.ptcRuntime.language;
  }

  /** Get the raw service for getters that need it. */
  getService(): import('./contract.ts').PtcRuntime {
    return this.ptcRuntime;
  }
}

export class RuntimeLoop {
  private readonly loopMode: LoopMode;

  constructor(ctx: Context, loopMode?: LoopMode) {
    this.loopMode = loopMode ?? new LoopMode(ctx);
  }

  /** Arm the automatic continuation loop for the current agent. */
  start(agent: Agent, config: LoopConfig = {}): void {
    this.loopMode.start(agent, config);
  }

  /** Stop the loop for the current agent and withdraw any pending round. */
  stop(agent: Agent): void {
    this.loopMode.stop(agent);
  }

  /** Read the loop's live status for the current agent. */
  status(agent: Agent): LoopStatus {
    return this.loopMode.status(agent);
  }

  /** Get the loop mode instance for hook registration. */
  getLoopMode(): LoopMode {
    return this.loopMode;
  }
}

export class RuntimeVibe {
  private readonly vibeMode: VibeMode;

  constructor(ctx: Context, vibeMode?: VibeMode) {
    this.vibeMode = vibeMode ?? new VibeMode(ctx);
  }

  /** Arm the vibe profile for the current agent. */
  start(agent: Agent, level: VibeLevel = 'build'): void {
    this.vibeMode.start(agent, level);
  }

  /** Stop the vibe profile for the current agent. */
  stop(agent: Agent): void {
    this.vibeMode.stop(agent);
  }

  /** Read the vibe profile's live status for the current agent. */
  status(agent: Agent): { enabled: boolean; level: VibeLevel } {
    return this.vibeMode.status(agent);
  }

  /** Get the vibe mode instance for hook registration. */
  getVibeMode(): VibeMode {
    return this.vibeMode;
  }
}
