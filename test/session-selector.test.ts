import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stripVTControlCharacters } from 'node:util';
import {
  SessionSelector,
  formatAge,
  shortenHome,
  type SessionSelectorOptions,
} from '../src/interactive-mode/session-selector.ts';
import type { SessionRecord } from '../src/interactive-mode/components/session-selector-search.ts';

/**
 * Render-to-text harness tests for the DSH session picker: the component is
 * real (pi-tui Container), the callbacks are mocks, and every key is the raw
 * terminal sequence the app keybindings manager actually matches (probed
 * against `getAppKeybindings().matches`).
 */

// Raw key sequences verified against the live keybinding manager.
const TAB = '\t'; // tui.input.tab — scope toggle
const UP = '\x1b[A';
const DOWN = '\x1b[B';
const PAGE_UP = '\x1b[5~';
const PAGE_DOWN = '\x1b[6~';
const ENTER = '\r'; // tui.select.confirm
const ESC = '\x1b'; // tui.select.cancel
const CTRL_D = '\x04'; // app.session.delete
const CTRL_R = '\x12'; // app.session.rename
const CTRL_N = '\x0e'; // app.session.toggleNamedFilter
// modifyOtherKeys encodings for the shift+ctrl combos (probe-verified).
const SHIFT_CTRL_D = '\x1b[27;6;100~'; // app.session.deleteMultiple
const CTRL_SHIFT_S = '\x1b[27;6;115~'; // app.session.toggleSort
const SPACE = ' ';

const BASE_TIME = 1_700_000_000_000;

function makeSession(overrides: Partial<SessionRecord> & { id: string }): SessionRecord {
  return {
    title: overrides.id,
    directory: '/proj/a',
    archived: false,
    pinned: false,
    modified: BASE_TIME,
    messageCount: 3,
    ...overrides,
  };
}

interface Harness {
  selector: SessionSelector;
  callbacks: SessionSelectorOptions;
  plain: (width?: number) => string;
}

let active: SessionSelector[] = [];

function makeSelector(
  sessions: SessionRecord[],
  overrides: Partial<SessionSelectorOptions> = {}
): Harness {
  const callbacks: SessionSelectorOptions = {
    onSelect: vi.fn(),
    onCancel: vi.fn(),
    onToggleScope: vi.fn(),
    onToggleSort: vi.fn(),
    onToggleNamedFilter: vi.fn(),
    onTogglePath: vi.fn(),
    onDelete: vi.fn(),
    onDeleteMultiple: vi.fn(),
    onRename: vi.fn(),
    requestRender: vi.fn(),
    ...overrides,
  };
  const selector = new SessionSelector(callbacks);
  active.push(selector);
  selector.setSessions(sessions);
  return {
    selector,
    callbacks,
    plain: (width = 80) => selector.render(width).map(stripVTControlCharacters).join('\n'),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  for (const selector of active) selector.dispose();
  active = [];
  vi.useRealTimers();
});

describe('rendering', () => {
  it('shows the no-match empty state without sessions', () => {
    const h = makeSelector([]);
    expect(h.plain()).toContain('No sessions match');
  });

  it('renders rows with label, message count, and age', () => {
    const h = makeSelector([makeSession({ id: 's-1', title: 'Alpha work', messageCount: 7 })]);
    const text = h.plain();
    expect(text).toContain('Alpha work');
    expect(text).toContain('7 msg');
    expect(text).toContain(formatAge(BASE_TIME));
  });

  it('marks the current session and pinned sessions', () => {
    const h = makeSelector(
      [
        makeSession({ id: 'cur', title: 'Current one' }),
        makeSession({ id: 'pin', title: 'Pinned one', pinned: true }),
      ],
      { currentSessionId: 'cur' }
    );
    const text = h.plain();
    expect(text).toContain('current');
    expect(text).toContain('pinned');
    expect(text).toContain('✓');
    expect(text).toContain('★');
  });

  it('falls back to the id when the title is blank', () => {
    const h = makeSelector([makeSession({ id: 's-404', title: '   ' })]);
    expect(h.plain()).toContain('s-404');
  });

  it('hides archived sessions', () => {
    const h = makeSelector([
      makeSession({ id: 'live' }),
      makeSession({ id: 'gone', archived: true }),
    ]);
    expect(h.plain()).toContain('live');
    expect(h.plain()).not.toContain('gone');
  });

  it('virtualizes long lists with a position indicator', () => {
    const many = Array.from({ length: 15 }, (_, i) =>
      makeSession({ id: `s-${i}`, title: `Session ${i}` })
    );
    const h = makeSelector(many);
    const text = h.plain();
    expect(text).toContain('(1/15)');
    // Only the visible window renders; far-away rows stay out.
    expect(text).not.toContain('Session 14');
  });

  it('truncates labels when the terminal is narrow', () => {
    const h = makeSelector([makeSession({ id: 'wide', title: 'A'.repeat(120) })]);
    expect(h.plain(40)).toContain('…');
  });
});

