/**
 * Model Selector Component
 *
 * Fuzzy search model picker with scoped/all toggle, current model marker,
 * default model badge, and save-as-default (Ctrl+S).
 * Ported from pi-coding-agent's ModelSelectorComponent.
 */

import {
  Container,
  fuzzyFilter,
  getSelectPageIndex,
  Input,
  Spacer,
  Text,
} from '@earendil-works/pi-tui';
import type { CatalogModel, ModelRuntime, TuiHost } from '../runtime/contract.ts';
import { theme } from './theme.ts';
import { getAppKeybindings } from './keybindings.ts';
import { FILTER_DEBOUNCE_MS } from '../utils/constants.ts';
import { DynamicBorder } from './components/dynamic-border.ts';
import { keyDisplayText, keyHint } from './keybinding-hints.ts';
import { refreshModelCatalogs } from './model-catalog-refresh.ts';
import { getDistinctModelName, getModelSelectorSearchText } from './model-search.ts';
import { modelsAreEqual } from './utils/models-are-equal.ts';

const MAX_VISIBLE = 10;

interface ScopedModel {
  model: CatalogModel;
  thinkingLevel?: string;
}

/**
 * Model Selector Component
 */
export class ModelSelectorComponent extends Container {
  capturesViewportInput = true;

  private searchInput: Input;
  private _focused = false;
  private listContainer: Container;
  private allModels: CatalogModel[] = [];
  private scopedCatalogModels: CatalogModel[] = [];
  private activeModels: CatalogModel[] = [];
  private filteredModels: CatalogModel[] = [];
  private selectedIndex = 0;
  private currentModel: CatalogModel | undefined;
  private modelRuntime: ModelRuntime;
  private onSelectCallback: (model: CatalogModel) => void;
  private onSelectAsDefaultCallback: ((model: CatalogModel) => void) | undefined;
  private onCancelCallback: () => void;
  private onTestConnectionCallback?: (model: CatalogModel) => Promise<void>;
  private errorMessage: string | undefined;
  private refreshStatusMessage = 'Refreshing model catalogs…';
  private refreshStatusSuccess = false;
  private tui: TuiHost;
  private scopedModels: ScopedModel[];
  private defaultModel: CatalogModel | undefined;
  private scope = 'all';
  private scopeText: Text | undefined;
  private scopeHintText: Text | undefined;
  private refreshAbortController = new AbortController();
  private refreshTimeout: ReturnType<typeof setTimeout> | undefined;
  private filterTimer: ReturnType<typeof setTimeout> | undefined;
  private closed = false;

  constructor(
    tui: TuiHost,
    currentModel: CatalogModel | undefined,
    modelRuntime: ModelRuntime,
    scopedModels: ScopedModel[],
    onSelect: (model: CatalogModel) => void,
    onCancel: () => void,
    initialSearchInput = '',
    onSelectAsDefault?: (model: CatalogModel) => void,
    defaultModel?: CatalogModel,
    onTestConnection?: (model: CatalogModel) => Promise<void>,
  ) {
    super();
    this.tui = tui;
    this.currentModel = currentModel;
    this.modelRuntime = modelRuntime;
    this.scopedModels = scopedModels;
    this.defaultModel = defaultModel;
    this.scope = scopedModels.length > 0 ? 'scoped' : 'all';
    this.onSelectCallback = onSelect;
    this.onSelectAsDefaultCallback = onSelectAsDefault;
    this.onCancelCallback = onCancel;
    this.onTestConnectionCallback = onTestConnection;

    // Add top border
    this.addChild(new DynamicBorder());
    this.addChild(new Spacer(1));

    // Add hint about model filtering
    if (scopedModels.length > 0) {
      this.scopeText = new Text(this.getScopeText(), 0, 0);
      this.addChild(this.scopeText);
      this.scopeHintText = new Text(this.getScopeHintText(), 0, 0);
      this.addChild(this.scopeHintText);
    } else {
      const hintText =
        'Only showing models from configured providers. Use /login to add providers.';
      this.addChild(new Text(theme.fg('warning', hintText), 0, 0));
    }

    this.addChild(new Spacer(1));

    // Create search input
    this.searchInput = new Input();
    if (initialSearchInput) {
      this.searchInput.setValue(initialSearchInput);
    }
    this.searchInput.onSubmit = () => {
      // Enter on search input selects the first filtered item
      if (this.filteredModels[this.selectedIndex]) {
        this.handleSelect(this.filteredModels[this.selectedIndex]);
      }
    };
    this.addChild(this.searchInput);
    this.addChild(new Spacer(1));

    // Create list container
    this.listContainer = new Container();
    this.addChild(this.listContainer);
    this.addChild(new Spacer(1));

    // Hint
    const hintParts = [
      `${keyDisplayText('tui.select.confirm')} to select`,
      `${keyDisplayText('tui.select.cancel')} to cancel`,
    ];
    if (this.onSelectAsDefaultCallback) {
      hintParts.push(`${keyDisplayText('app.models.save')} to set as default`);
    }
    if (this.onTestConnectionCallback) {
      hintParts.push(`${keyDisplayText('app.models.testConnection')} to test connection`);
    }
    this.addChild(new Text(theme.fg('dim', `  ${hintParts.join(' · ')}`), 0, 0));

    // Add bottom border
    this.addChild(new DynamicBorder());

    // Render the current snapshot immediately, then refresh in the background
    this.loadModelsFromSnapshot();
    if (initialSearchInput) this.filterModels(initialSearchInput);
    else this.updateList();
    this.tui.requestRender();

    void this.refreshModels();
  }

