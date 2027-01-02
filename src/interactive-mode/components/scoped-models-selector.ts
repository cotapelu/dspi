/**
 * Scoped Models Selector Component
 *
 * Component for enabling/disabling models for Ctrl+P cycling.
 * Changes are session-only until explicitly persisted with Ctrl+S.
 * Ported from pi-coding-agent's ScopedModelsSelectorComponent.
 */

import {
  Container,
  fuzzyFilter,
  getSelectPageIndex,
  Input,
  Spacer,
  Text,
} from '@earendil-works/pi-tui';
import { getAppKeybindings } from '../keybindings.ts';
import { theme } from '../theme/theme.ts';
import { DynamicBorder } from './dynamic-border.ts';
import { keyDisplayText } from '../keybinding-hints.ts';
import { getDistinctModelName, getModelSelectorSearchText } from '../model-search.ts';

const MAX_VISIBLE = 12;

interface ScopedModelsSelectorConfig {
  allModels: CatalogModel[];
  enabledModelIds: string[] | null;
  refreshStatus?: string;
}

interface CatalogModel {
  provider: string;
  id: string;
  name?: string;
}

interface ScopedModelsSelectorCallbacks {
  onChange: (enabledModelIds: string[] | null) => void;
  onPersist: (enabledModelIds: string[] | null) => void;
  onCancel: () => void;
}

function isEnabled(enabledIds: string[] | null, id: string): boolean {
  return enabledIds === null || enabledIds.includes(id);
}

/** Collapse an explicit list back to null (= all enabled) when it covers every available model. */
function normalizeEnabled(result: string[], allIds: string[]): string[] | null {
  return result.length === allIds.length && result.every((id) => allIds.includes(id))
    ? null
    : result;
}

function toggle(enabledIds: string[] | null, allIds: string[], id: string): string[] | null {
  if (enabledIds === null) return allIds.filter((modelId) => modelId !== id);
  const index = enabledIds.indexOf(id);
  if (index >= 0) return [...enabledIds.slice(0, index), ...enabledIds.slice(index + 1)];
  return normalizeEnabled([...enabledIds, id], allIds);
}

function enableAll(
  enabledIds: string[] | null,
  allIds: string[],
  targetIds?: string[]
): string[] | null {
  if (enabledIds === null) return null; // Already all enabled
  const targets = targetIds ?? allIds;
  const result = [...enabledIds];
  for (const id of targets) {
    if (!result.includes(id)) result.push(id);
  }
  return normalizeEnabled(result, allIds);
}

function clearAll(
  enabledIds: string[] | null,
  allIds: string[],
  targetIds?: string[]
): string[] | null {
  if (enabledIds === null) {
    return targetIds ? allIds.filter((id) => !targetIds.includes(id)) : [];
  }
  const targets = new Set(targetIds ?? enabledIds);
  return enabledIds.filter((id) => !targets.has(id));
}

function move(enabledIds: string[] | null, id: string, delta: number): string[] | null {
  if (enabledIds === null) return null;
  const list = [...enabledIds];
  const index = list.indexOf(id);
  if (index < 0) return list;
  const newIndex = index + delta;
  if (newIndex < 0 || newIndex >= list.length) return list;
  const result = [...list];
  const a = result[index];
  const b = result[newIndex];
  if (a === undefined || b === undefined) return list;
  result[index] = b;
  result[newIndex] = a;
  return result;
}

function getSortedIds(enabledIds: string[] | null, allIds: string[]): string[] {
  if (enabledIds === null) return allIds;
  const enabledSet = new Set(enabledIds);
  return [...enabledIds, ...allIds.filter((id) => !enabledSet.has(id))];
}

/**
 * Component for enabling/disabling models for Ctrl+P cycling.
 * Changes are session-only until explicitly persisted with Ctrl+S.
 */
export class ScopedModelsSelectorComponent extends Container {
  capturesViewportInput = true;
  modelsById = new Map<string, CatalogModel>();
  allIds: string[] = [];
  enabledIds: string[] | null = null;
  filteredItems: { fullId: string; model: CatalogModel | undefined; enabled: boolean }[] = [];
  selectedIndex = 0;
  searchInput: Input;
  _focused = false;
  listContainer: Container;
  footerText: Text;
  callbacks: ScopedModelsSelectorCallbacks;
  maxVisible = MAX_VISIBLE;
  isDirty = false;
  refreshStatusText: Text | undefined;

