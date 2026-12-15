/**
 * Subagent HUD — the consumer of DSH's subagent catalog walk.
 *
 * `Runtime.subagents()` lists this session's descendants (recursive catalog
 * walk, no Agent loading). The deleted predecessor carried an
 * `ObservableSession` mutation model with no producer and ended its panel
 * builder in a stub; this module keeps only what the live pipe can feed:
 *
 * - pure helpers (`subagentSummary`, `subagentLines`) — fold + render lines,
 *   unit-tested in `test/subagent-hud.test.ts`
 * - `refreshSubagents()` — pull the walk into the footer provider
 * - `SubagentPanelComponent` — the `/agents` overlay panel (`r` re-walks)
 */

import { Container, Spacer, Text, matchesKey } from '@earendil-works/pi-tui';
import type { TUI } from '@earendil-works/pi-tui';
import { theme, accent, dim } from './theme.ts';
import { keyHint } from './keybinding-hints.ts';
import { DynamicBorder } from './components/index.ts';
import type { SubagentInfo } from '../runtime/contract.ts';
import type { Runtime } from '../runtime/runtime.ts';
import type { FooterDataProvider } from './footer-data-provider.ts';

/** One-line status for the footer, or `undefined` when no children exist. */
export function subagentSummary(subagents: readonly SubagentInfo[]): string | undefined {
  if (subagents.length === 0) return undefined;
  const running = subagents.filter((s) => s.activity === 'running').length;
  return `🤖 Subagents: ${running}/${subagents.length} active`;
}

/** Row label: the durable path (or creation label) plus a depth marker. */
export function subagentLabel(subagent: SubagentInfo): string {
  const name = subagent.path ?? subagent.label;
  const indent = '  '.repeat(Math.max(0, subagent.depth - 1));
  return `${indent}${name}`;
}

/** Render the descendant tree as display lines, capped at `maxLines`. */
export function subagentLines(subagents: readonly SubagentInfo[], maxLines?: number): string[] {
  if (subagents.length === 0) return [dim('No subagent children in this session.')];
  const lines: string[] = [];
  for (const subagent of subagents) {
    if (maxLines !== undefined && lines.length >= maxLines) break;
    const running = subagent.activity === 'running';
    const icon = running ? '●' : '○';
    const color = running
      ? (text: string) => theme.fg('accent', text)
      : (text: string) => theme.fg('success', text);
    lines.push(`${color(icon)} 🤖 ${subagentLabel(subagent)}${subagent.hasChildren ? ' ▸' : ''}`);
  }
  const hidden = subagents.length - lines.length;
  if (hidden > 0) lines.push(dim(`  … and ${hidden} more`));
  return lines;
}

/** Pull the catalog walk into the footer provider and repaint. */
export async function refreshSubagents(deps: {
  runtime: Runtime;
  provider: FooterDataProvider;
  tui: TUI;
}): Promise<SubagentInfo[]> {
  const subagents = await deps.runtime.subagents();
  deps.provider.setSubagents(subagents);
  deps.tui.requestRender();
  return subagents;
}

interface SubagentPanelOptions {
  subagents: SubagentInfo[];
  tui: TUI;
  onCancel: () => void;
  onRefresh?: () => Promise<void>;
}

/** `/agents` overlay panel — the session's descendant tree, re-walked on `r`. */
export class SubagentPanelComponent extends Container {
  private subagents: SubagentInfo[];
  private tui: TUI;
  private onCancelCallback: () => void;
  private onRefreshCallback?: () => Promise<void>;

  constructor(options: SubagentPanelOptions) {
    super();
    this.subagents = options.subagents;
    this.tui = options.tui;
    this.onCancelCallback = options.onCancel;
    this.onRefreshCallback = options.onRefresh;
    this.rebuild();
  }

  /** Immutable update from a re-walk; re-renders in place. */
  setSubagents(subagents: SubagentInfo[]): void {
    this.subagents = subagents;
    this.rebuild();
  }

  private rebuild(): void {
    this.children.length = 0;
    this.addChild(new DynamicBorder((s: string) => theme.fg('accent', s)));
    this.addChild(new Spacer(1));
    this.addChild(new Text(accent('🤖 Subagents'), 1, 0));
    this.addChild(new Spacer(1));
    const lines = subagentLines(this.subagents, 20);
    for (const line of lines) this.addChild(new Text(line, 1, 0));
    this.addChild(new Spacer(1));
    const refreshHint = this.onRefreshCallback !== undefined ? '  r refresh · ' : '';
    this.addChild(new Text(dim(`${refreshHint}${keyHint('tui.select.cancel', 'close')}`), 1, 0));
    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorder((s: string) => theme.fg('accent', s)));
    this.tui.requestRender();
  }

  handleInput(data: string): void {
    if (matchesKey(data, 'escape')) {
      this.onCancelCallback();
      return;
    }
    if (this.onRefreshCallback === undefined) return;
    if (data === 'r' || data === 'R' || matchesKey(data, 'enter')) {
      void this.onRefreshCallback();
    }
  }
}
