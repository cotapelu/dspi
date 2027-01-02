/**
 * Footer Component
 *
 * Context bar showing: pwd, git branch, tokens, cache hit rate, cost,
 * context usage %, model, thinking level, routed model, todo progress,
 * subagent counts, extension statuses.
 * Ported from pi-coding-agent's FooterComponent.
 */

import { truncateToWidth, visibleWidth } from '@earendil-works/pi-tui';
import { homedir } from 'node:os';
import { theme } from './theme.ts';
import { formatCwdForFooter, FooterDataProvider } from './footer-data-provider.ts';
import { formatTokens } from '../utils/format.ts';
import { sanitizeStatusText } from './shared-utils.ts';
import { todoSummary } from './todo-hud.ts';
import { subagentSummary } from './subagent-hud.ts';
import type { FooterSessionData } from './ui-types.ts';
import type { ModelSelection } from '@deepseek-ai/dsh-agent';

interface FooterOptions {
  session: FooterSessionData;
  footerData: FooterDataProvider;
}

/**
 * Footer component rendering a two-line status bar:
 * Line 1: pwd (git branch) • session name
 * Line 2: tokens ↑↓ R/W CH% $cost context% model thinking
 */
export class FooterComponent {
  private session: FooterOptions['session'];
  private footerData: FooterDataProvider;
  private autoCompactEnabled = true;
  private sessionStats: {
    session: FooterOptions['session'];
    sessionId: string;
    leafId: string;
    entryCount: number;
    limitsModel: ModelSelection | FooterOptions['session']['model'];
    usageTotals: {
      input: number;
      output: number;
      cacheRead: number;
      cacheWrite: number;
      cost: number;
      reasoning: number;
    };
    latestCacheHitRate: number | undefined;
    contextUsage: { percent: number | null; contextWindow?: number } | undefined;
  } | null = null;

  constructor(options: FooterOptions) {
    this.session = options['session'];
    this.footerData = options['footerData'];
  }

  setSession(session: FooterOptions['session']): void {
    this.session = session;
  }

  setAutoCompactEnabled(enabled: boolean): void {
    this.autoCompactEnabled = enabled;
  }

  invalidate(): void {
    this.sessionStats = null;
  }

  dispose(): void {
    // No persistent resources to clean up
  }

  /** Compute session stats with caching */
  private getSessionStats(): NonNullable<typeof this.sessionStats> {
    const sessionManager = this.session.sessionManager;
    const entryCount = sessionManager.getEntryCount();
    const sessionId = sessionManager.getSessionId();
    const leafId = sessionManager.getLeafId();
    const limitsModel = this.session.routedModel?.model ?? this.session.model;
    const cached = this.sessionStats;

    if (
      cached &&
      cached.session === this.session &&
      cached.sessionId === sessionId &&
      cached.leafId === leafId &&
      cached.entryCount === entryCount &&
      cached.limitsModel === limitsModel
    ) {
      return cached;
    }

    // Calculate cumulative usage from ALL session entries
    const usageTotals = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0, reasoning: 0 };
    let latestCacheHitRate: number | undefined;

    for (const entry of sessionManager.getEntries()) {
      const usage = entryUsage(entry);
      if (usage === undefined) continue;
      accumulateTotals(usageTotals, usage);
      const hitRate = cacheHitRateOf(usage);
      // Assistant and usage entries carry the per-request prompt shape; they
      // are the freshest sample of the cache hit rate.
      if (hitRate !== undefined && tracksCacheHitRate(entry)) latestCacheHitRate = hitRate;
    }

    // Context usage from session
    const contextUsage = this.session.getContextUsage();