describe('scope toggle', () => {
  it('filters to the current folder and back', () => {
    const h = makeSelector(
      [
        makeSession({ id: 'here', directory: '/proj/a' }),
        makeSession({ id: 'elsewhere', directory: '/proj/b' }),
      ],
      { currentDirectory: '/proj/a' }
    );
    h.selector.handleInput(TAB);
    expect(h.callbacks.onToggleScope).toHaveBeenCalledWith('current');
    expect(h.plain()).toContain('here');
    expect(h.plain()).not.toContain('elsewhere');

    h.selector.handleInput(TAB);
    expect(h.callbacks.onToggleScope).toHaveBeenLastCalledWith('all');
    expect(h.plain()).toContain('elsewhere');
  });

  it('shows the folder-specific empty hint', () => {
    const h = makeSelector([makeSession({ id: 'elsewhere', directory: '/proj/b' })], {
      currentDirectory: '/proj/a',
    });
    h.selector.handleInput(TAB);
    expect(h.plain()).toContain('No sessions in this folder');
  });
});

describe('sort toggle', () => {
  it('cycles threaded → recent → relevance → threaded', () => {
    const h = makeSelector([makeSession({ id: 's-1' })]);
    h.selector.handleInput(CTRL_SHIFT_S);
    expect(h.callbacks.onToggleSort).toHaveBeenCalledWith('recent');
    h.selector.handleInput(CTRL_SHIFT_S);
    expect(h.callbacks.onToggleSort).toHaveBeenCalledWith('relevance');
    h.selector.handleInput(CTRL_SHIFT_S);
    expect(h.callbacks.onToggleSort).toHaveBeenCalledWith('threaded');
  });

  it('orders recent mode by modified descending', () => {
    const h = makeSelector([
      makeSession({ id: 'old', title: 'OLD SESSION', modified: BASE_TIME }),
      makeSession({ id: 'new', title: 'NEW SESSION', modified: BASE_TIME + 86_400_000 }),
    ]);
    h.selector.handleInput(CTRL_SHIFT_S); // → recent
    const text = h.plain();
    expect(text.indexOf('NEW SESSION')).toBeLessThan(text.indexOf('OLD SESSION'));
  });
});

describe('named filter', () => {
  it('shows only titled sessions when the filter is on', () => {
    const h = makeSelector([
      makeSession({ id: 'named', title: 'Has a name' }),
      makeSession({ id: 'unnamed', title: '' }),
    ]);
    h.selector.handleInput(CTRL_N);
    expect(h.callbacks.onToggleNamedFilter).toHaveBeenCalledWith('named');
    expect(h.plain()).toContain('named');
    expect(h.plain()).not.toContain('unnamed');

    h.selector.handleInput(CTRL_N);
    expect(h.callbacks.onToggleNamedFilter).toHaveBeenLastCalledWith('all');
    expect(h.plain()).toContain('unnamed');
  });
});

describe('search', () => {
  function typeQuery(h: Harness, query: string): void {
    for (const char of query) h.selector.handleInput(char);
    vi.advanceTimersByTime(100); // past FILTER_DEBOUNCE_MS
  }

  it('filters rows by plain tokens after the debounce', () => {
    const h = makeSelector([
      makeSession({ id: 's-1', title: 'alpha work' }),
      makeSession({ id: 's-2', title: 'beta work' }),
    ]);
    typeQuery(h, 'alpha');
    const text = h.plain();
    expect(text).toContain('alpha work');
    expect(text).not.toContain('beta work');
  });

  it('supports re: regex mode', () => {
    const h = makeSelector([
      makeSession({ id: 's-1', title: 'project-apollo' }),
      makeSession({ id: 's-2', title: 'other' }),
    ]);
    typeQuery(h, 're:^project');
    const text = h.plain();
    expect(text).toContain('project-apollo');
    expect(text).not.toContain('other');
  });

  it('supports quoted single tokens', () => {
    const h = makeSelector([
      makeSession({ id: 's-1', title: 'fix the login bug' }),
      makeSession({ id: 's-2', title: 'fix the build bug' }),
    ]);
    typeQuery(h, '"login"');
    const text = h.plain();
    expect(text).toContain('fix the login bug');
    expect(text).not.toContain('fix the build bug');
  });

  // [NOT TESTABLE via UI: Space is consumed by multi-select before the search
  // input sees it, so multi-word quoted phrases cannot be typed into the
  // selector search box. Phrase parsing itself is covered by
  // test/session-search.test.ts.]

  it('coalesces rapid keystrokes into one filter pass', () => {
    const h = makeSelector([makeSession({ id: 's-1', title: 'alpha' })]);
    const before = vi.mocked(h.callbacks.requestRender).mock.calls.length;
    h.selector.handleInput('a');
    h.selector.handleInput('l');
    h.selector.handleInput('p');
    // Mid-burst the panel repaints for the input echo, but the list filter
    // runs once when the debounce fires.
    vi.advanceTimersByTime(100);
    const after = vi.mocked(h.callbacks.requestRender).mock.calls.length;
    expect(after).toBeGreaterThan(before);
    expect(h.plain()).toContain('alpha');
  });
});

