import type { Runtime } from '../runtime/runtime.ts';
import type { TUI } from '@earendil-works/pi-tui';
import { theme, accent, dim } from './theme.ts';
import { keyHint } from './keybinding-hints.ts';
import { Container, Spacer, Text, matchesKey } from '@earendil-works/pi-tui';
import { DynamicBorder } from './components/index.ts';

export interface TodoItem {
  id: string;
  content: string;
  status: 'pending' | 'in_progress' | 'completed' | 'abandoned';
  notes?: string[];
}

export interface TodoPhase {
  name: string;
  tasks: TodoItem[];
}

export interface TodoHUDState {
  phases: TodoPhase[];
  expanded: boolean;
  subagentDescriptions: string[];
}

export class TodoHUD {
  private state: TodoHUDState = {
    phases: [],
    expanded: false,
    subagentDescriptions: [],
  };
  private runtime: Runtime;
  private tui: TUI;

  constructor(runtime: Runtime, tui: TUI) {
    this.runtime = runtime;
    this.tui = tui;
  }

  get expanded(): boolean {
    return this.state.expanded;
  }

  get phases(): TodoPhase[] {
    return this.state.phases;
  }

  /** Toggle HUD expansion. */
  toggleExpanded(): void {
    this.state.expanded = !this.state.expanded;
  }

  /** Set expansion state. */
  setExpanded(expanded: boolean): void {
    this.state.expanded = expanded;
  }

  /** Set the todo phases. */
  setPhases(phases: TodoPhase[]): void {
    this.state.phases = phases;
  }

  /** Add a new phase. */
  addPhase(name: string): void {
    this.state.phases.push({ name, tasks: [] });
  }

  /** Add a task to a phase. */
  addTask(phaseIndex: number, task: TodoItem): void {
    if (phaseIndex >= 0 && phaseIndex < this.state.phases.length) {
      this.state.phases[phaseIndex].tasks.push(task);
    }
  }

  /** Update a task's status. */
  updateTaskStatus(phaseIndex: number, taskId: string, status: TodoItem['status']): void {
    if (phaseIndex >= 0 && phaseIndex < this.state.phases.length) {
      const task = this.state.phases[phaseIndex].tasks.find((t) => t.id === taskId);
      if (task) task.status = status;
    }
  }

  /** Update task content. */
  updateTaskContent(phaseIndex: number, taskId: string, content: string): void {
    if (phaseIndex >= 0 && phaseIndex < this.state.phases.length) {
      const task = this.state.phases[phaseIndex].tasks.find((t) => t.id === taskId);
      if (task) task.content = content;
    }
  }

  /** Add a note to a task. */
  addTaskNote(phaseIndex: number, taskId: string, note: string): void {
    if (phaseIndex >= 0 && phaseIndex < this.state.phases.length) {
      const task = this.state.phases[phaseIndex].tasks.find((t) => t.id === taskId);
      if (task) {
        task.notes = task.notes ?? [];
        task.notes.push(note);
      }
    }
  }

  /** Remove a task. */
  removeTask(phaseIndex: number, taskId: string): void {
    if (phaseIndex >= 0 && phaseIndex < this.state.phases.length) {
      this.state.phases[phaseIndex].tasks = this.state.phases[phaseIndex].tasks.filter(
        (t) => t.id !== taskId,
      );
    }
  }

  /** Set subagent descriptions for matching. */
  setSubagentDescriptions(descriptions: string[]): void {
    this.state.subagentDescriptions = descriptions;
  }

  /** Match subagent descriptions to tasks. */
  matchSubagentDescriptions(): { phaseIndex: number; taskIndex: number; match: string }[] {
    const matches: { phaseIndex: number; taskIndex: number; match: string }[] = [];

    for (let pi = 0; pi < this.state.phases.length; pi++) {
      for (let ti = 0; ti < this.state.phases[pi].tasks.length; ti++) {
        const task = this.state.phases[pi].tasks[ti];
        for (const desc of this.state.subagentDescriptions) {
          if (this.fuzzyMatch(task.content, desc)) {
            matches.push({ phaseIndex: pi, taskIndex: ti, match: desc });
          }
        }
      }
    }

    return matches;
  }

  /** Simple fuzzy matching. */
  private fuzzyMatch(text: string, pattern: string): boolean {
    const textLower = text.toLowerCase();
    const patternLower = pattern.toLowerCase();
    return textLower.includes(patternLower);
  }

  /** Render todo list as lines for the HUD. */
  renderTodoList(maxLines?: number): string[] {
    const lines: string[] = [];

    if (this.state.phases.length === 0) {
      lines.push(dim('No todo phases'));
      return lines;
    }

    let lineCount = 0;

    for (const phase of this.state.phases) {
      if (maxLines && lineCount >= maxLines) break;

      lines.push(accent(`▸ ${phase.name}`));
      lineCount++;

      for (const task of phase.tasks) {
        if (maxLines && lineCount >= maxLines) break;

        const statusIcon = this.getStatusIcon(task.status);
        const statusColor = this.getStatusColor(task.status);
        lines.push(`  ${statusColor(statusIcon)} ${task.content}`);
        lineCount++;

        if (task.notes && task.notes.length > 0) {
          for (const note of task.notes.slice(0, 2)) {
            if (maxLines && lineCount >= maxLines) break;
            lines.push(dim(`    • ${note}`));
            lineCount++;
          }
          if (task.notes.length > 2 && maxLines && lineCount < maxLines) {
            lines.push(dim(`    • ... and ${task.notes.length - 2} more`));
            lineCount++;
          }
        }
      }
    }

    return lines;
  }

  private getStatusIcon(status: TodoItem['status']): string {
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

  private getStatusColor(status: TodoItem['status']) {
    switch (status) {
      case 'pending':
        return dim;
      case 'in_progress':
        return accent;
      case 'completed':
        return (text: string) => theme.fg('success', text);
      case 'abandoned':
        return (text: string) => theme.fg('warning', text);
      default:
        return (text: string) => text;
    }
  }

  /** Render status for the status bar. */
  renderStatus(): string {
    const totalTasks = this.state.phases.reduce((sum, p) => sum + p.tasks.length, 0);
    const completedTasks = this.state.phases.reduce(
      (sum, p) => sum + p.tasks.filter((t) => t.status === 'completed').length,
      0,
    );
    return `📋 Todo: ${completedTasks}/${totalTasks}`;
  }

  /** Show todo HUD panel. */
  showTodoPanel(): void {
    const panel = new Container();
    panel.addChild(new DynamicBorder((s: string) => theme.fg('accent', s)));
    panel.addChild(new Spacer(1));
    panel.addChild(new Text(accent('📋 Todo HUD'), 1, 0));
    panel.addChild(new Spacer(1));

    const lines = this.renderTodoList(20);
    for (const line of lines) {
      panel.addChild(new Text(line, 1, 0));
    }

    panel.addChild(new Spacer(1));
    panel.addChild(
      new Text(
        dim(`${keyHint('tui.select.confirm', 'toggle')} · ${keyHint('tui.select.cancel', 'back')}`),
      ),
    );
    panel.addChild(new Spacer(1));
    panel.addChild(new DynamicBorder((s: string) => theme.fg('accent', s)));

    // Show panel logic would go here
  }

  /** Handle key input for todo panel. */
  handleInput(data: string): boolean {
    if (matchesKey(data, 'enter') || data === ' ') {
      this.toggleExpanded();
      return true;
    }
    if (matchesKey(data, 'escape')) {
      return true; // Let caller handle dismissal
    }
    return false;
  }
}
