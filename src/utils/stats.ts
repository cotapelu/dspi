import type { AccountLimits } from './limits.ts';
import { formatDuration } from './format.ts';
import type { SessionEvent } from '@deepseek-ai/dsh-session';
import type { TokenUsage } from '@deepseek-ai/dsh-llm';
import {
  assistantStreamFirstTokenTime,
  lastAssistantStreamChunk,
} from '@deepseek-ai/dsh-llm/assistant-stream';
import type {
  ContextPressureProjection,
  TokenUsageProjection,
} from '@deepseek-ai/dsh-token-meter/client';

// Constants for magic numbers
const PERCENT_MULTIPLIER = 100;
const DEFAULT_BAR_WIDTH = 20;
const MS_PER_SECOND = 1000;

export interface SessionStats {
  totals?: TokenUsageProjection;
  context?: ContextPressureProjection;
  latest?: TokenUsage;
  latestSource?: 'connection check';
  model?: { provider: string; name: string; effort?: string; maxOutput?: number };
  session?: { id: string; directory: string };
  settings?: { mode?: string; permission?: string; sandbox?: string; approval?: string };
  limits?: AccountLimits;
  generationMs?: number;
  outputTokensPerSecond?: number;
}

export function latestRequestStats(
  events: readonly SessionEvent[]
): Pick<SessionStats, 'latest' | 'generationMs' | 'outputTokensPerSecond'> {
  const event = events.findLast(
    (item) => item.type === 'assistant/message' || item.type === 'assistant/attempt'
  );
  if (!event || (event.type !== 'assistant/message' && event.type !== 'assistant/attempt'))
    return {};
  const stream = event.data.stream;
  const latest =
    (event.type === 'assistant/message' ? event.data.usage : undefined) ??
    lastAssistantStreamChunk(stream, 'usage')?.usage;
  const first = assistantStreamFirstTokenTime(stream);
  const finish = stream.findLast(
    (record) => record.type === 'chunk' && record.chunk.type === 'finish'
  );
  const generationMs =
    first !== undefined && finish?.type === 'chunk' && finish.time > first
      ? finish.time - first
      : undefined;
  return {
    latest,
    generationMs,
    outputTokensPerSecond:
      latest && generationMs !== undefined
        ? (latest.outputTokens * PERCENT_MULTIPLIER * 10) / generationMs
        : undefined,
  };
}

export function cacheHitRate(usage?: TokenUsage): number | undefined {
  if (!usage || usage.cacheReadTokens === undefined) return undefined;
  const input = usage.inputTokens + usage.cacheReadTokens + (usage.cacheWriteTokens ?? 0);
  return input > 0 ? (usage.cacheReadTokens / input) * 100 : undefined;
}

function barCells(percent?: number, width = DEFAULT_BAR_WIDTH): string {
  if (percent === undefined || !Number.isFinite(percent)) return '[' + '·'.repeat(width) + ']';
  const filled = Math.round(
    (Math.min(PERCENT_MULTIPLIER, Math.max(0, percent)) / PERCENT_MULTIPLIER) * width
  );
  return '[' + '█'.repeat(filled) + '░'.repeat(width - filled) + ']';
}

export function formatStats(stats: SessionStats): string {
  const count = (value?: number) =>
    value === undefined
      ? '—'
      : value.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 });
  const used = stats.context?.projectedTokens;
  const capacity = stats.context?.contextWindow;
  const left = used !== undefined && capacity ? Math.max(0, 1 - used / capacity) * 100 : undefined;
  const input = stats.totals
    ? stats.totals.uncachedInputTokens +
      stats.totals.cacheReadTokens +
      stats.totals.cacheWriteTokens
    : undefined;
  const latest = stats.latestSource === 'connection check' ? undefined : stats.latest;
  const measured = stats.latestSource !== 'connection check';
  const row = (label: string, value?: string) =>
    value === undefined ? [] : [`${(label + ':').padEnd(17)}${value}`];
  const context = formatContext(used, capacity, left, count);
  const cache = cacheHitRate(latest);
  const cacheTokens = formatCacheTokens(latest, count);
  const groups = [
    [
      ...row('Provider', stats.model?.provider),
      ...row('Model', stats.model?.name),
      ...row('Session', stats.session?.id),
      ...row('Directory', stats.session?.directory),
    ],
    [
      ...row('Context window', context),
      ...row('Cache hit', cache === undefined ? undefined : `${cache.toFixed(1)}%`),
      ...row(
        'Speed',
        measured && stats.outputTokensPerSecond !== undefined
          ? `${stats.outputTokensPerSecond.toFixed(1)} tok/s`
          : undefined
      ),
      ...row(
        'Generation time',
        measured && stats.generationMs !== undefined
          ? formatDuration(stats.generationMs / MS_PER_SECOND)
          : undefined
      ),
      ...row(
        'Tokens',
        stats.totals ? `${count(input)} in / ${count(stats.totals.outputTokens)} out` : undefined
      ),
      ...row('Cache tokens', cacheTokens ? cacheTokens : undefined),
    ],
    [
      ...row('Plan', stats.limits?.plan),
      ...(stats.limits?.windows ?? []).flatMap((window) => {
        const reset =
          window.resetsAt === undefined
            ? ''
            : ` (resets ${new Date(window.resetsAt * 1000).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })})`;
        return row(
          window.name,
          `${barCells(window.left)} ${Math.round(window.left)}% left${reset}`
        );
      }),
      ...row('Credits', stats.limits?.credits),
      ...(stats.limits?.usage ?? []).flatMap((item) => row(item.name, item.value)),
    ],
    [
      ...row('Mode', stats.settings?.mode),
      ...row('Effort', stats.model?.effort),
      ...row(
        'Output limit',
        stats.model?.maxOutput === undefined
          ? undefined
          : `${count(stats.model.maxOutput)} tokens / request`
      ),
      ...row('Permissions', stats.settings?.permission),
      ...row('Sandbox', stats.settings?.sandbox),
      ...row('Approval', stats.settings?.approval),
    ],
  ];
  return groups
    .filter((group) => group.length)
    .map((group) => group.join('\n'))
    .join('\n\n');
}

function formatContext(
  used: number | undefined,
  capacity: number | undefined,
  left: number | undefined,
  count: (value?: number) => string
): string | undefined {
  if (capacity === undefined) {
    return used === undefined ? undefined : `${count(used)} used`;
  }
  if (used === undefined) return `${count(capacity)} capacity`;
  return `${Math.round(left!)}% left (${count(used)} used / ${count(capacity)})`;
}

function formatCacheTokens(
  latest: TokenUsage | undefined,
  count: (value?: number) => string
): string | undefined {
  const parts: string[] = [];
  if (latest?.cacheReadTokens !== undefined) parts.push(`${count(latest.cacheReadTokens)} read`);
  if (latest?.cacheWriteTokens !== undefined)
    parts.push(`${count(latest.cacheWriteTokens)} written`);
  return parts.length > 0 ? parts.join(' / ') : undefined;
}
