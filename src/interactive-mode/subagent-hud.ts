import type { Runtime } from '../runtime/runtime.ts';
import type { TUI } from '@earendil-works/pi-tui';
import { theme, accent, dim } from './theme.ts';
import { keyHint } from './keybinding-hints.ts';
import { Container, Spacer, Text } from '@earendil-works/pi-tui';
import { DynamicBorder } from './components/index.ts';

export interface ObservableSession {
  id: string;
  kind: 'subagent' | 'eval' | 'main';
  status: 'active' | 'completed' | 'failed';
  detached: boolean;
  description?: string;
  progress?: { description?: string; task?: string };
  label?: string;
}

export interface SubagentHUDState {
  sessions: ObservableSession[];
  columns: number;
}

export class SubagentHUD {
  private state: SubagentHUDState = {
    sessions: [],
    columns: 80,
  };
  private runtime: Runtime;
  private tui: TUI;

  constructor(runtime: Runtime, tui: TUI) {
    this.runtime = runtime;
    this.tui = tui;
  }

  get sessions(): ObservableSession[] {
    return this.state.sessions;
  }

  /** Set the list of observable sessions. */
  setSessions(sessions: ObservableSession[]): void {
    this.state.sessions = sessions;
  }

  /** Update a session's status. */
  updateSessionStatus(id: string, status: ObservableSession['status']): void {
    const session = this.state.sessions.find((s) => s.id === id);
    if (session) session.status = status;
  }

  /** Update a session's progress. */
  updateSessionProgress(id: string, progress: { description?: string; task?: string }): void {
    const session = this.state.sessions.find((s) => s.id === id);
    if (session) session.progress = progress;
  }

  /** Update terminal columns for rendering. */
  setColumns(columns: number): void {
    this.state.columns = columns;
  }

  /** Render subagent HUD lines. */
  renderSubagentHudLines(maxLines?: number): string[] {
    const lines: string[] = [];

    if (this.state.sessions.length === 0) {
      lines.push(dim('No active subagents'));
      return lines;
    }

    let lineCount = 0;

    for (const session of this.state.sessions) {
      if (maxLines && lineCount >= maxLines) break;

      const statusIcon = this.getStatusIcon(session.status);
      const statusColor = this.getStatusColor(session.status);
      const kindIcon = this.getKindIcon(session.kind);

      let line = `  ${statusColor(statusIcon)} ${kindIcon} ${session.label ?? session.id.slice(0, 8)}`;
      if (session.description) {
        line += ` ${dim(session.description)}`;
      }
      lines.push(line);
      lineCount++;

      if (session.progress?.description) {
        if (maxLines && lineCount >= maxLines) break;
        lines.push(`  ${dim('└─')} ${session.progress.description}`);
        lineCount++;
      }
      if (session.progress?.task) {
        if (maxLines && lineCount >= maxLines) break;
        lines.push(`  ${dim('├─')} ${session.progress.task}`);
        lineCount++;
      }
    }

    return lines;
  }

  private getStatusIcon(status: ObservableSession['status']): string {
    switch (status) {
      case 'active':
        return '●';
      case 'completed':
        return '✓';
      case 'failed':
        return '✗';
      default:
        return '?';
    }
  }

  private getStatusColor(status: ObservableSession['status']) {
    switch (status) {
      case 'active':
        return (text: string) => theme.fg('accent', text);
      case 'completed':
        return (text: string) => theme.fg('success', text);
      case 'failed':
        return (text: string) => theme.fg('error', text);
      default:
        return (text: string) => text;
    }
  }

  private getKindIcon(kind: ObservableSession['kind']): string {
    switch (kind) {
      case 'subagent':
        return '🤖';
      case 'eval':
        return '🧪';
      case 'main':
        return '🏠';
      default:
        return '❓';
    }
  }

  /** Sync running subagent badge. */
  syncRunningSubagentBadge(): { count: number; activeCount: number } {
    const count = this.state.sessions.length;
    const activeCount = this.state.sessions.filter((s) => s.status === 'active').length;
    return { count, activeCount };
  }

  /** Render status for the status bar. */
  renderStatus(): string {
    const activeCount = this.state.sessions.filter((s) => s.status === 'active').length;
    const totalCount = this.state.sessions.length;
    return `🤖 Subagents: ${activeCount}/${totalCount} active`;
  }

  /** Show subagent HUD panel. */
  showSubagentPanel(): void {
    const panel = new Container();
    panel.addChild(new DynamicBorder((s: string) => theme.fg('accent', s)));
    panel.addChild(new Spacer(1));
    panel.addChild(new Text(accent('🤖 Subagent HUD'), 1, 0));
    panel.addChild(new Spacer(1));

    const lines = this.renderSubagentHudLines(20);
    for (const line of lines) {
      panel.addChild(new Text(line, 1, 0));
    }

    panel.addChild(new Spacer(1));
    panel.addChild(
      new Text(
        dim(
          `${keyHint('tui.select.confirm', 'refresh')} · ${keyHint('tui.select.cancel', 'back')}`,
        ),
      ),
    );
    panel.addChild(new Spacer(1));
    panel.addChild(new DynamicBorder((s: string) => theme.fg('accent', s)));

    // Show panel logic would go here
  }

  /** Handle key input for subagent panel. */
  handleInput(data: string): boolean {
    if (data === 'r' || data === 'R') {
      // Refresh
      return true;
    }
    if (data === 'escape') {
      return true; // Let caller handle dismissal
    }
    return false;
  }
}
