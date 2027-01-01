import { describe, expect, it } from 'vitest';
import { stripVTControlCharacters } from 'node:util';
import { ToolRow } from '../src/interactive-mode/tools-row.ts';

/**
 * Unit tests for the collapsed/expanded tool row. The component is pure
 * (summary construction, per-tool suffixes, truncation detection, mouse
 * toggling, render caching), so it needs no mocks — only the real theme.
 */

const plain = (row: ToolRow, width = 80): string =>
  row.render(width).map(stripVTControlCharacters).join('\n');

function makeReadRow(): ToolRow {
  const row = new ToolRow('read src/main.ts');
  row.setCall(JSON.stringify({ path: 'src/main.ts' }));
  return row;
}

describe('lifecycle state', () => {
  it('starts in the calling state with the summary label', () => {
    const row = makeReadRow();
    expect(row.toolState).toBe('calling');
    expect(row.summary).toBe('read src/main.ts');
    expect(row.isExpanded).toBe(false);
    expect(row.callArguments).toBe('{"path":"src/main.ts"}');
    expect(new ToolRow('read x.ts').callArguments).toBeUndefined();
  });

  it('markRunning moves calling → running once', () => {
    const row = makeReadRow();
    row.markRunning();
    expect(row.toolState).toBe('running');
    row.finish('ok', 'done');
    row.markRunning(); // no-op after finishing
    expect(row.toolState).toBe('success');
  });

  it('setRunning is the long-running alias with the same guard', () => {
    const row = makeReadRow();
    row.setRunning();
    expect(row.toolState).toBe('running');
    row.setRunning(); // already running — stays
    expect(row.toolState).toBe('running');
  });

  it('setSummary ignores an identical value', () => {
    const row = makeReadRow();
    const before = plain(row);
    row.setSummary('read src/main.ts');
    expect(plain(row)).toBe(before);
    row.setSummary('read other.ts');
    expect(row.summary).toBe('read other.ts');
  });

  it('setCall and updateArgs keep the raw call JSON', () => {
    const row = new ToolRow('bash ls');
    row.setCall('{"command":"ls"}');
    expect(row.callArguments).toBe('{"command":"ls"}');
    row.updateArgs({ command: 'ls -la' });
    expect(row.callArguments).toContain('ls -la');
  });
});

describe('finish() summary construction', () => {
  it('builds a success summary with the read range suffix and duration', () => {
    const row = makeReadRow();
    row.finish(
      'ok',
      'file contents',
      undefined,
      { totalLines: 1, offset: 0, lines: [{ number: 1, text: 'a' }] },
      1234
    );
    expect(row.toolState).toBe('success');
    expect(row.summary).toContain('✓');
    expect(row.summary).toContain('read');
    expect(row.summary).toContain('0-0/1');
    expect(row.summary).toContain('1,234ms');
  });

  it('marks truncated results with the warning icon', () => {
    const row = makeReadRow();
    row.finish('ok', 'partial', undefined, { truncated: true });
    expect(row.toolState).toBe('truncated');
    expect(row.summary).toContain('⚠');
  });

  it('derives truncation from lines < totalLines', () => {
    const row = makeReadRow();
    row.finish('ok', 'partial', undefined, {
      totalLines: 100,
      lines: [{ number: 1, text: 'a' }],
    });
    expect(row.toolState).toBe('truncated');
  });

  it('keeps the error state when truncation metadata is present', () => {
    const row = makeReadRow();
    row.finish('error', 'boom', 'failed', { truncated: true });
    expect(row.toolState).toBe('error');
    expect(row.summary).toContain('✗');
  });

  it('maps error reasons to stable error codes', () => {
    const cases: [string, string][] = [
      ['ENOENT: no such file or directory', 'ENOENT'],
      ['file not found', 'ENOENT'],
      ['Permission denied by policy', 'EACCES'],
      ['stale file handle', 'STALE'],
      ['version mismatch on write', 'STALE'],
      ['old_string did not match', 'NOT_FOUND'],
      ['timeout exceeded', 'TIMEOUT'],
      ['request denied', 'DENIED'],
      ['something else entirely', 'ERROR'],
    ];
    for (const [reason, code] of cases) {
      const row = makeReadRow();
      row.finish('error', 'detail line', reason);
      expect(row.summary).toContain(`[${code}]`);
    }
  });

  it('falls back to the result text and a generic code without a reason', () => {
    const row = makeReadRow();
    row.finish('error', 'raw failure text');
    expect(row.summary).toContain('[ERROR]');
    expect(row.summary).toContain('raw failure text');

    const blank = makeReadRow();
    blank.finish('error', '');
    expect(blank.summary).toContain('Tool failed');
  });
});

