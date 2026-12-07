import { Container, Spacer, Text } from '@earendil-works/pi-tui';
import { DynamicBorder } from '../components/index.ts';
import { theme, accent, dim } from '../theme.ts';
import { keyHint } from '../keybinding-hints.ts';

export interface SubagentHUDOptions {
  sessions: {
    id: string;
    kind: 'subagent' | 'eval' | 'main';
    status: 'active' | 'completed' | 'failed';
    detached: boolean;
    description?: string;
    progress?: { description?: string; task?: string };
    label?: string;
  }[];
  columns: number;
}

export class SubagentHUDComponent extends Container {
  readonly capturesViewportInput = true;
  private sessions: {
    id: string;
    kind: 'subagent' | 'eval' | 'main';
    status: 'active' | 'completed' | 'failed';
    detached: boolean;
    description?: string;
    progress?: { description?: string; task?: string };
    label?: string;
  }[];
  private columns: number;
  private _focused = false;

  constructor(options: SubagentHUDOptions) {
    super();
    this.sessions = options.sessions;
    this.columns = options.columns;
    this.rebuild();
  }

  private rebuild(): void {
    this.clear();
    this.addChild(new DynamicBorder((s: string) => theme.fg('accent', s)));
    this.addChild(new Spacer(1));
    this.addChild(new Text(accent('🤖 Subagent HUD'), 1, 0));
    this.addChild(new Spacer(1));

    if (this.sessions.length === 0) {
      this.addChild(new Text(dim('No active subagents'), 1, 0));
    } else {
      for (const session of this.sessions) {
        const statusIcon = this.getStatusIcon(session.status);
        const statusColor = this.getStatusColor(session.status);
        const kindIcon = this.getKindIcon(session.kind);

        let line = `  ${statusColor(statusIcon)} ${kindIcon} ${session.label ?? session.id.slice(0, 8)}`;
        if (session.description) {
          line += ` ${dim(session.description)}`;
        }
        this.addChild(new Text(line, 1, 0));

        if (session.progress?.description) {
          this.addChild(new Text(`  ${dim('└─')} ${session.progress.description}`, 1, 0));
        }
        if (session.progress?.task) {
          this.addChild(new Text(`  ${dim('├─')} ${session.progress.task}`, 1, 0));
        }
      }
    }

    this.addChild(new Spacer(1));
    this.addChild(
      new Text(
        dim(
          `${keyHint('tui.select.confirm', 'refresh')} · ${keyHint('tui.select.cancel', 'back')}`,
        ),
      ),
    );
    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorder((s: string) => theme.fg('accent', s)));
  }

  private getStatusIcon(status: 'active' | 'completed' | 'failed'): string {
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

  private getStatusColor(status: 'active' | 'completed' | 'failed') {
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

  private getKindIcon(kind: 'subagent' | 'eval' | 'main'): string {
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

  handleInput(data: string): void {
    if (data === 'r' || data === 'R') {
      // Refresh
      return;
    }
    if (data === 'escape') {
      this.onCancel?.();
      return;
    }
  }

  onCancel?: () => void;
}
