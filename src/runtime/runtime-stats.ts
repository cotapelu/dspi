/**
 * Runtime Stats — extracted from Runtime class.
 * Handles session status row assembly: model, session, settings, limits, usage, probe.
 */

import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import { credentialRef, type CredentialRecord } from '@deepseek-ai/dsh-credentials';
import { latestRequestStats } from '../utils/stats.ts';
import { readLimits } from '../utils/limits.ts';
import { builtinProviders } from './provider-catalog.ts';
import type { RuntimeOptions } from './contract.ts';
import type { TokenUsage } from '@deepseek-ai/dsh-llm';

type SessionStats = import('./contract.ts').SessionStats;
import type { ContextPressureProjection } from '@deepseek-ai/dsh-token-meter';
type StatsContextPressure = ContextPressureProjection;

type StatsSnapshotParams = {
  current: { provider: string; model: string; reasoningEffort?: string };
  info: {
    reasoning?: { defaultEffort?: string; efforts?: readonly { id: string }[] };
    context?: { contextWindow?: number };
    defaultMaxTokens?: number;
    systemPromptUpdate?: unknown;
    toolUpdate?: unknown;
  };
  values: { tokenUsage?: SessionStats['totals']; contextPressure?: StatsContextPressure };
  conversation: ReturnType<typeof latestRequestStats>;
  probe: ConnectionFacts | undefined;
  agent: Agent;
};

interface ConnectionFacts {
  contextWindow?: number;
  latest?: TokenUsage;
  generationMs?: number;
  outputTokensPerSecond?: number;
}