describe('per-tool targets and suffixes', () => {
  it('reads the target from each tool argument idiom', () => {
    const targets: [string, Record<string, unknown>, string][] = [
      ['read', { path: 'src/a.ts' }, 'src/a.ts'],
      ['write', { path: 'out.txt' }, 'out.txt'],
      ['edit', { path: 'out.txt' }, 'out.txt'],
      ['grep', { pattern: 'TODO' }, 'TODO'],
      ['glob', { pattern: '**/*.ts' }, '**/*.ts'],
      ['find', { path: 'src', pattern: '*.ts' }, 'src *.ts'],
      ['find', { pattern: '*.ts' }, '*.ts'],
      ['ls', { path: 'src' }, 'src'],
      ['bash', { command: 'ls -la' }, 'ls -la'],
    ];
    for (const [tool, args, expected] of targets) {
      const row = new ToolRow(tool);
      row.setCall(JSON.stringify(args));
      const rendered = plain(row);
      expect(rendered, tool).toContain(expected);
    }
  });

  it('falls back to the label for unknown tools and malformed args', () => {
    const unknown = new ToolRow('mystery-tool thing');
    expect(plain(unknown)).toContain('mystery-tool');

    const malformed = new ToolRow('read');
    malformed.setCall('{not json');
    rowFinishOk(malformed);
    expect(malformed.summary).toContain('read');
  });

  it('counts matches for glob and find results', () => {
    const glob = new ToolRow('glob');
    glob.setCall(JSON.stringify({ pattern: '**/*.ts' }));
    glob.finish('ok', '', undefined, { matches: ['a.ts', 'b.ts'] });
    expect(glob.summary).toContain(' 2');

    const find = new ToolRow('find');
    find.setCall(JSON.stringify({ pattern: '*.ts' }));
    find.finish('ok', '', undefined, { matches: ['a.ts'] });
    expect(find.summary).toContain(' 1');
  });

  it('counts directories and files for ls', () => {
    const row = new ToolRow('ls');
    row.setCall(JSON.stringify({ path: '.' }));
    row.finish('ok', '', undefined, { dirs: ['a', 'b'], files: ['c'] });
    expect(row.summary).toContain('2D/1F');
  });

  it('marks write results as CREATE or UPDATE', () => {
    const create = new ToolRow('write');
    create.setCall(JSON.stringify({ path: 'new.txt' }));
    create.finish('ok', 'bytes', undefined, { operation: 'create' });
    expect(create.summary).toContain('[CREATE]');

    const update = new ToolRow('write');
    update.setCall(JSON.stringify({ path: 'old.txt' }));
    update.finish('ok', 'bytes', undefined, { operation: 'update' });
    expect(update.summary).toContain('[UPDATE]');
  });
});

function rowFinishOk(row: ToolRow): void {
  row.finish('ok', '');
}

describe('toggle and expansion', () => {
  it('refuses to toggle a row without details', () => {
    const row = new ToolRow('read x.ts');
    expect(row.toggle()).toBe(false);
    expect(row.isExpanded).toBe(false);
  });

  it('toggles and renders detail lines once expanded', () => {
    const row = makeReadRow();
    row.finish('ok', 'result body', undefined, { totalLines: 1, offset: 0, lines: [] });
    expect(row.toggle()).toBe(true);
    expect(row.isExpanded).toBe(true);
    const expanded = row.render(80);
    expect(expanded.length).toBeGreaterThan(1);
    expect(row.toggle()).toBe(true); // toggles back
    expect(row.isExpanded).toBe(false);
  });
});

describe('handleMouse', () => {
  const mouse = (type: string, overrides: Record<string, unknown> = {}) =>
    ({
      type,
      button: 'left',
      y: 0,
      ...overrides,
    }) as never;

  it('ignores non-left buttons, other rows, and detail-less rows', () => {
    const row = new ToolRow('read x.ts');
    expect(row.handleMouse(mouse('press', { button: 'right' }))).toBeUndefined();
    expect(row.handleMouse(mouse('press', { y: 2 }))).toBeUndefined();
    expect(row.handleMouse(mouse('press'))).toBeUndefined(); // no details
  });

  it('handles press, click (toggle), and release on a row with details', () => {
    const row = makeReadRow();
    expect(row.handleMouse(mouse('press'))).toEqual({ handled: true, capture: true });
    expect(row.handleMouse(mouse('click'))).toEqual({ handled: true, render: true });
    expect(row.isExpanded).toBe(true);
    expect(row.handleMouse(mouse('release'))).toEqual({ handled: true });
    expect(row.handleMouse(mouse('move'))).toBeUndefined();
  });
});

describe('render caching', () => {
  it('returns the cached lines for an unchanged revision and width', () => {
    const row = makeReadRow();
    const first = row.render(80);
    const second = row.render(80);
    expect(second).toBe(first); // same array reference
  });

  it('re-renders after a state change and after invalidate()', () => {
    const row = makeReadRow();
    const first = row.render(80);
    row.markRunning();
    const afterState = row.render(80);
    expect(afterState).not.toBe(first);

    const cached = row.render(80);
    row.invalidate();
    expect(row.render(80)).not.toBe(cached);
  });

  it('re-renders when the width changes', () => {
    const row = makeReadRow();
    const wide = row.render(120);
    const narrow = row.render(40);
    expect(narrow).not.toBe(wide);
    // Visible width (ANSI stripped) fits the requested column count.
    const visible = (narrow[0] ?? '').replace(/\x1b\[[0-9;]*m/g, '');
    expect(visible.length).toBeLessThanOrEqual(40);
  });

  it('shows the elapsed timer only while running', () => {
    const row = makeReadRow();
    expect(plain(row)).not.toMatch(/\d+\.\d+s/);
    row.setRunning();
    expect(plain(row)).toMatch(/\d+\.\d+s/);
  });

  it('reuses the suffix cache for identical results', () => {
    const row = new ToolRow('ls');
    row.setCall(JSON.stringify({ path: '.' }));
    row.finish('ok', '', undefined, { dirs: [], files: ['x'] });
    const first = plain(row);
    row.finish('ok', '', undefined, { dirs: [], files: ['x'] });
    expect(plain(row)).toBe(first);
  });

  it('updateResult changes the rendered suffix without finalizing', () => {
    const row = new ToolRow('ls');
    row.setCall(JSON.stringify({ path: '.' }));
    row.finish('ok', '', undefined, { dirs: [], files: ['x'] });
    expect(plain(row)).toContain('0D/1F');
    row.updateResult('');
    // Still success state; the empty result keeps the row rendering.
    expect(row.toolState).toBe('success');
    expect(plain(row).length).toBeGreaterThan(0);
  });
});
