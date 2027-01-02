/**
 * Todo HUD — the consumer of DSH's `todo/write` snapshots.
 *
 * The `@deepseek-ai/dsh-tool-todo` row emits a session event carrying the
 * agent's whole todo list on every write (last-write-wins; the tool catalog
 * states "UIs render the latest todo/write event as a checklist"). The list
 * is session-owned state — this module owns no mutation API, it only folds
 * and renders what the session emits:
 *
 * - pure helpers (`todoCounts`, `todoSummary`, `todoChecklistLines`,
 *   `latestTodos`) — the fold and the render lines, unit-tested in
 *   `test/todo-hud.test.ts`
 * - `TodoPanelComponent` — the `/todo` overlay panel
 */

import { Container, Spacer, Text, matchesKey, type TUI } from '@earendil-works/pi-tui';
import { theme, accent, dim } from './theme.ts';
import { keyHint } from './keybinding-hints.ts';
import { DynamicBorder } from './components/index.ts';

/** One entry in the agent's todo list (DSH `todo/write` snapshot item). */
export interface TodoItem {
  /** What this task is — a short imperative line shown in the UI. */
  content: string;
  /** Lifecycle state; `in_progress` marks a task being worked now. */
  status: 'pending' | 'in_progress' | 'completed';
}

export interface TodoCounts {
  total: number;
  completed: number;
  inProgress: number;
}

/** Count tasks by lifecycle state. */
export function todoCounts(todos: readonly TodoItem[]): TodoCounts {
  return {
    total: todos.length,
    completed: todos.filter((t) => t.status === 'completed').length,
    inProgress: todos.filter((t) => t.status === 'in_progress').length,
  };
}

/**
 * One-line status for the footer, or `undefined` when there is nothing to
 * show (no todos written yet) — an empty footer line is noise.
 */
export function todoSummary(todos: readonly TodoItem[]): string | undefined {
  const { total, completed } = todoCounts(todos);
  if (total === 0 || completed === total) return undefined;
  return `📋 Todo: ${completed}/${total}`;
}

const STATUS_ICON: Record<TodoItem['status'], string> = {
  pending: '○',
  in_progress: '◐',
  completed: '✓',
};

function statusColor(status: TodoItem['status']): (text: string) => string {
  switch (status) {
    case 'pending':
      return dim;
    case 'in_progress':
      return accent;
    case 'completed':
      return (text: string) => theme.fg('success', text);
  }
}

/** Render the checklist as display lines, capped at `maxLines` when given. */
export function todoChecklistLines(todos: readonly TodoItem[], maxLines?: number): string[] {
  const lines: string[] = [];
  for (const todo of todos) {
    if (maxLines !== undefined && lines.length >= maxLines) break;
    lines.push(`  ${statusColor(todo.status)(STATUS_ICON[todo.status])} ${todo.content}`);
  }
  const hidden = todos.length - lines.length;
  if (hidden > 0) lines.push(dim(`  … and ${hidden} more`));
  return lines;
}

/** Minimal structural view of a session event carrying a todo snapshot. */
interface TodoEventLike {
  type: string;
  data?: unknown;
}

/**
 * Parse one `todo/write` payload into items, dropping malformed entries.
 * Returns `undefined` when the payload is not a snapshot at all, so callers
 * can tell "no write happened" from "the list was emptied".
 */
export function parseTodoSnapshot(data: unknown): TodoItem[] | undefined {
  if (!Array.isArray(data)) return undefined;
  const parsed: TodoItem[] = [];
  for (const entry of data) {
    const record = entry as Record<string, unknown> | null;
    const content = record?.['content'];
    const status = record?.['status'];
    if (typeof content !== 'string' || content === '') continue;
    parsed['push']({
      content,
      status: status === 'in_progress' || status === 'completed' ? status : 'pending',
    });
  }
  return parsed;
}

/**
 * Fold a session event log to the latest `todo/write` snapshot — last write
 * wins, replay-safe. Returns `[]` when no todo was ever written.
 */
export function latestTodos(events: readonly TodoEventLike[]): TodoItem[] {
  let todos: TodoItem[] = [];
  for (const event of events) {
    if (event.type !== 'todo/write') continue;
    const parsed = parseTodoSnapshot(
      (event.data as Record<string, unknown> | undefined)?.['todos']
    );
    if (parsed !== undefined) todos = parsed;
  }
  return todos;
}

/** `/todo` overlay panel — the agent's current checklist, expand/collapse. */
export class TodoPanelComponent extends Container {
  private todos: TodoItem[];
  private expanded = false;
  private tui: TUI;
  private onCancelCallback: () => void;

  constructor(options: { todos: TodoItem[]; tui: TUI; onCancel: () => void }) {
    super();
    this.todos = options['todos'];
    this.tui = options['tui'];
    this.onCancelCallback = options['onCancel'];
    this.rebuild();
  }

  /** Immutable update from the live session; re-renders in place. */
  setTodos(todos: TodoItem[]): void {
    this.todos = todos;
    this.rebuild();
  }

  private rebuild(): void {
    this.children.length = 0;
    this.addChild(new DynamicBorder((s: string) => theme.fg('accent', s)));
    this.addChild(new Spacer(1));
    this.addChild(new Text(accent('📋 Todo'), 1, 0));
    this.addChild(new Spacer(1));

    const { total, completed, inProgress } = todoCounts(this.todos);
    if (total === 0) {
      this.addChild(new Text(dim('No todos yet — the agent has not written a list.'), 1, 0));
    } else {
      this.addChild(
        new Text(
          dim(
            `  ${completed} done · ${inProgress} in progress · ${total - completed - inProgress} pending`
          ),
          1,
          0
        )
      );
      this.addChild(new Spacer(1));
      const lines = this.expanded
        ? todoChecklistLines(this.todos)
        : todoChecklistLines(this.todos, 10);
      for (const line of lines) this.addChild(new Text(line, 1, 0));
    }

    this.addChild(new Spacer(1));
    this.addChild(
      new Text(
        dim(
          `${keyHint('tui.select.confirm', 'expand/collapse')} · ${keyHint('tui.select.cancel', 'close')}`
        ),
        1,
        0
      )
    );
    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorder((s: string) => theme.fg('accent', s)));
    this.tui.requestRender();
  }

  handleInput(data: string): void {
    if (matchesKey(data, 'escape')) {
      this.onCancelCallback();
      return;
    }
    if (matchesKey(data, 'enter') || data === ' ') {
      this.expanded = !this.expanded;
      this.rebuild();
    }
  }
}
