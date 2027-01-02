import { describe, expect, it, vi } from 'vitest';
import { stripVTControlCharacters } from 'node:util';
import {
  SelectSubmenu,
  SteppedSubmenu,
  type SteppedSubmenuStep,
  type SubmenuOption,
} from '../src/interactive-mode/components/settings-submenu.ts';

const ENTER = '\r';
const ESC = '\x1b';
const DOWN = '\x1b[B';
const plain = (value: string) => stripVTControlCharacters(value);

const OPTIONS: SubmenuOption[] = [
  { value: 'one', label: 'Option One', description: 'first' },
  { value: 'two', label: 'Option Two', description: 'second' },
  { value: 'three', label: 'Option Three' },
];

function makeSubmenu(
  overrides: {
    options?: SubmenuOption[];
    currentValue?: string;
    description?: string;
    searchable?: boolean;
    withSelectionChange?: boolean;
  } = {}
) {
  const onSelect = vi.fn();
  const onCancel = vi.fn();
  const onSelectionChange = vi.fn();
  const component = new SelectSubmenu(
    'Settings Title',
    overrides.description ?? 'Configure things',
    overrides.options ?? OPTIONS,
    overrides.currentValue ?? 'one',
    onSelect,
    onCancel,
    overrides.withSelectionChange ? onSelectionChange : undefined,
    overrides.searchable === undefined ? undefined : { searchable: overrides.searchable }
  );
  const shown = (width = 80) => plain(component.render(width).join('\n'));
  return { component, onSelect, onCancel, onSelectionChange, shown };
}

describe('SelectSubmenu rendering', () => {
  it('renders the title, description, options and the non-searchable hint', () => {
    const h = makeSubmenu();
    const shown = h.shown();
    expect(shown).toContain('Settings Title');
    expect(shown).toContain('Configure things');
    expect(shown).toContain('Option One');
    expect(shown).toContain('Enter to select · Esc to go back');
    expect(shown).not.toContain('Type to filter');
  });

  it('omits the description row when the description is empty', () => {
    const h = makeSubmenu({ description: '' });
    expect(h.shown()).not.toContain('Configure things');
    expect(h.shown()).toContain('Option One');
  });

  it('shows the searchable hint and filter input when searchable', () => {
    const h = makeSubmenu({ searchable: true });
    const shown = h.shown();
    expect(shown).toContain('Type to filter');
  });

  it('honours a custom layout option without crashing', () => {
    const onSelect = vi.fn();
    const component = new SelectSubmenu('T', '', OPTIONS, '', onSelect, vi.fn(), undefined, {
      searchable: false,
      layout: { minPrimaryColumnWidth: 8, maxPrimaryColumnWidth: 20 },
    });
    expect(component.render(80).length).toBeGreaterThan(0);
  });
});

describe('SelectSubmenu input handling', () => {
  it('selects the preselected value on Enter', () => {
    const h = makeSubmenu({ currentValue: 'two' });
    h.component.handleInput(ENTER);
    expect(h.onSelect).toHaveBeenCalledWith('two');
  });

  it('falls back to the first option when the preselect value is unknown', () => {
    const h = makeSubmenu({ currentValue: 'missing' });
    h.component.handleInput(ENTER);
    expect(h.onSelect).toHaveBeenCalledWith('one');
  });

  it('cancels on Escape', () => {
    const h = makeSubmenu();
    h.component.handleInput(ESC);
    expect(h.onCancel).toHaveBeenCalledTimes(1);
  });

  it('moves the selection with arrow keys and reports selection changes', () => {
    const h = makeSubmenu({ withSelectionChange: true });
    h.component.handleInput(DOWN);
    h.component.handleInput(ENTER);
    expect(h.onSelect).toHaveBeenCalledWith('two');
    expect(h.onSelectionChange).toHaveBeenCalledWith('two');
  });

  it('does not install a selection-change callback when none was given', () => {
    const h = makeSubmenu();
    h.component.handleInput(DOWN);
    h.component.handleInput(ENTER);
    expect(h.onSelect).toHaveBeenCalledWith('two');
    expect(h.onSelectionChange).not.toHaveBeenCalled();
  });

  it('filters the options when searchable and typing', () => {
    const h = makeSubmenu({ searchable: true, currentValue: 'one' });
    h.component.handleInput('t');
    h.component.handleInput('w');
    h.component.handleInput('o');
    const shown = h.shown();
    expect(shown).toContain('Option Two');
    expect(shown).not.toContain('Option Three');
    h.component.handleInput(ENTER);
    expect(h.onSelect).toHaveBeenCalledWith('two');
  });

  it('keeps navigation keys routed to the list while searchable', () => {
    const h = makeSubmenu({ searchable: true, currentValue: 'one' });
    h.component.handleInput(DOWN);
    h.component.handleInput(ENTER);
    expect(h.onSelect).toHaveBeenCalledWith('two');
  });

  it('cancels from the list while searchable on Escape', () => {
    const h = makeSubmenu({ searchable: true });
    h.component.handleInput(ESC);
    expect(h.onCancel).toHaveBeenCalledTimes(1);
  });

  it('restores the full list when the query is cleared', () => {
    const h = makeSubmenu({ searchable: true });
    h.component.handleInput('t');
    h.component.handleInput('w');
    h.component.handleInput('o');
    const input = (h.component as unknown as { searchInput?: { setValue(v: string): void } })
      .searchInput;
    input?.setValue('');
    h.component.handleInput('\x7f');
    expect(h.shown()).toContain('Option Three');
  });

  it('submits from the search input by selecting the highlighted item', () => {
    const h = makeSubmenu({ searchable: true, currentValue: 'one' });
    const input = (
      h.component as unknown as {
        searchInput?: { onSubmit?: () => void; setValue(v: string): void };
      }
    ).searchInput;
    input?.setValue('thr');
    // Trigger the onSubmit wired in the constructor with the current filter value.
    input?.onSubmit?.();
    expect(h.onSelect).toHaveBeenCalledWith('one');
  });
});

