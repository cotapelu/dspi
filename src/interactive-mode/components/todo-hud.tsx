import { Container, Spacer, Text } from '@earendil-works/pi-tui';
import { DynamicBorder } from '../components/index.ts';
import { theme, accent, dim } from '../theme.ts';
import { keyHint } from '../keybinding-hints.ts';

export interface TodoHUDOptions {
  phases: {
    name: string;
    tasks: {
      id: string;
      content: string;
      status: 'pending' | 'in_progress' | 'completed' | 'abandoned';
      notes?: string[];
    }[];
  }[];
  expanded: boolean;
  onToggleExpand: () => void;
  subagentDescriptions: string[];
}

export class TodoHUDComponent extends Container {
  readonly capturesViewportInput = true;
  private phases: {
    name: string;
    tasks: {
      id: string;
      content: string;
      status: 'pending' | 'in_progress' | 'completed' | 'abandoned';
      notes?: string[];
    }[];
  }[];
  private expanded: boolean;
  private onToggleExpand: () => void;
  private subagentDescriptions: string[];
  private _focused = false;

  constructor(options: TodoHUDOptions) {
    super();
    this.phases = options.phases;
    this.expanded = options.expanded;
    this.onToggleExpand = options.onToggleExpand;
    this.subagentDescriptions = options.subagentDescriptions;
    this.rebuild();
  }

  private rebuild(): void {
    this.clear();
    this.addChild(new DynamicBorder((s: string) => theme.fg('accent', s)));
    this.addChild(new Spacer(1));

    if (!this.expanded) {
      this.addChild(new Text(accent('📋 Todo HUD (collapsed)'), 1, 0));
      this.addChild(new Spacer(1));
      const totalTasks = this.phases.reduce((sum, p) => sum + p.tasks.length, 0);
      const completedTasks = this.phases.reduce(
        (sum, p) => sum + p.tasks.filter((t) => t.status === 'completed').length,
        0,
      );
      this.addChild(new Text(dim(`Tasks: ${completedTasks}/${totalTasks} completed`), 1, 0));
      this.addChild(new Spacer(1));
      this.addChild(new Text(dim('Press Enter/Space to expand'), 1, 0));
    } else {
      this.addChild(new Text(accent('📋 Todo HUD'), 1, 0));
      this.addChild(new Spacer(1));

      for (const phase of this.phases) {
        this.addChild(new Text(accent(`▸ ${phase.name}`), 1, 0));

        for (const task of phase.tasks) {
          const statusIcon = this.getStatusIcon(task.status);
          const statusColor = this.getStatusColor(task.status);
          this.addChild(new Text(`  ${statusColor(statusIcon)} ${task.content}`, 1, 0));

          if (task.notes && task.notes.length > 0) {
            for (const note of task.notes.slice(0, 2)) {
              this.addChild(new Text(dim(`    • ${note}`), 1, 0));
            }
            if (task.notes.length > 2) {
              this.addChild(new Text(dim(`    • ... and ${task.notes.length - 2} more`), 1, 0));
            }
          }
        }
      }

      // Subagent matches
      const matches = this.matchSubagentDescriptions();
      if (matches.length > 0) {
        this.addChild(new Spacer(1));
        this.addChild(new Text(accent('🔗 Subagent Matches:'), 1, 0));
        for (const match of matches.slice(0, 5)) {
          this.addChild(
            new Text(
              `  ${match.phases[match.phaseIndex].name} > ${match.tasks[match.taskIndex].content} ~ ${match.match}`,
              1,
              0,
            ),
          );
        }
      }
    }

    this.addChild(new Spacer(1));
    this.addChild(
      new Text(
        dim(`${keyHint('tui.select.confirm', 'toggle')} · ${keyHint('tui.select.cancel', 'back')}`),
      ),
    );
    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorder((s: string) => theme.fg('accent', s)));
  }

  private getStatusIcon(status: 'pending' | 'in_progress' | 'completed' | 'abandoned'): string {
    switch (status) {
      case 'pending':
        return '○';
      case 'in_progress':
        return '◐';
      case 'completed':
        return '✓';
      case 'abandoned':
        return '✗';
      default:
        return '?';
    }
  }

  private getStatusColor(status: 'pending' | 'in_progress' | 'completed' | 'abandoned') {
    switch (status) {
      case 'pending':
        return dim;
      case 'in_progress':
        return (text: string) => theme.fg('accent', text);
      case 'completed':
        return (text: string) => theme.fg('success', text);
      case 'abandoned':
        return (text: string) => theme.fg('warning', text);
      default:
        return (text: string) => text;
    }
  }

  private matchSubagentDescriptions(): {
    phaseIndex: number;
    taskIndex: number;
    match: string;
    phases: { name: string; tasks: { content: string }[] }[];
    tasks: { content: string }[];
  }[] {
    const matches: {
      phaseIndex: number;
      taskIndex: number;
      match: string;
      phases: { name: string; tasks: { content: string }[] }[];
      tasks: { content: string }[];
    }[] = [];

    for (let pi = 0; pi < this.phases.length; pi++) {
      for (let ti = 0; ti < this.phases[pi].tasks.length; ti++) {
        const task = this.phases[pi].tasks[ti];
        for (const desc of this.subagentDescriptions) {
          if (this.fuzzyMatch(task.content, desc)) {
            matches.push({
              phaseIndex: pi,
              taskIndex: ti,
              match: desc,
              phases: this.phases,
              tasks: this.phases[pi].tasks,
            });
          }
        }
      }
    }

    return matches;
  }

  private fuzzyMatch(text: string, pattern: string): boolean {
    const textLower = text.toLowerCase();
    const patternLower = pattern.toLowerCase();
    return textLower.includes(patternLower);
  }

  handleInput(data: string): void {
    if (data === 'enter' || data === ' ') {
      this.onToggleExpand();
      return;
    }
    if (data === 'escape') {
      this.onCancel?.();
      return;
    }
  }

  onCancel?: () => void;
}