describe('navigation and confirm', () => {
  const three = () => [
    makeSession({ id: 's-1', title: 'Row one' }),
    makeSession({ id: 's-2', title: 'Row two' }),
    makeSession({ id: 's-3', title: 'Row three' }),
  ];

  it('moves the cursor down and up, clamped at both ends', () => {
    const h = makeSelector(three());
    // The cursor glyph and the row marker occupy two cells before the label.
    h.selector.handleInput(DOWN);
    expect(h.plain()).toMatch(/›\s+Row two/);
    h.selector.handleInput(UP);
    expect(h.plain()).toMatch(/›\s+Row one/);
    h.selector.handleInput(UP); // clamps at the top
    expect(h.plain()).toMatch(/›\s+Row one/);
  });

  it('jumps a page down and up', () => {
    const many = Array.from({ length: 15 }, (_, i) =>
      makeSession({ id: `s-${i}`, title: `Page row ${i}` })
    );
    const h = makeSelector(many);
    h.selector.handleInput(PAGE_DOWN);
    expect(h.plain()).toContain('Page row 10');
    h.selector.handleInput(PAGE_UP);
    expect(h.plain()).toContain('Page row 0');
  });

  it('confirms the selected session id', () => {
    const h = makeSelector(three());
    h.selector.handleInput(DOWN);
    h.selector.handleInput(ENTER);
    expect(h.callbacks.onSelect).toHaveBeenCalledWith('s-2');
  });

  it('cancels', () => {
    const h = makeSelector(three());
    h.selector.handleInput(ESC);
    expect(h.callbacks.onCancel).toHaveBeenCalledOnce();
  });

  it('keeps the selection across a session reload by id', () => {
    const h = makeSelector(three());
    h.selector.handleInput(DOWN);
    // Reload with an extra row prepended: the selection must follow s-2.
    h.selector.setSessions([makeSession({ id: 's-0', title: 'Row zero' }), ...three()]);
    expect(h.plain()).toMatch(/›\s+Row two/);
  });
});

