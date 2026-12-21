/**
 * Model Selector Component
 *
 * Fuzzy search model picker with scoped/all toggle, current model marker,
 * default model badge, and save-as-default (Ctrl+S).
 * Ported from pi-coding-agent's ModelSelectorComponent.
 */

import {
  Container,
  Input,
  Spacer,
  Text,
  getSelectPageIndex,
} from '@earendil-works/pi-tui';
import type { CatalogModel, ModelRuntime, TuiHost } from '../runtime/contract.ts';
import { theme } from './theme.ts';
import { getAppKeybindings } from './keybindings.ts';
import { FILTER_DEBOUNCE_MS } from '../utils/constants.ts';
import { DynamicBorder } from './components/dynamic-border.ts';
import { keyDisplayText } from './keybinding-hints.ts';
import { refreshModelCatalogs } from './model-catalog-refresh.ts';
import {
  filterModels,
  getScopeHintText,
  getScopeText,
  sortModels,
  updateList,
  ScopedModel,
} from './model-selector-render.ts';
import { modelsAreEqual } from './utils/models-are-equal.ts';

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
  private scopeText: { setText: (text: string) => void } | undefined;
  private scopeHintText: { setText: (text: string) => void } | undefined;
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
    onTestConnection?: (model: CatalogModel) => Promise<void>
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

    this.addChild(new DynamicBorder());
    this.addChild(new Spacer(1));

    if (scopedModels.length > 0) {
      this.scopeText = { setText: (_t) => {} };
      this.addChild(new Text(this.renderScopeText(), 0, 0));
      this.scopeHintText = { setText: (_t) => {} };
      this.addChild(new Text(this.renderScopeHintText(), 0, 0));
    } else {
      const hintText =
        'Only showing models from configured providers. Use /login to add providers.';
      this.addChild(new Text(theme.fg('warning', hintText), 0, 0));
    }

    this.addChild(new Spacer(1));

    this.searchInput = new Input();
    if (initialSearchInput) {
      this.searchInput.setValue(initialSearchInput);
    }
    this.searchInput.onSubmit = () => {
      if (this.filteredModels[this.selectedIndex]) {
        this.handleSelect(this.filteredModels[this.selectedIndex]);
      }
    };
    this.addChild(this.searchInput);
    this.addChild(new Spacer(1));

    this.listContainer = new Container();
    this.addChild(this.listContainer);
    this.addChild(new Spacer(1));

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

    this.addChild(new DynamicBorder());

    this.loadModelsFromSnapshot();
    if (initialSearchInput) {
      const result = filterModels(
        initialSearchInput,
        this.activeModels,
        this.currentModel,
        this.defaultModel,
        undefined,
        this.selectedIndex
      );
      this.filteredModels = result.filteredModels;
      this.selectedIndex = result.selectedIndex;
    } else {
      this.updateList();
    }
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
    this.allModels = sortModels(models, this.currentModel, this.defaultModel);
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
      modelsAreEqual(this.currentModel, item)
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
        this.refreshAbortController.signal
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
      const filterResult = filterModels(
        this.searchInput.getValue(),
        this.activeModels,
        this.currentModel,
        this.defaultModel,
        selectedModel,
        this.selectedIndex
      );
      this.filteredModels = filterResult.filteredModels;
      this.selectedIndex = filterResult.selectedIndex;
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

  setScope(scope: string): void {
    if (this.scope === scope) return;
    this.scope = scope;
    this.activeModels = this.scope === 'scoped' ? this.scopedCatalogModels : this.allModels;
    const currentIndex = this.activeModels.findIndex((item) =>
      modelsAreEqual(this.currentModel, item)
    );
    this.selectedIndex = currentIndex >= 0 ? currentIndex : 0;
    const result = filterModels(
      this.searchInput.getValue(),
      this.activeModels,
      this.currentModel,
      this.defaultModel,
      undefined,
      this.selectedIndex
    );
    this.filteredModels = result.filteredModels;
    this.selectedIndex = result.selectedIndex;
    if (this.scopeText) {
      this.scopeText.setText(this.renderScopeText());
    }
  }

  updateList(): void {
    updateList(
      this.listContainer,
      this.filteredModels,
      this.selectedIndex,
      this.currentModel,
      this.defaultModel,
      this.errorMessage,
      this.refreshStatusMessage,
      this.refreshStatusSuccess
    );
  }

  handleInput(keyData: string): void {
    const kb = getAppKeybindings();
    const pageIndex = getSelectPageIndex(
      kb,
      keyData,
      this.selectedIndex,
      this.filteredModels.length,
      10
    );

    if (kb.matches(keyData, 'tui.input.tab')) {
      if (this.scopedCatalogModels.length > 0) {
        const nextScope = this.scope === 'all' ? 'scoped' : 'all';
        this.setScope(nextScope);
      }
      return;
    }

    if (kb.matches(keyData, 'tui.select.up')) {
      if (this.filteredModels.length === 0) return;
      this.selectedIndex =
        this.selectedIndex === 0 ? this.filteredModels.length - 1 : this.selectedIndex - 1;
      this.updateList();
      return;
    }

    if (kb.matches(keyData, 'tui.select.down')) {
      if (this.filteredModels.length === 0) return;
      this.selectedIndex =
        this.selectedIndex === this.filteredModels.length - 1 ? 0 : this.selectedIndex + 1;
      this.updateList();
      return;
    }

    if (pageIndex !== undefined) {
      if (this.filteredModels.length === 0) return;
      this.selectedIndex = pageIndex;
      this.updateList();
      return;
    }

    if (kb.matches(keyData, 'tui.select.confirm')) {
      const selectedModel = this.filteredModels[this.selectedIndex];
      if (selectedModel) {
        this.handleSelect(selectedModel);
      }
      return;
    }

    if (kb.matches(keyData, 'tui.select.cancel')) {
      this.dispose();
      this.onCancelCallback();
      return;
    }

    if (kb.matches(keyData, 'app.models.save') && this.onSelectAsDefaultCallback) {
      const selectedModel = this.filteredModels[this.selectedIndex];
      if (selectedModel) {
        this.dispose();
        this.onSelectAsDefaultCallback(selectedModel);
      }
      return;
    }

    if (kb.matches(keyData, 'app.models.testConnection') && this.onTestConnectionCallback) {
      const selectedModel = this.filteredModels[this.selectedIndex];
      if (selectedModel) {
        this.onTestConnectionCallback(selectedModel).catch((error) => {
          this.errorMessage = error instanceof Error ? error.message : String(error);
          this.updateList();
        });
      }
      return;
    }

    this.searchInput.handleInput(keyData);
    this.tui.requestRender();
    if (this.filterTimer !== undefined) clearTimeout(this.filterTimer);
    this.filterTimer = setTimeout(() => {
      this.filterTimer = undefined;
      const result = filterModels(
        this.searchInput.getValue(),
        this.activeModels,
        this.currentModel,
        this.defaultModel,
        undefined,
        this.selectedIndex
      );
      this.filteredModels = result.filteredModels;
      this.selectedIndex = result.selectedIndex;
      this.tui.requestRender();
    }, FILTER_DEBOUNCE_MS);
  }

  handleSelect(model: CatalogModel): void {
    this.dispose();
    this.onSelectCallback(model);
  }

  getSearchInput(): Input {
    return this.searchInput;
  }

  private renderScopeText(): string {
    return getScopeText(this.scope);
  }

  private renderScopeHintText(): string {
    return getScopeHintText();
  }
}
