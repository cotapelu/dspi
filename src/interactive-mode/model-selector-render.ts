/**
 * Rendering and model-list helpers for ModelSelectorComponent.
 */

import {
  fuzzyFilter,
  Spacer,
  Text,
} from '@earendil-works/pi-tui';
import type { CatalogModel } from '../runtime/contract.ts';
import { theme } from './theme.ts';
import { getDistinctModelName, getModelSelectorSearchText } from './model-search.ts';
import { modelsAreEqual } from './utils/models-are-equal.ts';

const MAX_VISIBLE = 10;

export interface ScopedModel {
  model: CatalogModel;
  thinkingLevel?: string;
}

export function sortModels(
  models: Array<{ provider: string; id: string; model: CatalogModel }>,
  currentModel: CatalogModel | undefined,
  defaultModel: CatalogModel | undefined
): CatalogModel[] {
  const sorted = [...models];
  sorted.sort((a, b) => {
    const aIsCurrent = modelsAreEqual(currentModel, a.model);
    const bIsCurrent = modelsAreEqual(currentModel, b.model);
    if (aIsCurrent && !bIsCurrent) return -1;
    if (!aIsCurrent && bIsCurrent) return 1;
    const aIsDefault = isDefaultModel(defaultModel, a.model);
    const bIsDefault = isDefaultModel(defaultModel, b.model);
    if (aIsDefault && !bIsDefault) return -1;
    if (!aIsDefault && bIsDefault) return 1;
    return a.provider.localeCompare(b.provider);
  });
  return sorted.map(({ provider, id, model }) => ({
    provider,
    id,
    name: model.name ?? id,
  }));
}

export function isDefaultModel(defaultModel: CatalogModel | undefined, model: CatalogModel): boolean {
  return defaultModel?.provider === model.provider && defaultModel.id === model.id;
}

export function isDefaultSearch(query: string): boolean {
  const normalized = query.trim().toLowerCase();
  return normalized.length > 0 && 'default'.startsWith(normalized);
}

export function getScopeText(scope: string): string {
  const allText = scope === 'all' ? theme.fg('accent', 'all') : theme.fg('muted', 'all');
  const scopedText =
    scope === 'scoped' ? theme.fg('accent', 'scoped') : theme.fg('muted', 'scoped');
  return `${theme.fg('muted', 'Scope: ')}${allText}${theme.fg('muted', ' | ')}${scopedText}`;
}

export function getScopeHintText(): string {
  return `tui.input.tab scope (all/scoped)`;
}

export function filterModels(
  query: string,
  activeModels: CatalogModel[],
  currentModel: CatalogModel | undefined,
  defaultModel: CatalogModel | undefined,
  preferredModel: CatalogModel | undefined,
  selectedIndex: number
): { filteredModels: CatalogModel[]; selectedIndex: number } {
  let filteredModels: CatalogModel[];
  if (query) {
    const filtered = fuzzyFilter(activeModels, query, (item) => {
      const defaultText = isDefaultModel(defaultModel, item) ? ' default' : '';
      return `${getModelSelectorSearchText({ id: item.id, provider: item.provider, name: item.name })}${defaultText}`;
    });
    if (isDefaultSearch(query)) {
      const defaultItems = activeModels.filter((item) => isDefaultModel(defaultModel, item));
      const defaultKeys = new Set(defaultItems.map((item) => `${item.provider}\0${item.id}`));
      filteredModels = [
        ...defaultItems,
        ...filtered.filter((item) => !defaultKeys.has(`${item.provider}\0${item.id}`)),
      ];
    } else {
      filteredModels = filtered;
    }
  } else {
    filteredModels = activeModels;
  }

  let nextSelectedIndex = selectedIndex;
  const preferredIndex = preferredModel
    ? filteredModels.findIndex((item) => modelsAreEqual(preferredModel, item))
    : -1;
  if (preferredIndex >= 0) {
    nextSelectedIndex = preferredIndex;
  } else {
    nextSelectedIndex = query
      ? 0
      : Math.min(selectedIndex, Math.max(0, filteredModels.length - 1));
  }

  return { filteredModels, selectedIndex: nextSelectedIndex };
}

export function updateList(
  listContainer: { clear(): void; addChild(child: unknown): void },
  filteredModels: CatalogModel[],
  selectedIndex: number,
  currentModel: CatalogModel | undefined,
  defaultModel: CatalogModel | undefined,
  errorMessage: string | undefined,
  refreshStatusMessage: string,
  refreshStatusSuccess: boolean
): void {
  listContainer.clear();
  const startIndex = Math.max(
    0,
    Math.min(
      selectedIndex - Math.floor(MAX_VISIBLE / 2),
      filteredModels.length - MAX_VISIBLE
    )
  );
  const endIndex = Math.min(startIndex + MAX_VISIBLE, filteredModels.length);
  for (let i = startIndex; i < endIndex; i++) {
    const item = filteredModels[i];
    if (!item) continue;
    listContainer.addChild(
      renderModelRow(item, i, selectedIndex, currentModel, defaultModel)
    );
  }
  if (startIndex > 0 || endIndex < filteredModels.length) {
    const scrollInfo = theme.fg(
      'muted',
      `  (${selectedIndex + 1}/${filteredModels.length})`
    );
    listContainer.addChild(new Text(scrollInfo, 0, 0));
  }
  if (errorMessage) {
    const errorLines = errorMessage.split('\n');
    for (const line of errorLines) {
      listContainer.addChild(new Text(theme.fg('error', line), 0, 0));
    }
  } else if (filteredModels.length === 0) {
    listContainer.addChild(new Text(theme.fg('muted', '  No matching models'), 0, 0));
  } else {
    const selected = filteredModels[selectedIndex];
    listContainer.addChild(new Spacer(1));
    listContainer.addChild(
      new Text(theme.fg('muted', `  Model Name: ${selected.name}`), 0, 0)
    );
  }
  if (refreshStatusMessage) {
    listContainer.addChild(new Spacer(1));
    listContainer.addChild(
      new Text(
        theme.fg(
          refreshStatusSuccess ? 'success' : 'muted',
          `  ${refreshStatusMessage}`
        ),
        0,
        0
      )
    );
  }
}

function renderModelRow(
  item: CatalogModel,
  index: number,
  selectedIndex: number,
  currentModel: CatalogModel | undefined,
  defaultModel: CatalogModel | undefined
): Text {
  const isSelected = index === selectedIndex;
  const isCurrent = modelsAreEqual(currentModel, item);
  const isDefault = isDefaultModel(defaultModel, item);
  const defaultBadge = isDefault ? theme.fg('muted', ' · default') : '';
  const cursor = isSelected ? theme.fg('accent', '→ ') : '  ';
  const currentMarker = isCurrent ? theme.fg('accent', '✓ ') : '  ';
  const modelText = isSelected ? theme.fg('accent', item.id) : item.id;
  const name = getDistinctModelName({ id: item.id, provider: item.provider, name: item.name });
  const nameText = name ? theme.fg('muted', ` (${name})`) : '';
  const providerBadge = theme.fg('muted', `[${item.provider}]`);
  return new Text(`${cursor}${currentMarker}${modelText}${nameText} ${providerBadge}${defaultBadge}`, 0, 0);
}