  constructor(config: ScopedModelsSelectorConfig, callbacks: ScopedModelsSelectorCallbacks) {
    super();
    this.callbacks = callbacks;
    for (const model of config.allModels) {
      const fullId = `${model.provider}/${model.id}`;
      this.modelsById.set(fullId, model);
      this.allIds.push(fullId);
    }
    this.enabledIds = config.enabledModelIds === null ? null : [...config.enabledModelIds];
    this.filteredItems = this.buildItems();
    // Header
    this.addChild(new DynamicBorder());
    this.addChild(new Spacer(1));
    this.addChild(new Text(theme.fg('accent', theme.bold('Model Configuration')), 0, 0));
    this.addChild(
      new Text(
        theme.fg(
          'muted',
          `Session-only. ${keyDisplayText('app.models.save')} to save to settings.`
        ),
        0,
        0
      )
    );
    this.addChild(new Spacer(1));
    // Search input
    this.searchInput = new Input();
    this.addChild(this.searchInput);
    this.addChild(new Spacer(1));
    // List container
    this.listContainer = new Container();
    this.addChild(this.listContainer);
    // Footer hint
    this.addChild(new Spacer(1));
    if (config.refreshStatus) {
      this.refreshStatusText = new Text(theme.fg('muted', `  ${config.refreshStatus}`), 0, 0);
      this.addChild(this.refreshStatusText);
    }
    this.footerText = new Text(this.getFooterText(), 0, 0);
    this.addChild(this.footerText);
    this.addChild(new DynamicBorder());
    this.updateList();
  }

  updateModels(models: CatalogModel[], enabledModelIds: string[] | null | undefined): void {
    const selectedId = this.filteredItems[this.selectedIndex]?.fullId;
    if (enabledModelIds !== undefined)
      this.enabledIds = enabledModelIds === null ? null : [...enabledModelIds];
    this.modelsById.clear();
    this.allIds = [];
    for (const model of models) {
      const fullId = `${model.provider}/${model.id}`;
      this.modelsById.set(fullId, model);
      this.allIds.push(fullId);
    }
    this.refresh();
    const refreshedIndex = selectedId
      ? this.filteredItems.findIndex((item) => item.fullId === selectedId)
      : -1;
    if (refreshedIndex >= 0) {
      this.selectedIndex = refreshedIndex;
      this.updateList();
    }
  }

  setRefreshStatus(
    message: string,
    kind: 'success' | 'warning' | 'error' | 'muted' = 'muted'
  ): void {
    this.refreshStatusText?.setText(theme.fg(kind, `  ${message}`));
  }

  buildItems(): { fullId: string; model: CatalogModel | undefined; enabled: boolean }[] {
    return getSortedIds(this.enabledIds, this.allIds).map((id) => ({
      fullId: id,
      model: this.modelsById.get(id),
      enabled: isEnabled(this.enabledIds, id),
    }));
  }

  getFooterText(): string {
    const enabledCount =
      this.enabledIds?.filter((id) => this.modelsById.has(id)).length ?? this.allIds.length;
    const unavailableCount = this.enabledIds?.filter((id) => !this.modelsById.has(id)).length ?? 0;
    const allEnabled = this.enabledIds === null;
    const countText = allEnabled
      ? 'all enabled'
      : `${enabledCount}/${this.allIds.length} enabled${unavailableCount ? ` · ${unavailableCount} unavailable` : ''}`;
    const parts = [
      `${keyDisplayText('tui.select.confirm')} toggle`,
      `${keyDisplayText('app.models.enableAll')} all`,
      `${keyDisplayText('app.models.clearAll')} clear`,
      `${keyDisplayText('app.models.toggleProvider')} provider`,
      `${keyDisplayText('app.models.reorderUp')}/${keyDisplayText('app.models.reorderDown')} reorder`,
      `${keyDisplayText('app.models.save')} save`,
      countText,
    ];
    return this.isDirty
      ? theme.fg('dim', `  ${parts.join(' · ')} `) + theme.fg('warning', '(unsaved)')
      : theme.fg('dim', `  ${parts.join(' · ')}`);
  }

