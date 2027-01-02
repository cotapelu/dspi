import { afterEach, describe, expect, it, vi } from 'vitest';
import { stripVTControlCharacters } from 'node:util';
import { ModelSelectorComponent } from '../src/interactive-mode/model-selector.ts';
import { FILTER_DEBOUNCE_MS } from '../src/utils/constants.ts';
import type { ModelRuntime, TuiHost } from '../src/runtime/contract.ts';
import type { CatalogModel } from '../src/runtime/contract.ts';
import type { ScopedModel } from '../src/interactive-mode/model-selector-render.ts';

const TAB = '\t';
const UP = '\x1b[A';
const DOWN = '\x1b[B';
const PAGE_UP = '\x1b[5~';
const PAGE_DOWN = '\x1b[6~';
const ENTER = '\r';
const ESC = '\x1b';
const CTRL_S = '\x13';
const CTRL_T = '\x14';

function model(id: string, provider = 'prov'): CatalogModel {
  return { provider, id, name: `Name ${id}` };
}

const plain = (value: string) => stripVTControlCharacters(value);
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

interface Options {
  snapshot?: CatalogModel[];
  currentModel?: CatalogModel;
  defaultModel?: CatalogModel;
  scopedModels?: ScopedModel[];
  initialSearchInput?: string;
  withCallbacks?: boolean;
  refresh?: (options: { signal: AbortSignal }) => Promise<unknown>;
  getError?: () => string | undefined;
}

interface Harness {
  component: ModelSelectorComponent;
  runtime: {
    getAvailableSnapshot: ReturnType<typeof vi.fn>;
    getModel: ReturnType<typeof vi.fn>;
    getError: ReturnType<typeof vi.fn>;
    refresh: ReturnType<typeof vi.fn>;
  };
  tui: { requestRender: ReturnType<typeof vi.fn> };
  onSelect: ReturnType<typeof vi.fn>;
  onCancel: ReturnType<typeof vi.fn>;
  onSelectAsDefault: ReturnType<typeof vi.fn>;
  onTestConnection: ReturnType<typeof vi.fn>;
  shown: (width?: number) => string;
}

const live: ModelSelectorComponent[] = [];

function create(options: Options = {}): Harness {
  const snapshot = options.snapshot ?? [model('alpha'), model('beta'), model('gamma')];
  const runtime = {
    getAvailableSnapshot: vi.fn(() => snapshot),
    getModel: vi.fn((provider: string, id: string) =>
      snapshot.find((item) => item.provider === provider && item.id === id)
    ),
    getError: vi.fn(() => options.getError?.()),
    refresh: vi.fn(
      options.refresh ?? (async () => ({ aborted: false, errors: new Map<string, Error>() }))
    ),
  };
  const tui = { requestRender: vi.fn() };
  const onSelect = vi.fn();
  const onCancel = vi.fn();
  const onSelectAsDefault = vi.fn();
  const onTestConnection = vi.fn(async () => {});
  const withCallbacks = options.withCallbacks ?? true;
  const component = new ModelSelectorComponent(
    tui as unknown as TuiHost,
    options.currentModel,
    runtime as unknown as ModelRuntime,
    options.scopedModels ?? [],
    onSelect,
    onCancel,
    options.initialSearchInput ?? '',
    withCallbacks ? onSelectAsDefault : undefined,
    options.defaultModel,
    withCallbacks ? onTestConnection : undefined
  );
  live.push(component);
  return {
    component,
    runtime,
    tui,
    onSelect,
    onCancel,
    onSelectAsDefault,
    onTestConnection,
    shown: (width = 120) => plain(component.render(width).join('\n')),
  };
}

afterEach(() => {
  for (const component of live.splice(0)) component.dispose();
  vi.useRealTimers();
});

describe('ModelSelectorComponent construction', () => {
  it('lists every available model and reports the refresh outcome', async () => {
    const h = create();
    await tick();
    const shown = h.shown();
    expect(shown).toContain('alpha');
    expect(shown).toContain('beta');
    expect(shown).toContain('Model catalogs refreshed.');
    expect(h.tui.requestRender).toHaveBeenCalled();
  });

  it('shows the provider hint when there are no scoped models', () => {
    const h = create();
    expect(h.shown()).toContain('Only showing models from configured providers');
  });

  it('starts in the scoped view when scoped models exist and shows the scope header', () => {
    const alpha = model('alpha');
    const h = create({ scopedModels: [{ model: alpha }] });
    const shown = h.shown();
    expect(shown).toContain('Scope:');
    expect(shown).toContain('alpha');
    expect(shown).not.toContain('beta');
  });

  it('shows the save / test-connection hints only when the callbacks exist', () => {
    const withCallbacks = create();
    expect(withCallbacks.shown()).toContain('set as default');
    expect(withCallbacks.shown()).toContain('test connection');
    const without = create({ withCallbacks: false });
    expect(without.shown()).not.toContain('set as default');
    expect(without.shown()).not.toContain('test connection');
  });

  it('marks the current model and badges the default', () => {
    const alpha = model('alpha');
    const h = create({ currentModel: alpha, defaultModel: alpha });
    const shown = h.shown();
    expect(shown).toContain('→');
    expect(shown).toContain('✓');
    expect(shown).toContain('default');
  });

  it('applies an initial search input before the first render', () => {
    const h = create({ initialSearchInput: 'beta' });
    const shown = h.shown();
    expect(shown).toContain('beta');
    expect(shown).not.toContain('alpha');
    expect(h.component.getSearchInput().getValue()).toBe('beta');
  });

  it('tracks focused state onto the search input', () => {
    const h = create();
    expect(h.component.focused).toBe(false);
    h.component.focused = true;
    expect(h.component.focused).toBe(true);
    expect(h.component.getSearchInput().focused).toBe(true);
  });
});

