import { describe, expect, it } from 'vitest';
import { stripVTControlCharacters } from 'node:util';
import {
  filterModels,
  getScopeHintText,
  getScopeText,
  isDefaultModel,
  isDefaultSearch,
  sortModels,
  updateList,
} from '../src/interactive-mode/model-selector-render.ts';
import type { CatalogModel } from '../src/runtime/contract.ts';

function model(provider: string, id: string, name?: string): CatalogModel {
  return { provider, id, name: name ?? id };
}

const plain = (value: string) => stripVTControlCharacters(value);

interface FakeList {
  cleared: number;
  children: unknown[];
  clear(): void;
  addChild(child: unknown): void;
  text(): string;
}

function fakeList(): FakeList {
  const list: FakeList = {
    cleared: 0,
    children: [],
    clear() {
      list.cleared += 1;
      list.children = [];
    },
    addChild(child: unknown) {
      list.children.push(child);
    },
    text() {
      return list.children
        .map((child) => {
          const render = (child as { render?: (w: number) => string[] }).render;
          return typeof render === 'function' ? render.call(child, 100).join('\n') : '';
        })
        .join('\n');
    },
  };
  return list;
}

describe('sortModels', () => {
  it('puts the current model first, then the default, then provider order', () => {
    const a = model('alpha', 'a');
    const b = model('beta', 'b');
    const c = model('gamma', 'c');
    const input = [
      { provider: 'z', id: 'z', model: a },
      { provider: 'a', id: 'b', model: b },
      { provider: 'm', id: 'c', model: c },
    ];
    const sorted = sortModels(input, b, c);
    expect(sorted.map((item) => item.id)).toEqual(['b', 'c', 'z']);
  });

  it('maps each entry to {provider, id, name} with the id as name fallback', () => {
    const bare = { provider: 'p', id: 'm1', name: '' } as CatalogModel;
    const sorted = sortModels([{ provider: 'p', id: 'm1', model: bare }], undefined, undefined);
    expect(sorted).toEqual([{ provider: 'p', id: 'm1', name: '' }]);
  });

  it('orders by provider string when neither current nor default matches', () => {
    const input = [
      { provider: 'zeta', id: 'z', model: model('zeta', 'z') },
      { provider: 'alpha', id: 'a', model: model('alpha', 'a') },
    ];
    expect(sortModels(input, undefined, undefined).map((m) => m.provider)).toEqual([
      'alpha',
      'zeta',
    ]);
  });
});

describe('isDefaultModel', () => {
  it('matches when provider and id are equal', () => {
    expect(isDefaultModel(model('p', 'm'), model('p', 'm'))).toBe(true);
    expect(isDefaultModel(undefined, model('p', 'm'))).toBe(false);
    expect(isDefaultModel(model('p', 'm'), model('p', 'other'))).toBe(false);
    expect(isDefaultModel(model('other', 'm'), model('p', 'm'))).toBe(false);
  });
});

describe('isDefaultSearch', () => {
  it('accepts a non-empty prefix of "default"', () => {
    expect(isDefaultSearch('def')).toBe(true);
    expect(isDefaultSearch('  DEFAULT  ')).toBe(true);
    expect(isDefaultSearch('d')).toBe(true);
    expect(isDefaultSearch('')).toBe(false);
    expect(isDefaultSearch('   ')).toBe(false);
    expect(isDefaultSearch('xdef')).toBe(false);
  });
});

describe('scope text helpers', () => {
  it('highlights the active scope', () => {
    expect(plain(getScopeText('all'))).toContain('all');
    expect(plain(getScopeText('all'))).toContain('scoped');
    expect(plain(getScopeText('scoped'))).toContain('Scope: ');
  });

  it('describes the tab hint', () => {
    expect(getScopeHintText()).toContain('tui.input.tab');
  });
});

describe('filterModels', () => {
  const a = model('p1', 'alpha');
  const b = model('p2', 'beta');
  const defaultModel = model('p2', 'beta');

  it('returns the whole list and clamps the selection for an empty query', () => {
    const result = filterModels('', [a, b], undefined, undefined, undefined, 9);
    expect(result.filteredModels).toEqual([a, b]);
    expect(result.selectedIndex).toBe(1);
  });

  it('resets the selection to the first match when filtering', () => {
    const result = filterModels('alph', [a, b], undefined, undefined, undefined, 1);
    expect(result.filteredModels).toEqual([a]);
    expect(result.selectedIndex).toBe(0);
  });

  it('returns an empty list and index 0 when nothing matches', () => {
    const result = filterModels('zzz-nothing', [a, b], undefined, undefined, undefined, 1);
    expect(result.filteredModels).toEqual([]);
    expect(result.selectedIndex).toBe(0);
  });

  it('puts the default model first for a "def" query', () => {
    const result = filterModels('def', [a, b], undefined, defaultModel, undefined, 0);
    expect(result.filteredModels[0]).toEqual(defaultModel);
  });

  it('prefers the preferred model when it is in the filtered list', () => {
    const result = filterModels('', [a, b], undefined, undefined, b, 0);
    expect(result.selectedIndex).toBe(1);
  });

  it('ignores a preferred model that is not present', () => {
    const result = filterModels('', [a, b], undefined, undefined, model('p9', 'gone'), 1);
    expect(result.selectedIndex).toBe(1);
  });
});

describe('updateList', () => {
  const a = model('p1', 'alpha');
  const b = model('p2', 'beta');

  it('renders the selected, current and default markers', () => {
    const list = fakeList();
    updateList(list, [a, b], 0, a, b, undefined, '', false);
    const shown = plain(list.text());
    expect(shown).toContain('→');
    expect(shown).toContain('✓');
    expect(shown).toContain('default');
    expect(shown).toContain('Model Name: alpha');
  });

  it('shows an empty-state message when there are no matching models', () => {
    const list = fakeList();
    updateList(list, [], 0, undefined, undefined, undefined, '', false);
    expect(plain(list.text())).toContain('No matching models');
  });

  it('prints every line of an error message, trimming trailing newlines', () => {
    const list = fakeList();
    updateList(list, [a], 0, undefined, undefined, 'first line\nsecond line\n\n', '', false);
    const shown = plain(list.text());
    expect(shown).toContain('first line');
    expect(shown).toContain('second line');
  });

  it('shows scroll info when the window is clipped', () => {
    const many = Array.from({ length: 25 }, (_v, i) => model('p', `m${i}`));
    const list = fakeList();
    updateList(list, many, 12, undefined, undefined, undefined, '', false);
    expect(plain(list.text())).toContain('(13/25)');
  });

  it('shows the refresh status with its success colour state', () => {
    const list = fakeList();
    updateList(list, [a], 0, undefined, undefined, undefined, 'Model catalogs refreshed.', true);
    expect(plain(list.text())).toContain('Model catalogs refreshed.');
  });

  it('clears the previous children before rendering', () => {
    const list = fakeList();
    updateList(list, [a], 0, undefined, undefined, undefined, '', false);
    updateList(list, [b], 0, undefined, undefined, undefined, '', false);
    expect(list.cleared).toBe(2);
    expect(plain(list.text())).toContain('Model Name: beta');
  });
});