const STEPS: SteppedSubmenuStep[] = [
  {
    key: 'editor',
    title: 'Editor Settings',
    description: 'Configure editor',
    options: () => [
      { value: 'padding', label: 'Padding' },
      { value: 'wrap', label: 'Wrap' },
    ],
    preselect: () => 'wrap',
  },
  {
    key: 'session',
    title: (ctx) => `Session after ${ctx['editor']}`,
    description: (ctx) => `Editor was ${ctx['editor']}`,
    options: (ctx) => [
      { value: `${ctx['editor']}-a`, label: 'A' },
      { value: `${ctx['editor']}-b`, label: 'B' },
    ],
  },
];

function makeStepped(steps: SteppedSubmenuStep[] = STEPS, opts: Record<string, unknown> = {}) {
  const onComplete = vi.fn();
  const onCancel = vi.fn();
  const component = new SteppedSubmenu(steps, onComplete, onCancel, opts);
  const shown = (width = 80) => plain(component.render(width).join('\n'));
  return { component, onComplete, onCancel, shown };
}

describe('SteppedSubmenu', () => {
  it('walks through the steps and completes with the accumulated context', () => {
    const h = makeStepped();
    expect(h.shown()).toContain('Step 1/2');
    expect(h.shown()).toContain('Editor Settings');
    // Preselect 'wrap'
    h.component.handleInput(ENTER);
    expect(h.shown()).toContain('Step 2/2');
    expect(h.shown()).toContain('Session after wrap');
    h.component.handleInput(ENTER);
    expect(h.onComplete).toHaveBeenCalledWith({ editor: 'wrap', session: 'wrap-a' });
    expect(h.onCancel).toHaveBeenCalledTimes(1);
  });

  it('goes back a step on Escape and drops the step value from context', () => {
    const h = makeStepped();
    h.component.handleInput(ENTER);
    expect(h.shown()).toContain('Step 2/2');
    h.component.handleInput(ESC);
    expect(h.shown()).toContain('Step 1/2');
    h.component.handleInput(ENTER);
    h.component.handleInput(ENTER);
    expect(h.onComplete).toHaveBeenCalledWith({ editor: 'wrap', session: 'wrap-a' });
  });

  it('cancels when Escape is pressed at step 0', () => {
    const h = makeStepped();
    h.component.handleInput(ESC);
    expect(h.onCancel).toHaveBeenCalledTimes(1);
    expect(h.onComplete).not.toHaveBeenCalled();
  });

  it('loops back to step 0 when loop is enabled and keeps no stale context', () => {
    const h = makeStepped(STEPS, { loop: true });
    h.component.handleInput(ENTER);
    h.component.handleInput(ENTER);
    expect(h.onComplete).toHaveBeenCalledWith({ editor: 'wrap', session: 'wrap-a' });
    expect(h.onCancel).not.toHaveBeenCalled();
    expect(h.shown()).toContain('Step 1/2');
    h.component.handleInput(ENTER);
    h.component.handleInput(ENTER);
    expect(h.onComplete).toHaveBeenLastCalledWith({ editor: 'wrap', session: 'wrap-a' });
  });

  it('accepts initial context and a starting step', () => {
    const h = makeStepped(STEPS, {
      initialContext: { editor: 'padding' },
      startAtStep: 1,
    });
    expect(h.shown()).toContain('Session after padding');
    expect(h.shown()).toContain('Step 2/2');
    h.component.handleInput(ENTER);
    expect(h.onComplete).toHaveBeenCalledWith({ editor: 'padding', session: 'padding-a' });
  });

  it('uses the step label only when more than one step exists', () => {
    const single: SteppedSubmenuStep[] = [STEPS[0]!];
    const h = makeStepped(single);
    expect(h.shown()).not.toContain('Step 1/1');
    expect(h.shown()).toContain('Editor Settings');
  });

  it('passes searchable and layout options to the step submenu', () => {
    const steps: SteppedSubmenuStep[] = [
      {
        key: 'x',
        title: 'Searchable',
        options: () => OPTIONS,
        searchable: true,
        layout: { minPrimaryColumnWidth: 10, maxPrimaryColumnWidth: 24 },
      },
    ];
    const h = makeStepped(steps);
    expect(h.shown()).toContain('Type to filter');
    h.component.handleInput('t');
    h.component.handleInput('h');
    h.component.handleInput('r');
    h.component.handleInput(ENTER);
    expect(h.onComplete).toHaveBeenCalledWith({ x: 'three' });
  });

  it('throws when started at a step that does not exist', () => {
    expect(() => makeStepped(STEPS, { startAtStep: 9 })).toThrow('SteppedSubmenu: missing step 9');
  });

  it('delegates invalidate to the active component', () => {
    const h = makeStepped();
    expect(() => h.component.invalidate()).not.toThrow();
  });
});