describe('ModelSelectorComponent navigation', () => {
  it('confirms the highlighted model with Enter', () => {
    const h = create({ currentModel: model('alpha') });
    h.component.handleInput(DOWN);
    h.component.handleInput(ENTER);
    expect(h.onSelect).toHaveBeenCalledTimes(1);
    expect((h.onSelect.mock.calls[0]?.[0] as CatalogModel).id).toBe('beta');
  });

  it('wraps down from the last model to the first and up from the first to the last', () => {
    const up = create({ currentModel: model('alpha') });
    up.component.handleInput(UP);
    up.component.handleInput(ENTER);
    expect((up.onSelect.mock.calls[0]?.[0] as CatalogModel).id).toBe('gamma');

    const down = create({ currentModel: model('gamma') });
    down.component.handleInput(DOWN);
    down.component.handleInput(ENTER);
    expect((down.onSelect.mock.calls[0]?.[0] as CatalogModel).id).toBe('alpha');
  });

  it('pages through the list with page keys', () => {
    const many = Array.from({ length: 25 }, (_v, i) => model(`m${String(i).padStart(2, '0')}`));
    const h = create({
      snapshot: many,
      currentModel: many[0],
      scopedModels: [{ model: many[0] }],
    });
    h.component.setScope('all');
    h.component.handleInput(PAGE_DOWN);
    h.component.handleInput(ENTER);
    expect((h.onSelect.mock.calls[0]?.[0] as CatalogModel).id).toBe('m10');
  });

  it('does nothing on navigation keys when there are no matches', () => {
    const h = create({ initialSearchInput: 'zzz-no-match' });
    h.component.handleInput(DOWN);
    h.component.handleInput(UP);
    h.component.handleInput(PAGE_DOWN);
    expect(h.onSelect).not.toHaveBeenCalled();
  });

  it('Enter on an empty list calls nothing', () => {
    const h = create({ initialSearchInput: 'zzz-no-match' });
    h.component.handleInput(ENTER);
    expect(h.onSelect).not.toHaveBeenCalled();
  });

  it('cancels on Escape and disposes', () => {
    const h = create();
    h.component.handleInput(ESC);
    expect(h.onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('ModelSelectorComponent action keys', () => {
  it('saves the highlighted model as default with Ctrl+S', () => {
    const h = create({ currentModel: model('beta') });
    h.component.handleInput(CTRL_S);
    expect(h.onSelectAsDefault).toHaveBeenCalledTimes(1);
    expect((h.onSelectAsDefault.mock.calls[0]?.[0] as CatalogModel).id).toBe('beta');
    expect(h.onSelect).not.toHaveBeenCalled();
  });

  it('does not save when no save callback was provided', () => {
    const h = create({ withCallbacks: false, currentModel: model('alpha') });
    h.component.handleInput(CTRL_S);
    expect(h.onSelectAsDefault).not.toHaveBeenCalled();
  });

  it('tests the highlighted model connection with Ctrl+T', () => {
    const h = create({ currentModel: model('gamma') });
    h.component.handleInput(CTRL_T);
    expect(h.onTestConnection).toHaveBeenCalledTimes(1);
    expect((h.onTestConnection.mock.calls[0]?.[0] as CatalogModel).id).toBe('gamma');
  });

  it('surfaces a rejected connection test as an error row', async () => {
    const h = create({ currentModel: model('alpha') });
    await tick();
    h.onTestConnection.mockRejectedValue(new Error('connection refused'));
    h.component.handleInput(CTRL_T);
    await tick();
    expect(h.shown()).toContain('connection refused');
  });

  it('surfaces a non-Error connection test rejection', async () => {
    const h = create({ currentModel: model('alpha') });
    await tick();
    h.onTestConnection.mockRejectedValue('plain failure');
    h.component.handleInput(CTRL_T);
    await tick();
    expect(h.shown()).toContain('plain failure');
  });

  it('skips the connection test when there is no selected model', () => {
    const h = create({ initialSearchInput: 'zzz-no-match' });
    h.component.handleInput(CTRL_T);
    expect(h.onTestConnection).not.toHaveBeenCalled();
  });
});

describe('ModelSelectorComponent search', () => {
  it('filters after the debounce window', () => {
    vi.useFakeTimers();
    const h = create();
    h.component.handleInput('b');
    h.component.handleInput('e');
    h.component.handleInput('t');
    vi.advanceTimersByTime(FILTER_DEBOUNCE_MS);
    const shown = h.shown();
    expect(shown).toContain('beta');
    expect(shown).not.toContain('alpha');
  });

  it('selects the highlighted model on search submit', () => {
    const h = create({ initialSearchInput: 'gamma' });
    h.component.getSearchInput().onSubmit?.();
    expect(h.onSelect).toHaveBeenCalledTimes(1);
    expect((h.onSelect.mock.calls[0]?.[0] as CatalogModel).id).toBe('gamma');
  });

  it('selects through handleSelect and notifies the caller', () => {
    const h = create();
    h.component.handleSelect(model('beta'));
    expect((h.onSelect.mock.calls[0]?.[0] as CatalogModel).id).toBe('beta');
  });
});

describe('ModelSelectorComponent scope toggling', () => {
  it('toggles between scoped and all with Tab when scoped models exist', () => {
    const alpha = model('alpha');
    const h = create({ scopedModels: [{ model: alpha }] });
    expect(h.shown()).not.toContain('beta');
    h.component.handleInput(TAB);
    expect(h.shown()).toContain('beta');
    h.component.handleInput(TAB);
    expect(h.shown()).not.toContain('beta');
  });

  it('ignores Tab when there are no scoped models', () => {
    const h = create();
    const before = h.shown();
    h.component.handleInput(TAB);
    expect(h.shown()).toBe(before);
  });

  it('setScope ignores a repeat and resets the selection to the current model', () => {
    const alpha = model('alpha');
    const h = create({
      scopedModels: [{ model: alpha }],
      currentModel: model('beta'),
    });
    h.component.setScope('scoped');
    h.component.setScope('all');
    h.component.handleInput(ENTER);
    expect((h.onSelect.mock.calls[0]?.[0] as CatalogModel).id).toBe('beta');
  });
});

describe('ModelSelectorComponent catalog refresh', () => {
  it('reloads scoped models from the runtime snapshot', () => {
    const alpha = model('alpha');
    const snapshot = [alpha];
    const runtimeGetModel = vi
      .fn()
      .mockReturnValueOnce({ provider: 'prov', id: 'alpha', name: 'Refreshed Alpha' });
    const h = create({ snapshot, scopedModels: [{ model: alpha }] });
    h.runtime.getModel.mockImplementation(runtimeGetModel);
    h.component.loadModelsFromSnapshot();
    h.component.updateList();
    expect(h.shown()).toContain('Refreshed Alpha');
  });

  it('reports one failed catalog by name', async () => {
    const h = create({
      refresh: async () => ({
        aborted: false,
        errors: new Map<string, Error>([['kilo', new Error('down')]]),
      }),
    });
    await tick();
    expect(h.shown()).toContain('Could not refresh kilo; showing cached models.');
  });

  it('reports multiple failed catalogs with their names', async () => {
    const h = create({
      refresh: async () => ({
        aborted: false,
        errors: new Map<string, Error>([
          ['kilo', new Error('down')],
          ['other', new Error('down')],
        ]),
      }),
    });
    await tick();
    expect(h.shown()).toContain('Could not refresh 2 model catalogs (kilo, other)');
  });

  it('surfaces the runtime catalog error when no per-catalog error exists', async () => {
    const h = create({ getError: () => 'catalog broke' });
    await tick();
    expect(h.shown()).toContain('catalog broke');
  });

  it('reports a failed refresh as a catalog error message', async () => {
    const h = create({
      refresh: async () => {
        throw new Error('boom');
      },
    });
    await tick();
    expect(h.shown()).toContain('Could not refresh model catalogs: boom');
  });

  it('reports a non-Error refresh rejection', async () => {
    const h = create({
      refresh: async () => {
        throw 'oops';
      },
    });
    await tick();
    expect(h.shown()).toContain('Could not refresh model catalogs: oops');
  });

  it('reports a timeout when the refresh never settles', async () => {
    vi.useFakeTimers();
    const h = create({ refresh: () => new Promise<never>(() => {}) });
    await vi.advanceTimersByTimeAsync(15_000);
    expect(h.shown()).toContain('Model refresh timed out; showing cached models.');
  });

  it('ignores a refresh that completes after dispose', async () => {
    const h = create();
    h.component.dispose();
    await tick();
    expect(h.shown()).not.toContain('Model catalogs refreshed.');
  });

  it('dispose is idempotent and aborts a pending refresh', () => {
    const h = create({ refresh: () => new Promise<never>(() => {}) });
    h.component.dispose();
    expect(() => h.component.dispose()).not.toThrow();
  });
});