describe('delete, multi-select, rename', () => {
  it('deletes a non-current session', () => {
    const h = makeSelector(
      [
        makeSession({ id: 'cur', title: 'Current' }),
        makeSession({ id: 'doomed', title: 'Doomed' }),
      ],
      { currentSessionId: 'cur' }
    );
    h.selector.handleInput(DOWN);
    h.selector.handleInput(CTRL_D);
    expect(h.callbacks.onDelete).toHaveBeenCalledWith('doomed');
  });

  it('refuses to archive the current session with a status notice', () => {
    const h = makeSelector([makeSession({ id: 'cur', title: 'Current' })], {
      currentSessionId: 'cur',
    });
    h.selector.handleInput(CTRL_D);
    expect(h.callbacks.onDelete).not.toHaveBeenCalled();
    expect(h.plain()).toContain('Cannot archive the current session');
  });

  it('space toggles multi-select and skips the current session', () => {
    const h = makeSelector(
      [
        makeSession({ id: 'cur', title: 'Current' }),
        makeSession({ id: 'pick', title: 'Pickable' }),
      ],
      { currentSessionId: 'cur' }
    );
    h.selector.handleInput(SPACE); // current — ignored
    expect(h.plain()).not.toContain('selected');
    h.selector.handleInput(DOWN);
    h.selector.handleInput(SPACE);
    expect(h.plain()).toContain('selected');
    // Walk back to the pickable row and toggle the selection off.
    h.selector.handleInput(UP);
    h.selector.handleInput(SPACE); // current — ignored, selection stays
    expect(h.plain()).toContain('selected');
    h.selector.handleInput(DOWN);
    h.selector.handleInput(SPACE);
    expect(h.plain()).not.toContain('selected');
  });

  it('deletes the multi-selection and clears it', () => {
    const h = makeSelector([
      makeSession({ id: 'a', title: 'Alpha' }),
      makeSession({ id: 'b', title: 'Beta' }),
    ]);
    h.selector.handleInput(SPACE);
    h.selector.handleInput(DOWN);
    h.selector.handleInput(SPACE);
    h.selector.handleInput(SHIFT_CTRL_D);
    expect(h.callbacks.onDeleteMultiple).toHaveBeenCalledWith(['a', 'b']);
    expect(h.plain()).not.toContain('selected');
  });

  it('notices when multi-delete has nothing selected', () => {
    const h = makeSelector([makeSession({ id: 'a', title: 'Alpha' })]);
    h.selector.handleInput(SHIFT_CTRL_D);
    expect(h.callbacks.onDeleteMultiple).not.toHaveBeenCalled();
    expect(h.plain()).toContain('No sessions selected');
  });

  it('renames the selected session', () => {
    const h = makeSelector([
      makeSession({ id: 'a', title: 'Alpha' }),
      makeSession({ id: 'b', title: 'Beta' }),
    ]);
    h.selector.handleInput(DOWN);
    h.selector.handleInput(CTRL_R);
    expect(h.callbacks.onRename).toHaveBeenCalledWith('b');
  });

  it('honours the canDelete / canMultiDelete / canRename flags', () => {
    const sessions = [makeSession({ id: 'a', title: 'Alpha' })];
    const noDelete = makeSelector(sessions, { canDelete: false });
    noDelete.selector.handleInput(CTRL_D);
    expect(noDelete.callbacks.onDelete).not.toHaveBeenCalled();

    const noMulti = makeSelector(sessions, { canMultiDelete: false });
    noMulti.selector.handleInput(SPACE);
    expect(noMulti.plain()).not.toContain('selected');

    const noRename = makeSelector(sessions, { canRename: false });
    noRename.selector.handleInput(CTRL_R);
    expect(noRename.callbacks.onRename).not.toHaveBeenCalled();
  });
});

describe('status and lifecycle', () => {
  it('shows error and info statuses', () => {
    const h = makeSelector([makeSession({ id: 'a' })]);
    h.selector.setStatus({ type: 'error', message: 'Something broke' });
    expect(h.plain()).toContain('Something broke');
    h.selector.setStatus({ type: 'info', message: 'All good' });
    expect(h.plain()).toContain('All good');
  });

  it('renders the loading state', () => {
    const h = makeSelector([makeSession({ id: 'a' })]);
    h.selector.setLoading();
    expect(h.callbacks.requestRender).toHaveBeenCalled();
  });

  it('dispose clears a pending filter timer', () => {
    const h = makeSelector([makeSession({ id: 'a', title: 'alpha' })]);
    h.selector.handleInput('x'); // schedules the debounced filter
    h.selector.dispose();
    active = active.filter((selector) => selector !== h.selector);
    expect(() => vi.advanceTimersByTime(200)).not.toThrow();
  });
});

describe('re-exports', () => {
  it('formatAge and shortenHome stay reachable from the selector module', () => {
    expect(typeof formatAge).toBe('function');
    expect(shortenHome('/home/x/y')).toContain('y');
  });
});

// Restored verbatim from the original session-selector.test.ts (pre-Cycle-22):
// the age-unit regression guard the module shipped with.
describe('formatAge (restored regression guard)', () => {
  it('reports each age in its own unit', () => {
    const now = Date.now();
    expect(formatAge(now - 30_000)).toBe('now');
    expect(formatAge(now - 5 * 60_000)).toBe('5m');
    // 90 minutes is 1 hour — the old code divided minutes by 3,600,000 and
    // rendered every session older than an hour as "0h".
    expect(formatAge(now - 90 * 60_000)).toBe('1h');
    expect(formatAge(now - 23 * 3_600_000)).toBe('23h');
    expect(formatAge(now - 25 * 3_600_000)).toBe('1d');
    expect(formatAge(now - 10 * 86_400_000)).toBe('1w');
    // A future timestamp (clock skew between hosts) never renders negative.
    expect(formatAge(now + 60_000)).toBe('now');
  });
});
