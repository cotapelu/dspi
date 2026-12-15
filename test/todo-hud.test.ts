import { describe, expect, it } from 'vitest';
import {
  latestTodos,
  parseTodoSnapshot,
  todoChecklistLines,
  todoCounts,
  todoSummary,
  type TodoItem,
} from '../src/interactive-mode/todo-hud.ts';

function todo(content: string, status: TodoItem['status'] = 'pending'): TodoItem {
  return { content, status };
}

function writeEvent(todos: unknown): { type: string; data: Record<string, unknown> } {
  return { type: 'todo/write', data: { todos } };
}

describe('todoCounts', () => {
  it('counts by lifecycle state', () => {
    const counts = todoCounts([
      todo('a', 'completed'),
      todo('b', 'completed'),
      todo('c', 'in_progress'),
      todo('d'),
    ]);
    expect(counts).toEqual({ total: 4, completed: 2, inProgress: 1 });
  });

  it('is all zeroes for an empty list', () => {
    expect(todoCounts([])).toEqual({ total: 0, completed: 0, inProgress: 0 });
  });
});

describe('todoSummary', () => {
  it('renders the completed/total footer line', () => {
    expect(todoSummary([todo('a', 'completed'), todo('b')])).toBe('📋 Todo: 1/2');
  });

  it('is undefined when nothing was written', () => {
    expect(todoSummary([])).toBeUndefined();
  });
});

describe('todoChecklistLines', () => {
  const todos: TodoItem[] = [
    todo('done thing', 'completed'),
    todo('active thing', 'in_progress'),
    todo('later thing'),
  ];

  it('renders one status-marked line per task', () => {
    const lines = todoChecklistLines(todos);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('done thing');
    expect(lines[1]).toContain('active thing');
    expect(lines[2]).toContain('later thing');
  });

  it('caps the list at maxLines and names the hidden count', () => {
    const lines = todoChecklistLines(todos, 2);
    expect(lines).toHaveLength(3);
    expect(lines[2]).toContain('… and 1 more');
  });

  it('renders nothing for an empty list', () => {
    expect(todoChecklistLines([])).toEqual([]);
  });
});

describe('parseTodoSnapshot', () => {
  it('keeps well-formed entries and drops malformed ones', () => {
    const parsed = parseTodoSnapshot([
      { content: 'a', status: 'completed' },
      { content: '', status: 'pending' },
      { status: 'pending' },
      { content: 'weird', status: 'sideways' },
      'not an object',
      null,
    ]);
    expect(parsed).toEqual([todo('a', 'completed'), todo('weird')]);
  });

  it('accepts an empty array (the list was emptied)', () => {
    expect(parseTodoSnapshot([])).toEqual([]);
  });

  it('returns undefined for a non-array payload', () => {
    expect(parseTodoSnapshot(undefined)).toBeUndefined();
    expect(parseTodoSnapshot('todos')).toBeUndefined();
  });
});

describe('latestTodos', () => {
  it('folds last-write-wins', () => {
    const events = [
      { type: 'turn/start', data: { turn: 1 } },
      writeEvent([todo('old', 'completed')]),
      writeEvent([todo('new', 'in_progress'), todo('next')]),
    ];
    expect(latestTodos(events)).toEqual([todo('new', 'in_progress'), todo('next')]);
  });

  it('sees an emptied list as the current state', () => {
    const events = [writeEvent([todo('x')]), writeEvent([])];
    expect(latestTodos(events)).toEqual([]);
  });

  it('returns [] when no todo was ever written', () => {
    expect(latestTodos([{ type: 'turn/start', data: {} }])).toEqual([]);
  });
});
