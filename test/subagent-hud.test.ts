import { describe, expect, it } from 'vitest';
import {
  subagentLabel,
  subagentLines,
  subagentSummary,
} from '../src/interactive-mode/subagent-hud.ts';
import type { SubagentInfo } from '../src/runtime/contract.ts';

function child(overrides: Partial<SubagentInfo> = {}): SubagentInfo {
  return {
    id: 'sess-1234',
    label: 'research the thing',
    depth: 1,
    activity: 'running',
    hasChildren: false,
    ...overrides,
  };
}

describe('subagentSummary', () => {
  it('renders the running/total footer line', () => {
    const rows = [child(), child({ id: 'a', activity: 'inactive' })];
    expect(subagentSummary(rows)).toBe('🤖 Subagents: 1/2 (1 inactive)');
  });

  it('is undefined when there are no children', () => {
    expect(subagentSummary([])).toBeUndefined();
  });
});

describe('subagentLabel', () => {
  it('prefers the durable path over the raw id', () => {
    expect(subagentLabel(child({ path: 'planner' }))).toBe('planner');
  });

  it('falls back to the creation label', () => {
    expect(subagentLabel(child({ label: 'research the thing' }))).toBe('research the thing');
  });

  it('falls back to the session id when nothing is named', () => {
    expect(subagentLabel(child({ id: 'sess-1234', label: 'sess-1234' }))).toBe('sess-1234');
  });

  it('indents deeper descendants', () => {
    expect(subagentLabel(child({ path: 'a/b/c', depth: 3 }))).toBe('    a/b/c');
  });
});

describe('subagentLines', () => {
  it('says so when the session delegated nothing', () => {
    const lines = subagentLines([]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('No subagent children in this session.');
  });

  it('renders one row per child and caps at maxLines', () => {
    const rows = [child(), child({ id: 'b' }), child({ id: 'c' })];
    const lines = subagentLines(rows, 2);
    expect(lines).toHaveLength(3);
    expect(lines[2]).toContain('… and 1 more');
  });

  it('marks children that themselves have children', () => {
    const lines = subagentLines([child({ hasChildren: true })]);
    expect(lines[0]).toContain('▸');
  });
});