  get focused(): boolean {
    return this._focused;
  }

  set focused(value: boolean) {
    this._focused = value;
    this.searchInput.focused = value;
  }

  loadModelsFromSnapshot(): void {
    const models = this.modelRuntime.getAvailableSnapshot().map((model: CatalogModel) => ({
      provider: model.provider,
      id: model.id,
      model,
    }));
    this.allModels = this.sortModels(models);
    this.scopedModels = this.scopedModels.map((scoped) => {
      const refreshed = this.modelRuntime.getModel(scoped.model.provider, scoped.model.id);
      return refreshed ? { ...scoped, model: refreshed } : scoped;
    });
    this.scopedCatalogModels = this.scopedModels.map((scoped) => ({
      provider: scoped.model.provider,
      id: scoped.model.id,
      name: scoped.model.name,
    }));
    this.activeModels = this.scope === 'scoped' ? this.scopedCatalogModels : this.allModels;
    this.filteredModels = this.activeModels;
    const currentIndex = this.filteredModels.findIndex((item) =>
      modelsAreEqual(this.currentModel, item),
    );
    this.selectedIndex =
      currentIndex >= 0
        ? currentIndex
        : Math.min(this.selectedIndex, Math.max(0, this.filteredModels.length - 1));
  }

  async refreshModels(): Promise<void> {
    const timeoutMs = 15_000;
    let timedOut = false;
    this.refreshTimeout = setTimeout(() => {
      timedOut = true;
      this.refreshAbortController.abort();
    }, timeoutMs);

    try {
      const result = await refreshModelCatalogs(
        this.modelRuntime,
        this.refreshAbortController.signal,
      );
      if (this.closed) return;
      this.refreshStatusMessage = '';
      if (result.aborted && timedOut) {
        this.errorMessage = 'Model refresh timed out; showing cached models.';
      } else if (result.errors.size === 1) {
        this.errorMessage = `Could not refresh ${result.errors.keys().next().value}; showing cached models.`;
      } else if (result.errors.size > 1) {
        this.errorMessage = `Could not refresh ${result.errors.size} model catalogs (${[...result.errors.keys()].join(', ')}); showing cached models.`;
      } else {
        this.errorMessage = this.modelRuntime.getError?.();
        if (!this.errorMessage) {
          this.refreshStatusMessage = 'Model catalogs refreshed.';
          this.refreshStatusSuccess = true;
        }
      }
      const selectedModel = this.filteredModels[this.selectedIndex];
      this.loadModelsFromSnapshot();
      // The user may have moved while the refresh was in flight, and the refresh can shift rows.
      this.filterModels(this.searchInput.getValue(), selectedModel);
      this.tui.requestRender();
    } catch (error) {
      if (this.closed) return;
      this.refreshStatusMessage = '';
      this.errorMessage = timedOut
        ? 'Model refresh timed out; showing cached models.'
        : `Could not refresh model catalogs: ${error instanceof Error ? error.message : String(error)}`;
      this.updateList();
      this.tui.requestRender();
    } finally {
      if (this.refreshTimeout) clearTimeout(this.refreshTimeout);
    }
  }