  refresh(): void {
    const query = this.searchInput.getValue();
    const items = this.buildItems();
    this.filteredItems = query
      ? fuzzyFilter(items, query, (item) =>
          item.model
            ? getModelSelectorSearchText({
                id: item.model.id,
                provider: item.model.provider,
                name: item.model.name,
              })
            : item.fullId
        )
      : items;
    this.selectedIndex = Math.min(this.selectedIndex, Math.max(0, this.filteredItems.length - 1));
    this.updateList();
    this.footerText.setText(this.getFooterText());
  }

  notifyChange(): void {
    this.callbacks.onChange(this.enabledIds === null ? null : [...this.enabledIds]);
  }

  updateList(): void {
    this.listContainer.clear();
    if (this.filteredItems.length === 0) {
      this.listContainer.addChild(new Text(theme.fg('muted', '  No matching models'), 0, 0));
      return;
    }
    const startIndex = Math.max(
      0,
      Math.min(
        this.selectedIndex - Math.floor(this.maxVisible / 2),
        this.filteredItems.length - this.maxVisible
      )
    );
    const endIndex = Math.min(startIndex + this.maxVisible, this.filteredItems.length);
    for (let i = startIndex; i < endIndex; i++) {
      const item = this.filteredItems[i]!;
      this.listContainer.addChild(renderModelItem(item, i, this.selectedIndex));
    }
    // Add scroll indicator if needed
    if (startIndex > 0 || endIndex < this.filteredItems.length) {
      this.listContainer.addChild(
        new Text(
          theme.fg('muted', `  (${this.selectedIndex + 1}/${this.filteredItems.length})`),
          0,
          0
        )
      );
    }
    if (this.filteredItems.length > 0) {
      const selected = this.filteredItems[this.selectedIndex]!;
      this.listContainer.addChild(new Spacer(1));
      this.listContainer.addChild(
        new Text(
          theme.fg(
            'muted',
            `  ${selected.model ? `Model Name: ${selected.model.name}` : 'Model unavailable'}`
          ),
          0,
          0
        )
      );
    }
  }

  handleInput(data: string): void {
    // app.models.* actions resolve through the app keybindings manager;
    // pi-tui's TUI-only manager never matched them, so reorder / enable-all /
    // clear-all / toggle-provider were dead keys.
    const kb = getAppKeybindings();
    if (this.handleNavigation(data, kb)) return;
    if (this.handleModelAction(data, kb)) return;
    // Ctrl+C - clear search or cancel if empty
    if (kb.matches(data, 'app.interrupt')) {
      if (this.searchInput.getValue()) {
        this.searchInput.setValue('');
        this.refresh();
      } else {
        this.callbacks.onCancel();
      }
      return;
    }
    // Escape - cancel
    if (kb.matches(data, 'tui.select.cancel')) {
      this.callbacks.onCancel();
      return;
    }
    // Pass everything else to search input
    this.searchInput.handleInput(data);
    this.refresh();
  }

  private handleNavigation(data: string, kb: ReturnType<typeof getAppKeybindings>): boolean {
    if (kb.matches(data, 'tui.select.up') || kb.matches(data, 'tui.select.down')) {
      if (this.filteredItems.length === 0) return true;
      const last = this.filteredItems.length - 1;
      if (kb.matches(data, 'tui.select.up'))
        this.selectedIndex = this.selectedIndex === 0 ? last : this.selectedIndex - 1;
      else this.selectedIndex = this.selectedIndex === last ? 0 : this.selectedIndex + 1;
      this.updateList();
      return true;
    }
    const pageIndex = getSelectPageIndex(
      kb,
      data,
      this.selectedIndex,
      this.filteredItems.length,
      this.maxVisible
    );
    if (pageIndex !== undefined) {
      if (this.filteredItems.length === 0) return true;
      this.selectedIndex = pageIndex;
      this.updateList();
      return true;
    }
    return false;
  }