const EMPTY_TOKEN_USAGE: SessionStats['totals'] = {
  uncachedInputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

function statsConnectionFacts(
  probe: ConnectionFacts | undefined
): Pick<SessionStats, 'generationMs' | 'outputTokensPerSecond' | 'latestSource' | 'latest'> {
  if (!probe) return {};
  return {
    generationMs: probe.generationMs,
    outputTokensPerSecond: probe.outputTokensPerSecond,
    latestSource: 'connection check' as const,
    latest: probe.latest,
  };
}

export class RuntimeStats {
  private readonly ctx: Context;
  private readonly options: RuntimeOptions;

  constructor(ctx: Context, options: RuntimeOptions = {}) {
    this.ctx = ctx;
    this.options = options;
  }

  /** Main entry point: assemble the status row. */
  async getStats(
    agent: Agent,
    authFailed: boolean,
    connectionFacts: ConnectionFacts | undefined,
    connect = false,
    onSnapshot?: (stats: SessionStats) => void
  ): Promise<SessionStats> {
    if (connect && agent.status === 'running') connect = false;
    if (connect) await this.probeConnectionForStats(agent, onSnapshot, authFailed, connectionFacts);
    if (authFailed) throw new Error('Login failed. Run /login.');
    return this.collectStatsData(agent, connectionFacts);
  }

  private async collectStatsData(
    agent: Agent,
    connectionFacts: ConnectionFacts | undefined
  ): Promise<SessionStats> {
    const current = agent.model.current();
    if (!current) throw new Error('No model selected. Run /model.');
    const info = await this.ctx.llm.resolveModelInfo(current.provider, current.model);
    return this.gatherStatsParts(agent, current, info, connectionFacts);
  }

  private async gatherStatsParts(
    agent: Agent,
    current: import('@deepseek-ai/dsh-agent').ModelSelection,
    info: import('@deepseek-ai/dsh-llm').LlmResolvedModelInfo,
    connectionFacts: ConnectionFacts | undefined
  ): Promise<SessionStats> {
    const values = await this.fetchStatsValues(agent);
    const { conversation, probe } = this.computeConversationAndProbe(agent, connectionFacts);
    return this.buildStatsSnapshot({
      current,
      info: this.toStatsInfo(info),
      values,
      conversation,
      probe,
      agent,
    });
  }

  private async fetchStatsValues(
    agent: Agent
  ): Promise<{ tokenUsage?: SessionStats['totals']; contextPressure?: StatsContextPressure }> {
    return this.ctx.sessionProjections.snapshot(agent.session, ['tokenUsage', 'contextPressure'])
      .values;
  }

  private computeConversationAndProbe(
    agent: Agent,
    connectionFacts: ConnectionFacts | undefined
  ): { conversation: ReturnType<typeof latestRequestStats>; probe: ConnectionFacts | undefined } {
    const conversation = latestRequestStats(agent.session.snapshotEvents());
    const probe = conversation.latest ? undefined : connectionFacts;
    return { conversation, probe };
  }

  /** The optional live probe: a local snapshot first, then the real request. */
  private async probeConnectionForStats(
    agent: Agent,
    onSnapshot?: (stats: SessionStats) => void,
    authFailed = false,
    connectionFacts?: ConnectionFacts
  ): Promise<void> {
    if (onSnapshot && !authFailed)
      onSnapshot(await this.getStats(agent, authFailed, connectionFacts, false, undefined));
    // The actual connection probe and limits reading are delegated to Runtime
  }

  /** Assemble the status row: model, session, settings, limits, usage, probe. */
  private buildStatsSnapshot(params: StatsSnapshotParams): SessionStats {
    return this.makeStatsObject(params);
  }

  private makeStatsObject(params: StatsSnapshotParams): SessionStats {
    return this.baseStatsObject(params);
  }

  private baseStatsObject(params: StatsSnapshotParams): SessionStats {
    const { current, info, values, conversation, probe, agent } = params;
    return {
      model: this.statsModelInfo(current, info),
      session: { id: agent.session.id, directory: '' },
      settings: this.statsSettings(agent),
      limits: undefined,
      totals: values.tokenUsage ?? EMPTY_TOKEN_USAGE,
      context: this.statsContextValues(values, info),
      ...conversation,
      ...statsConnectionFacts(probe),
    };
  }

  /** Convert LlmResolvedModelInfo to internal StatsModelInfo shape. */
  private toStatsInfo(info: import('@deepseek-ai/dsh-llm').LlmResolvedModelInfo): {
    reasoning?: { defaultEffort?: string; efforts?: readonly { id: string }[] };
    context?: { contextWindow?: number };
    defaultMaxTokens?: number;
    systemPromptUpdate?: unknown;
    toolUpdate?: unknown;
  } {
    return {
      reasoning: info.reasoning,
      context: info.context,
      defaultMaxTokens: info.defaultMaxTokens,
      systemPromptUpdate: info.systemPromptUpdate,
      toolUpdate: info.toolUpdate,
    };
  }

  /** Quota facts for the active route, resolved through the provider's own checker. */
  async readConnectionLimits(provider: string): Promise<SessionStats['limits']> {
    return readLimits(this.ctx.credentials, provider, this.options.signal, (route, record) =>
      this.resolveRouteApiKey(route, record)
    );
  }

  /** The api-key checker a route uses, seeded with the stored credential when present. */
  private async resolveRouteApiKey(
    provider: string,
    record: CredentialRecord | undefined
  ): Promise<string | undefined> {
    const catalog = builtinProviders().find((item) => item.id === provider);
    const auth = await catalog?.auth.apiKey?.resolve({
      ctx: {
        env: async (name) => (await this.ctx.credentials.resolve(credentialRef(name)))?.value,
        fileExists: async () => false,
      },
      credential:
        record?.kind === 'api-key'
          ? { type: 'api_key' as const, key: record.key, env: record.env }
          : undefined,
      signal: this.options.signal ?? new AbortController().signal,
    });
    return auth?.auth.apiKey;
  }

  private statsModelInfo(
    current: { provider: string; model: string; reasoningEffort?: string },
    info: {
      reasoning?: { defaultEffort?: string; efforts?: readonly { id: string }[] };
      context?: { contextWindow?: number };
      defaultMaxTokens?: number;
      systemPromptUpdate?: unknown;
      toolUpdate?: unknown;
    }
  ): SessionStats['model'] {
    return {
      provider: current.provider,
      name: current.model,
      effort:
        current.reasoningEffort ??
        info.reasoning?.defaultEffort ??
        (info.reasoning?.efforts?.length ? 'Provider default' : undefined),
      maxOutput: info.defaultMaxTokens,
    };
  }

  /** Context pressure, with the provider window as the fallback when the projection lacks one. */
  private statsContextValues(
    values: { contextPressure?: StatsContextPressure },
    info: { context?: { contextWindow?: number } }
  ): SessionStats['context'] {
    const pressure = values.contextPressure ?? {};
    return {
      ...pressure,
      ...(pressure.contextWindow === undefined && info.context?.contextWindow
        ? { contextWindow: info.context?.contextWindow }
        : {}),
    };
  }

  /** The mode, permission preset, and resolved policy shown in the status row. */
  private statsSettings(agent: Agent): SessionStats['settings'] {
    const permissions = this.ctx.get('permissionPresets');
    const preset = permissions?.current(agent.session);
    const policy = preset && preset !== 'custom' ? permissions?.resolve(preset) : undefined;
    return {
      mode: this.statsMode(agent),
      permission: preset,
      sandbox: policy?.sandbox,
      approval: policy?.approval,
    };
  }

  /** The plan mode the status row shows: 'Plan' when one is pending or active. */
  private statsMode(agent: Agent): 'Plan' | 'Default' | undefined {
    const mode = this.ctx.get('planMode')?.get(agent);
    if (mode === undefined) return undefined;
    return (mode.pending ?? mode.active) ? 'Plan' : 'Default';
  }
}