    this.sessionStats = {
      session: this.session,
      sessionId,
      leafId,
      entryCount,
      limitsModel,
      usageTotals,
      latestCacheHitRate,
      contextUsage,
    };
    return this.sessionStats;
  }

  render(width: number): string[] {
    const state = this.session;
    const { usageTotals, latestCacheHitRate, contextUsage } = this.getSessionStats();
    const contextWindow = contextUsage?.contextWindow ?? state.model?.contextWindow ?? 0;
    const contextPercentValue = contextUsage?.percent ?? 0;
    const contextPercent = contextUsage?.percent !== null ? contextPercentValue.toFixed(1) : '?';

    const pwdLine = renderPwdLine(state, this.footerData, width);
    const statsLine = renderStatsLine(
      usageTotals,
      latestCacheHitRate,
      contextPercent,
      contextPercentValue,
      contextWindow,
      this.autoCompactEnabled,
      state,
      this.footerData,
      width
    );

    const lines = [pwdLine, statsLine];

    const todoLine = todoSummary(this.footerData.getTodos());
    const subagentLine = subagentSummary(this.footerData.getSubagents());
    const hudLines = [todoLine, subagentLine].filter((l): l is string => l !== undefined);
    if (hudLines.length > 0) {
      lines.push(truncateToWidth(hudLines.join('  •  '), width, theme.fg('dim', '...')));
    }

    const extensionLines = renderExtensionStatuses(this.footerData, width);
    lines.push(...extensionLines);

    return lines;
  }
}

interface UsageCounters {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  cost: number;
  reasoning: number;
}

/** The usage block of any entry that carries one, regardless of entry type. */
function entryUsage(entry: unknown): Record<string, number | undefined> | undefined {
  const record = entry as {
    type?: string;
    usage?: Record<string, number | undefined>;
    message?: { role?: string; usage?: Record<string, number | undefined> };
  };
  if (record['type'] === 'message') return record['message']?.usage;
  return record['usage'] ?? record['message']?.usage;
}

function accumulateTotals(totals: UsageCounters, usage: Record<string, number | undefined>): void {
  totals.input += usage['input'] ?? 0;
  totals.output += usage['output'] ?? 0;
  totals.cacheRead += usage['cacheRead'] ?? 0;
  totals.cacheWrite += usage['cacheWrite'] ?? 0;
  totals.cost += usage['cost'] ?? 0;
  totals.reasoning += usage['reasoningTokens'] ?? 0;
}

function cacheHitRateOf(usage: Record<string, number | undefined>): number | undefined {
  const promptTokens =
    (usage['input'] ?? 0) + (usage['cacheRead'] ?? 0) + (usage['cacheWrite'] ?? 0);
  if (promptTokens <= 0) return undefined;
  return ((usage['cacheRead'] ?? 0) / promptTokens) * 100;
}

function tracksCacheHitRate(entry: { type?: string; message?: { role?: string } }): boolean {
  return (
    entry['type'] === 'usage' ||
    (entry['type'] === 'message' && entry['message']?.role === 'assistant')
  );
}

function renderPwdLine(
  session: FooterOptions['session'],
  footerData: FooterDataProvider,
  width: number
): string {
  let pwd = formatCwdForFooter(footerData.getCwd(), homedir());
  const branch = footerData.getGitBranch();
  if (branch) {
    pwd = `${pwd} (${branch})`;
  }
  const sessionName = session.sessionManager.getSessionName();
  if (sessionName) {
    pwd = `${pwd} ${theme.fg('dim', '•')} ${sessionName}`;
  }
  return truncateToWidth(theme.fg('dim', pwd), width, theme.fg('dim', '...'));
}

function renderStatsLine(
  usageTotals: {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
    cost: number;
    reasoning: number;
  },
  latestCacheHitRate: number | undefined,
  contextPercent: string,
  contextPercentValue: number,
  contextWindow: number,
  autoCompactEnabled: boolean,
  state: FooterSessionData,
  footerData: FooterDataProvider,
  width: number
): string {
  const statsLeft = buildStatsLeft(
    usageTotals,
    latestCacheHitRate,
    contextPercent,
    contextPercentValue,
    contextWindow,
    autoCompactEnabled,
    state,
    width
  );
  const rightSide = buildStatsRight(state, footerData, width, visibleWidth(statsLeft));
  return theme.fg('dim', statsLeft) + theme.fg('dim', joinStatsLine(statsLeft, rightSide, width));
}