  /** Model mutations (reorder/toggle/enable-all/clear-all/toggleProvider/save); true when consumed. */
  private handleModelAction(data: string, kb: ReturnType<typeof getAppKeybindings>): boolean {
    const reorderUp = kb.matches(data, 'app.models.reorderUp');
    const reorderDown = kb.matches(data, 'app.models.reorderDown');
    if (reorderUp || reorderDown) {
      this.reorderSelected(reorderUp ? -1 : 1);
      return true;
    }
    if (kb.matches(data, 'tui.select.confirm')) {
      const item = this.filteredItems[this.selectedIndex];
      if (item) this.commitEnabled(toggle(this.enabledIds, this.allIds, item.fullId));
      return true;
    }
    if (kb.matches(data, 'app.models.enableAll') || kb.matches(data, 'app.models.clearAll')) {
      const enable = kb.matches(data, 'app.models.enableAll');
      const targetIds = this.searchInput.getValue()
        ? this.filteredItems.map((i) => i.fullId)
        : undefined;
      this.commitEnabled(
        enable
          ? enableAll(this.enabledIds, this.allIds, targetIds)
          : clearAll(this.enabledIds, this.allIds, targetIds)
      );
      return true;
    }
    if (kb.matches(data, 'app.models.toggleProvider')) {
      this.toggleCurrentProvider();
      return true;
    }
    if (kb.matches(data, 'app.models.save')) {
      this.callbacks.onPersist(this.enabledIds === null ? null : [...this.enabledIds]);
      this.isDirty = false;
      this.footerText.setText(this.getFooterText());
      return true;
    }
    return false;
  }

  private commitEnabled(next: string[] | null): void {
    this.enabledIds = next;
    this.isDirty = true;
    this.refresh();
    this.notifyChange();
  }

  private reorderSelected(delta: number): void {
    if (this.enabledIds === null) return;
    const item = this.filteredItems[this.selectedIndex];
    if (!item || !isEnabled(this.enabledIds, item.fullId)) return;
    const newIndex = this.enabledIds.indexOf(item.fullId) + delta;
    // Only move if within bounds
    if (newIndex < 0 || newIndex >= this.enabledIds.length) return;
    this.enabledIds = move(this.enabledIds, item.fullId, delta);
    this.isDirty = true;
    this.selectedIndex += delta;
    this.refresh();
    this.notifyChange();
  }

  private toggleCurrentProvider(): void {
    const item = this.filteredItems[this.selectedIndex];
    if (!item?.model) return;
    const provider = item.model.provider;
    const providerIds = this.allIds.filter((id) => this.modelsById.get(id)?.provider === provider);
    const allEnabled = providerIds.every((id) => isEnabled(this.enabledIds, id));
    this.commitEnabled(
      allEnabled
        ? clearAll(this.enabledIds, this.allIds, providerIds)
        : enableAll(this.enabledIds, this.allIds, providerIds)
    );
  }

  getSearchInput(): Input {
    return this.searchInput;
  }

  get focused(): boolean {
    return this._focused;
  }

  set focused(value: boolean) {
    this._focused = value;
    this.searchInput.focused = value;
  }
}

function renderModelItem(
  item: { fullId: string; model: CatalogModel | undefined; enabled: boolean },
  index: number,
  selectedIndex: number
): Text {
  const isSelected = index === selectedIndex;
  const prefix = isSelected ? theme.fg('accent', '→ ') : '  ';
  const id = item.model?.id ?? item.fullId;
  const styledId = item.model ? id : theme.strikethrough(id);
  const modelText = isSelected ? theme.fg('accent', styledId) : styledId;
  const name = item.model ? getDistinctModelName(item.model) : undefined;
  const nameText = name ? theme.fg('muted', ` (${name})`) : '';
  const providerBadge = theme.fg(
    'muted',
    item.model ? ` [${item.model.provider}]` : ' [unavailable]'
  );
  const status = item.model && item.enabled ? theme.fg('accent', '✓ ') : '  ';
  return new Text(`${prefix}${status}${modelText}${nameText}${providerBadge}`, 0, 0);
}
