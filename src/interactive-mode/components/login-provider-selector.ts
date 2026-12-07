import { Container, Spacer, Text, Input, getKeybindings } from '@earendil-works/pi-tui';
import { theme } from '../theme/theme.ts';
import { DynamicBorder } from './dynamic-border.ts';
import { getProviderBrandStyle, startBrandAnimation } from './provider-brand.ts';

const _MAX_VISIBLE = 8;

export interface LoginProviderOption {
  id: string;
  name: string;
  authType: 'oauth' | 'api_key' | 'both';
  description?: string;
  status?: {
    type: 'oauth' | 'api_key';
    source: string;
  };
  subscription?: boolean;
}

export interface LoginProviderSelectorOptions {
  providers: LoginProviderOption[];
  initialSearchInput?: string;
  onSelect: (provider: LoginProviderOption) => void;
  onCancel: () => void;
  onBack?: () => void;
  tui?: {
    requestRender: () => void;
    setTerminalColorSchemeNotifications: (enabled: boolean) => void;
  };
}

export class LoginProviderSelectorComponent extends Container {
  capturesViewportInput = true;
  searchInput: Input;
  listContainer: Container;
  allProviders: LoginProviderOption[];
  filteredProviders: LoginProviderOption[];
  selectedIndex = 0;
  onSelectCallback: (provider: LoginProviderOption) => void;
  onCancelCallback: () => void;
  onBackCallback: (() => void) | undefined;
  animationStart = performance.now();
  stopAnimation: (() => void) | undefined;
  tui?: {
    requestRender: () => void;
    setTerminalColorSchemeNotifications: (enabled: boolean) => void;
  };
  private _focused = false;

  get focused(): boolean {
    return this._focused;
  }

  set focused(value: boolean) {
    this._focused = value;
    this.searchInput.focused = value;
  }

  constructor(options: LoginProviderSelectorOptions) {
    super();
    this.allProviders = options.providers;
    this.filteredProviders = options.providers;
    this.onSelectCallback = options.onSelect;
    this.onCancelCallback = options.onCancel;
    this.onBackCallback = options.onBack;
    this.tui = options.tui;

    this.addChild(new DynamicBorder());
    this.addChild(new Spacer(1));

    const title = 'Select provider to configure:';
    this.addChild(new Text(theme.fg('accent', theme.bold(title)), 1, 0));
    this.addChild(new Spacer(1));

    this.searchInput = new Input();
    if (options.initialSearchInput) this.searchInput.setValue(options.initialSearchInput);
    this.searchInput.onSubmit = () => {
      const selectedProvider = this.filteredProviders[this.selectedIndex];
      if (selectedProvider) this.onSelectCallback(selectedProvider);
    };
    this.addChild(this.searchInput);
    this.addChild(new Spacer(1));

    this.listContainer = new Container();
    this.addChild(this.listContainer);
    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorder());

    this.filterProviders(options.initialSearchInput ?? '');
    if (this.tui)
      this.stopAnimation = startBrandAnimation(
        this.tui,
        () => this.getSelectedBrandStyle() !== undefined,
      );
  }

  private lastListUpdateMs = 0;
  render(width: number): string[] {
    if (this.stopAnimation && this.getSelectedBrandStyle()) {
      const now = Date.now();
      if (now - this.lastListUpdateMs >= 100) {
        this.lastListUpdateMs = now;
        this.updateList();
      }
    }
    return super.render(width);
  }

  dispose(): void {
    this.stopAnimation?.();
    this.stopAnimation = undefined;
  }

  getSelectedBrandStyle(): ((text: string, elapsedMs: number) => string) | undefined {
    const selectedProvider = this.filteredProviders[this.selectedIndex];
    return selectedProvider && getProviderBrandStyle(selectedProvider.id);
  }

  filterProviders(query: string): void {
    this.filteredProviders = query
      ? this.allProviders.filter(
          (provider) =>
            provider.name.toLowerCase().includes(query.toLowerCase()) ||
            provider.id.toLowerCase().includes(query.toLowerCase()) ||
            (provider.description?.toLowerCase().includes(query.toLowerCase()) ?? false),
        )
      : this.allProviders;
    this.selectedIndex = Math.max(
      0,
      Math.min(this.selectedIndex, Math.max(0, this.filteredProviders.length - 1)),
    );
    this.updateList();
  }

  updateList(): void {
    this.listContainer.clear();
    const startIndex = Math.max(
      0,
      Math.min(this.selectedIndex - Math.floor(8 / 2), this.filteredProviders.length - 8),
    );
    const endIndex = Math.min(startIndex + 8, this.filteredProviders.length);

    for (let i = startIndex; i < endIndex; i++) {
      const provider = this.filteredProviders[i];
      if (!provider) continue;
      const isSelected = i === this.selectedIndex;
      const brandStyle = this.stopAnimation && this.getSelectedBrandStyle();

      let line = '';
      if (isSelected) {
        const prefix = theme.fg('accent', '→ ');
        const text = brandStyle
          ? brandStyle(provider.name, performance.now() - this.animationStart)
          : theme.fg('accent', provider.name);
        line = prefix + text;
      } else {
        line = `  ${theme.fg('text', provider.name)}`;
      }

      if (provider.authType === 'both') {
        line += theme.fg('muted', ' [OAuth + API key]');
      } else if (provider.authType === 'oauth') {
        line += theme.fg('muted', ' [OAuth]');
      } else if (provider.authType === 'api_key') {
        line += theme.fg('muted', ' [API key]');
      }

      if (provider.status) {
        line += theme.fg('success', ` ✓ ${provider.status.source}`);
      }

      this.listContainer.addChild(new Text(line, 1, 0));
    }

    if (startIndex > 0 || endIndex < this.filteredProviders.length) {
      const scrollInfo = theme.fg(
        'muted',
        `  (${this.selectedIndex + 1}/${this.filteredProviders.length})`,
      );
      this.listContainer.addChild(new Text(scrollInfo, 1, 0));
    }

    if (this.filteredProviders.length === 0) {
      const message =
        this.allProviders.length === 0 ? 'No providers available' : 'No matching providers';
      this.listContainer.addChild(new Text(theme.fg('muted', `  ${message}`), 1, 0));
    }
  }

  handleInput(keyData: string): void {
    const kb = getKeybindings();
    const pageIndex = (() => {
      // Simplified page index logic
      if (kb.matches(keyData, 'tui.select.pageUp')) return 0;
      if (kb.matches(keyData, 'tui.select.pageDown')) return this.filteredProviders.length - 1;
      return undefined;
    })();

    if (kb.matches(keyData, 'tui.select.up')) {
      if (this.filteredProviders.length === 0) return;
      this.selectedIndex = Math.max(0, this.selectedIndex - 1);
      this.updateList();
    } else if (kb.matches(keyData, 'tui.select.down')) {
      if (this.filteredProviders.length === 0) return;
      this.selectedIndex = Math.min(this.filteredProviders.length - 1, this.selectedIndex + 1);
      this.updateList();
    } else if (pageIndex !== undefined) {
      if (this.filteredProviders.length === 0) return;
      this.selectedIndex = pageIndex;
      this.updateList();
    } else if (kb.matches(keyData, 'tui.select.confirm')) {
      const selectedProvider = this.filteredProviders[this.selectedIndex];
      if (selectedProvider) this.onSelectCallback(selectedProvider);
    } else if (kb.matches(keyData, 'tui.select.cancel')) {
      this.onBackCallback?.();
      this.onCancelCallback();
    } else {
      this.searchInput.handleInput(keyData);
      this.filterProviders(this.searchInput.getValue());
    }
  }
}
