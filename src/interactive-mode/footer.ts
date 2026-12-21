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
    this.session = options.session;
    this.footerData = options.footerData;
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
      if (entry.type === 'usage') {
        usageTotals.input += entry.usage.input ?? 0;
        usageTotals.output += entry.usage.output ?? 0;
        usageTotals.cacheRead += entry.usage.cacheRead ?? 0;
        usageTotals.cacheWrite += entry.usage.cacheWrite ?? 0;
        usageTotals.cost += entry.usage.cost ?? 0;
        usageTotals.reasoning += entry.usage.reasoningTokens ?? 0;
        const latestPromptTokens =
          (entry.usage.input ?? 0) + (entry.usage.cacheRead ?? 0) + (entry.usage.cacheWrite ?? 0);
        if (latestPromptTokens > 0) {
          latestCacheHitRate = ((entry.usage.cacheRead ?? 0) / latestPromptTokens) * 100;
        }
      } else if (entry.type === 'message' && entry.message.role === 'assistant') {
        usageTotals.input += entry.message.usage?.input ?? 0;
        usageTotals.output += entry.message.usage?.output ?? 0;
        usageTotals.cacheRead += entry.message.usage?.cacheRead ?? 0;
        usageTotals.cacheWrite += entry.message.usage?.cacheWrite ?? 0;
        usageTotals.cost += entry.message.usage?.cost ?? 0;
        usageTotals.reasoning += entry.message.usage?.reasoningTokens ?? 0;
        const latestPromptTokens =
          (entry.message.usage?.input ?? 0) +
          (entry.message.usage?.cacheRead ?? 0) +
          (entry.message.usage?.cacheWrite ?? 0);
        if (latestPromptTokens > 0) {
          latestCacheHitRate = ((entry.message.usage?.cacheRead ?? 0) / latestPromptTokens) * 100;
        }
      } else if (
        entry.type === 'message' &&
        entry.message.role === 'toolResult' &&
        entry.message.usage
      ) {
        usageTotals.input += entry.message.usage.input ?? 0;
        usageTotals.output += entry.message.usage.output ?? 0;
        usageTotals.cacheRead += entry.message.usage.cacheRead ?? 0;
        usageTotals.cacheWrite += entry.message.usage.cacheWrite ?? 0;
        usageTotals.cost += entry.message.usage.cost ?? 0;
        usageTotals.reasoning += entry.message.usage.reasoningTokens ?? 0;
      } else if ((entry.type === 'branch_summary' || entry.type === 'compaction') && entry.usage) {
        usageTotals.input += entry.usage.input ?? 0;
        usageTotals.output += entry.usage.output ?? 0;
        usageTotals.cacheRead += entry.usage.cacheRead ?? 0;
        usageTotals.cacheWrite += entry.usage.cacheWrite ?? 0;
        usageTotals.cost += entry.usage.cost ?? 0;
        usageTotals.reasoning += entry.usage.reasoningTokens ?? 0;
      }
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
    if (todoLine !== undefined) {
      lines.push(truncateToWidth(todoLine, width, theme.fg('dim', '...')));
    }

    const subagentLine = subagentSummary(this.footerData.getSubagents());
    if (subagentLine !== undefined) {
      lines.push(truncateToWidth(subagentLine, width, theme.fg('dim', '...')));
    }

    const extensionLines = renderExtensionStatuses(this.footerData, width);
    lines.push(...extensionLines);

    return lines;
  }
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
    const costStr = `$${usageTotals.cost.toFixed(3)}${usingSubscription ? ' (sub)' : ''}`;
    statsParts.push(costStr);
  }

  const autoIndicator = autoCompactEnabled ? ' (auto)' : '';
  const contextPercentDisplay =
    contextPercent === '?'
      ? `?/${formatTokens(contextWindow)}${autoIndicator}`
      : `${contextPercent}%/${formatTokens(contextWindow)}${autoIndicator}`;

  let contextPercentStr: string;
  if (contextPercentValue > 90) {
    contextPercentStr = theme.fg('error', contextPercentDisplay);
  } else if (contextPercentValue > 70) {
    contextPercentStr = theme.fg('warning', contextPercentDisplay);
  } else {
    contextPercentStr = contextPercentDisplay;
  }
  statsParts.push(contextPercentStr);

  let statsLeft = statsParts.join(' ');
  let statsLeftWidth = visibleWidth(statsLeft);

  if (statsLeftWidth > width) {
    statsLeft = truncateToWidth(statsLeft, width, '...');
    statsLeftWidth = visibleWidth(statsLeft);
  }

  const minPadding = 2;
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

  let rightSide = rightSideWithoutProvider;
  if (footerData.getAvailableProviderCount() > 1 && state.model) {
    rightSide = `${theme.fg('dim', '(')}${state.model.provider}${theme.fg('dim', ')')} ${rightSideWithoutProvider}`;
    if (statsLeftWidth + minPadding + visibleWidth(rightSide) > width) {
      rightSide = rightSideWithoutProvider;
    }
  }

  const rightSideWidth = visibleWidth(rightSide);
  const totalNeeded = statsLeftWidth + minPadding + rightSideWidth;

  let statsLine: string;
  if (totalNeeded <= width) {
    const padding = ' '.repeat(width - statsLeftWidth - rightSideWidth);
    statsLine = statsLeft + padding + rightSide;
  } else {
    const availableForRight = width - statsLeftWidth - minPadding;
    if (availableForRight > 0) {
      const truncatedRight = truncateToWidth(rightSide, availableForRight, '');
      const truncatedRightWidth = visibleWidth(truncatedRight);
      const padding = ' '.repeat(Math.max(0, width - statsLeftWidth - truncatedRightWidth));
      statsLine = statsLeft + padding + truncatedRight;
    } else {
      statsLine = statsLeft;
    }
  }

  const dimStatsLeft = theme.fg('dim', statsLeft);
  const remainder = statsLine.slice(statsLeft.length);
  const dimRemainder = theme.fg('dim', remainder);
  return dimStatsLeft + dimRemainder;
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