  dispose(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.refreshTimeout) clearTimeout(this.refreshTimeout);
    if (this.filterTimer !== undefined) {
      clearTimeout(this.filterTimer);
      this.filterTimer = undefined;
    }
    this.refreshAbortController.abort();
  }

  sortModels(models: Array<{ provider: string; id: string; model: CatalogModel }>): CatalogModel[] {
    const sorted = [...models];
    // Sort: current model first, default model second, then by provider.
    sorted.sort((a, b) => {
      const aIsCurrent = modelsAreEqual(this.currentModel, a.model);
      const bIsCurrent = modelsAreEqual(this.currentModel, b.model);
      if (aIsCurrent && !bIsCurrent) return -1;
      if (!aIsCurrent && bIsCurrent) return 1;
      const aIsDefault = this.isDefaultModel(a.model);
      const bIsDefault = this.isDefaultModel(b.model);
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

  getScopeText(): string {
    const allText = this.scope === 'all' ? theme.fg('accent', 'all') : theme.fg('muted', 'all');
    const scopedText =
      this.scope === 'scoped' ? theme.fg('accent', 'scoped') : theme.fg('muted', 'scoped');
    return `${theme.fg('muted', 'Scope: ')}${allText}${theme.fg('muted', ' | ')}${scopedText}`;
  }

  getScopeHintText(): string {
    return keyHint('tui.input.tab', 'scope') + theme.fg('muted', ' (all/scoped)');
  }

  isDefaultModel(model: CatalogModel): boolean {
    return this.defaultModel?.provider === model.provider && this.defaultModel.id === model.id;
  }

  isDefaultSearch(query: string): boolean {
    const normalized = query.trim().toLowerCase();
    return normalized.length > 0 && 'default'.startsWith(normalized);
  }

  setScope(scope: string): void {
    if (this.scope === scope) return;
    this.scope = scope;
    this.activeModels = this.scope === 'scoped' ? this.scopedCatalogModels : this.allModels;
    const currentIndex = this.activeModels.findIndex((item) =>
      modelsAreEqual(this.currentModel, item),
    );
    this.selectedIndex = currentIndex >= 0 ? currentIndex : 0;
    this.filterModels(this.searchInput.getValue());
    if (this.scopeText) {
      this.scopeText.setText(this.getScopeText());
    }
  }

  filterModels(query: string, preferredModel?: CatalogModel): void {
    if (query) {
      const filtered = fuzzyFilter(this.activeModels, query, (item) => {
        const defaultText = this.isDefaultModel(item) ? ' default' : '';
        return `${getModelSelectorSearchText({ id: item.id, provider: item.provider, name: item.name })}${defaultText}`;
      });
      if (this.isDefaultSearch(query)) {
        const defaultItems = this.activeModels.filter((item) => this.isDefaultModel(item));
        const defaultKeys = new Set(defaultItems.map((item) => `${item.provider}\0${item.id}`));
        this.filteredModels = [
          ...defaultItems,
          ...filtered.filter((item) => !defaultKeys.has(`${item.provider}\0${item.id}`)),
        ];
      } else {
        this.filteredModels = filtered;
      }
    } else {
      this.filteredModels = this.activeModels;
    }
    // Keep the preferred model selected if it is still listed. Otherwise, when filtering
    // by a query, move the selector to the top row so the best match is highlighted.
    // When the query is cleared, keep the current position clamped to the (restored) list length.
    const preferredIndex = preferredModel
      ? this.filteredModels.findIndex((item) => modelsAreEqual(preferredModel, item))
      : -1;
    if (preferredIndex >= 0) this.selectedIndex = preferredIndex;
    else
      this.selectedIndex = query
        ? 0
        : Math.min(this.selectedIndex, Math.max(0, this.filteredModels.length - 1));
    this.updateList();
  }

  updateList(): void {
    this.listContainer.clear();
    const startIndex = Math.max(
      0,
      Math.min(
        this.selectedIndex - Math.floor(MAX_VISIBLE / 2),
        this.filteredModels.length - MAX_VISIBLE,
      ),
    );
    const endIndex = Math.min(startIndex + MAX_VISIBLE, this.filteredModels.length);
    // Show visible slice of filtered models
    for (let i = startIndex; i < endIndex; i++) {
      const item = this.filteredModels[i];
      if (!item) continue;
      const isSelected = i === this.selectedIndex;
      const isCurrent = modelsAreEqual(this.currentModel, item);
      const isDefault = this.isDefaultModel(item);
      const defaultBadge = isDefault ? theme.fg('muted', ' · default') : '';
      const cursor = isSelected ? theme.fg('accent', '→ ') : '  ';
      const currentMarker = isCurrent ? theme.fg('accent', '✓ ') : '  ';
      const modelText = isSelected ? theme.fg('accent', item.id) : item.id;
      const name = getDistinctModelName({ id: item.id, provider: item.provider, name: item.name });
      const nameText = name ? theme.fg('muted', ` (${name})`) : '';
      const providerBadge = theme.fg('muted', `[${item.provider}]`);
      const line = `${cursor}${currentMarker}${modelText}${nameText} ${providerBadge}${defaultBadge}`;
      this.listContainer.addChild(new Text(line, 0, 0));
    }
    // Add scroll indicator if needed
    if (startIndex > 0 || endIndex < this.filteredModels.length) {
      const scrollInfo = theme.fg(
        'muted',
        `  (${this.selectedIndex + 1}/${this.filteredModels.length})`,
      );
      this.listContainer.addChild(new Text(scrollInfo, 0, 0));
    }
    // Show error message or "no results" if empty
    if (this.errorMessage) {
      // Show error in red
      const errorLines = this.errorMessage.split('\n');
      for (const line of errorLines) {
        this.listContainer.addChild(new Text(theme.fg('error', line), 0, 0));
      }
    } else if (this.filteredModels.length === 0) {
      this.listContainer.addChild(new Text(theme.fg('muted', '  No matching models'), 0, 0));
    } else {
      const selected = this.filteredModels[this.selectedIndex];
      this.listContainer.addChild(new Spacer(1));
      this.listContainer.addChild(
        new Text(theme.fg('muted', `  Model Name: ${selected.name}`), 0, 0),
      );
    }

    if (this.refreshStatusMessage) {
      this.listContainer.addChild(new Spacer(1));
      this.listContainer.addChild(
        new Text(
          theme.fg(
            this.refreshStatusSuccess ? 'success' : 'muted',
            `  ${this.refreshStatusMessage}`,
          ),
          0,
          0,
        ),
      );
    }
  }

  handleInput(keyData: string): void {
    const kb = getAppKeybindings();
    const pageIndex = getSelectPageIndex(
      kb,
      keyData,
      this.selectedIndex,
      this.filteredModels.length,
      MAX_VISIBLE,
    );

    if (kb.matches(keyData, 'tui.input.tab')) {
      if (this.scopedCatalogModels.length > 0) {
        const nextScope = this.scope === 'all' ? 'scoped' : 'all';
        this.setScope(nextScope);
        if (this.scopeHintText) {
          this.scopeHintText.setText(this.getScopeHintText());
        }
      }
      return;
    }

    // Up arrow - wrap to bottom when at top
    if (kb.matches(keyData, 'tui.select.up')) {
      if (this.filteredModels.length === 0) return;
      this.selectedIndex =
        this.selectedIndex === 0 ? this.filteredModels.length - 1 : this.selectedIndex - 1;
      this.updateList();
    }
    // Down arrow - wrap to top when at bottom
    else if (kb.matches(keyData, 'tui.select.down')) {
      if (this.filteredModels.length === 0) return;
      this.selectedIndex =
        this.selectedIndex === this.filteredModels.length - 1 ? 0 : this.selectedIndex + 1;
      this.updateList();
    }
    // Page up/down
    else if (pageIndex !== undefined) {
      if (this.filteredModels.length === 0) return;
      this.selectedIndex = pageIndex;
      this.updateList();
    }
    // Enter
    else if (kb.matches(keyData, 'tui.select.confirm')) {
      const selectedModel = this.filteredModels[this.selectedIndex];
      if (selectedModel) {
        this.handleSelect(selectedModel);
      }
    }
    // Escape or Ctrl+C
    else if (kb.matches(keyData, 'tui.select.cancel')) {
      this.dispose();
      this.onCancelCallback();
    }
    // Select and save as default
    else if (kb.matches(keyData, 'app.models.save') && this.onSelectAsDefaultCallback) {
      const selectedModel = this.filteredModels[this.selectedIndex];
      if (selectedModel) {
        this.dispose();
        this.onSelectAsDefaultCallback(selectedModel);
      }
    }
    // Test connection
    else if (kb.matches(keyData, 'app.models.testConnection') && this.onTestConnectionCallback) {
      const selectedModel = this.filteredModels[this.selectedIndex];
      if (selectedModel) {
        this.onTestConnectionCallback(selectedModel).catch((error) => {
          this.errorMessage = error instanceof Error ? error.message : String(error);
          this.updateList();
        });
      }
    }
    // Pass everything else to search input. The catalog is large, so the
    // filter is coalesced: the input renders immediately, the list rebuilds
    // after 80 ms of no further typing.
    else {
      this.searchInput.handleInput(keyData);
      this.tui.requestRender();
      if (this.filterTimer !== undefined) clearTimeout(this.filterTimer);
      this.filterTimer = setTimeout(() => {
        this.filterTimer = undefined;
        this.filterModels(this.searchInput.getValue());
        this.tui.requestRender();
      }, FILTER_DEBOUNCE_MS);
    }
  }

  handleSelect(model: CatalogModel): void {
    this.dispose();
    this.onSelectCallback(model);
  }

  getSearchInput(): Input {
    return this.searchInput;
  }
}