function buildStatsLeft(
  usageTotals: {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
    cost: number;
    reasoning: number;
  },
  latestCacheHitRate: number | undefined,
  contextPercent: string,
  contextPercentValue: number,
  contextWindow: number,
  autoCompactEnabled: boolean,
  state: FooterSessionData,
  width: number
): string {
  const statsParts: string[] = [];
  if (usageTotals.input > 0) statsParts.push(`↑${formatTokens(usageTotals.input)}`);
  if (usageTotals.output > 0) statsParts.push(`↓${formatTokens(usageTotals.output)}`);
  if (usageTotals.reasoning > 0) statsParts.push(`T${formatTokens(usageTotals.reasoning)}`);
  if (usageTotals.cacheRead > 0) statsParts.push(`R${formatTokens(usageTotals.cacheRead)}`);
  if (usageTotals.cacheWrite > 0) statsParts.push(`W${formatTokens(usageTotals.cacheWrite)}`);
  if (
    (usageTotals.cacheRead > 0 || usageTotals.cacheWrite > 0) &&
    latestCacheHitRate !== undefined
  ) {
    statsParts.push(`CH${latestCacheHitRate.toFixed(1)}%`);
  }
  const usingSubscription = state.limits?.plan !== undefined;
  if (usageTotals.cost > 0 || usingSubscription) {
    statsParts.push(`$${usageTotals.cost.toFixed(3)}${usingSubscription ? ' (sub)' : ''}`);
  }
  statsParts.push(
    renderContextUsage(contextPercent, contextPercentValue, contextWindow, autoCompactEnabled)
  );
  const joined = statsParts.join(' ');
  return visibleWidth(joined) > width ? truncateToWidth(joined, width, '...') : joined;
}

function renderContextUsage(
  contextPercent: string,
  contextPercentValue: number,
  contextWindow: number,
  autoCompactEnabled: boolean
): string {
  const autoIndicator = autoCompactEnabled ? ' (auto)' : '';
  const display =
    contextPercent === '?'
      ? `?/${formatTokens(contextWindow)}${autoIndicator}`
      : `${contextPercent}%/${formatTokens(contextWindow)}${autoIndicator}`;
  if (contextPercentValue > 90) return theme.fg('error', display);
  if (contextPercentValue > 70) return theme.fg('warning', display);
  return display;
}

const MIN_PADDING = 2;

function buildStatsRight(
  state: FooterSessionData,
  footerData: FooterDataProvider,
  width: number,
  statsLeftWidth: number
): string {
  const modelName = state.model?.id || 'no-model';
  let rightSideWithoutProvider = modelName;
  if (state.thinkingLevel !== undefined || state.model?.reasoning) {
    const thinkingLevel = state.thinkingLevel || 'off';
    rightSideWithoutProvider =
      thinkingLevel === 'off'
        ? `${modelName} ${theme.fg('dim', '• thinking off')}`
        : `${modelName} ${theme.fg('dim', '•')} ${thinkingLevel}`;
  }
  const routed = state.routedModel;
  if (routed) {
    const level = routed.thinkingLevel ? ` ${theme.fg('dim', '•')} ${routed.thinkingLevel}` : '';
    rightSideWithoutProvider += ` ${theme.fg('dim', '→')} ${routed.model.model}${level}`;
  }
  if (footerData.getAvailableProviderCount() > 1 && state.model) {
    const withProvider = `${theme.fg('dim', '(')}${state.model.provider}${theme.fg('dim', ')')} ${rightSideWithoutProvider}`;
    if (statsLeftWidth + MIN_PADDING + visibleWidth(withProvider) <= width) return withProvider;
  }
  return rightSideWithoutProvider;
}

function joinStatsLine(statsLeft: string, rightSide: string, width: number): string {
  const statsLeftWidth = visibleWidth(statsLeft);
  const rightSideWidth = visibleWidth(rightSide);
  if (statsLeftWidth + MIN_PADDING + rightSideWidth <= width) {
    return ' '.repeat(width - statsLeftWidth - rightSideWidth) + rightSide;
  }
  const availableForRight = width - statsLeftWidth - MIN_PADDING;
  if (availableForRight <= 0) return '';
  const truncatedRight = truncateToWidth(rightSide, availableForRight, '');
  const padding = ' '.repeat(Math.max(0, width - statsLeftWidth - visibleWidth(truncatedRight)));
  return padding + truncatedRight;
}

function renderExtensionStatuses(footerData: FooterDataProvider, width: number): string[] {
  const extensionStatuses = footerData.getExtensionStatuses();
  if (extensionStatuses.size === 0) return [];
  const sortedStatuses = Array.from(extensionStatuses.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, text]) => sanitizeStatusText(text))
    .filter((text) => text !== '');
  if (sortedStatuses.length === 0) return [];
  const statusLine = sortedStatuses.join(' ');
  return [truncateToWidth(statusLine, width, theme.fg('dim', '...'))];
}
