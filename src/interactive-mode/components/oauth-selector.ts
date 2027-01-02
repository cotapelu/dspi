/**
 * OAuth Selector Component
 *
 * Provider selector with auth type selection and status display.
 * Ported from pi-coding-agent's OAuthSelectorComponent.
 */

import {
  Container,
  fuzzyFilter,
  getKeybindings,
  getSelectPageIndex,
  Input,
  Spacer,
  Text,
  TruncatedText,
} from '@earendil-works/pi-tui';
import { theme, safeText } from '../theme/theme.ts';
import { DynamicBorder } from './dynamic-border.ts';
import { getProviderBrandStyle, startBrandAnimation } from './provider-brand.ts';

const MAX_VISIBLE = 8;

export interface ProviderOption {
  id: string;
  name: string;
  authType: 'oauth' | 'api_key';
  status?: {
    type: 'oauth' | 'api_key';
    source: string;
  };
  subscription?: boolean;
  method?: {
    login?: (options: unknown) => Promise<unknown>;
    loginLabel?: string;
  };
  /**
   * The ambient credential sources this route resolves without a manual login
   * (an AWS profile, an ADC file, a provider env var). Present only for a route
   * that authenticates itself, so the picker can explain that instead of
   * offering a login that nothing needs.
   */
  ambientSources?: string[];
}

/**
 * The notice a provider with ambient credentials deserves: what was detected,
 * and why no login is required.
 *
 * Restored from the deleted `ambient-auth-dialog.ts`, which rendered this text
 * as a panel of its own; the live picker shows it as a detail block under the
 * highlighted row, so the explanation travels with the selection instead of
 * costing a round trip through a second overlay.
 */
export function formatAmbientAuthNotice(sources: readonly string[]): string[] {
  const lines: string[] = [];
  if (sources.length > 0) {
    lines.push(`  ${theme.fg('muted', 'Detected credential sources:')}`);
    for (const source of sources) lines.push(`  ${theme.fg('accent', '•')} ${safeText(source)}`);
  } else {
    lines.push(`  ${theme.fg('muted', 'No ambient credential sources detected.')}`);
  }
  lines.push(
    `  ${theme.fg('muted', 'This provider uses ambient credentials from your environment.')}`
  );
  lines.push(
    `  ${theme.fg('muted', 'No manual login required - credentials are resolved automatically.')}`
  );
  return lines;
}

export function formatAuthSelectorProviderType(
  authType: 'oauth' | 'api_key',
  subscription: boolean | undefined
): string {
  if (authType === 'api_key') return 'API key';
  return subscription === false ? 'account' : 'subscription';
}

export function formatAuthSelectorProviderStatus(provider: ProviderOption): string {
  if (!provider.status) return theme.fg('muted', ' • not configured');
  if (provider.status.type !== provider.authType) {
    const label = `${formatAuthSelectorProviderType(provider.status.type, provider.subscription)} configured`;
    return theme.fg('muted', ' • ') + theme.fg('warning', label);
  }
  if (
    !provider.status.source ||
    provider.status.source === 'OAuth' ||
    provider.status.source === 'stored credential'
  ) {
    return theme.fg('success', ' ✓ configured');
  }
  const source = /^[A-Z][A-Z0-9_]*(?:, [A-Z][A-Z0-9_]*)*$/.test(provider.status.source)
    ? `env: ${provider.status.source}`
    : provider.status.source;
  return theme.fg('success', ` ✓ ${source}`);
}

export class OAuthSelectorComponent extends Container {
  capturesViewportInput = true;

  searchInput!: Input;
  listContainer!: Container;
  /** Ambient notice for the highlighted row; login only, where routes are offered. */
  ambientDetail: Container | undefined;
  allProviders: ProviderOption[];
  filteredProviders: ProviderOption[];
  selectedIndex = 0;
  mode: 'login' | 'logout';
  onSelectCallback: (providerId: string, authType: 'oauth' | 'api_key') => void;
  onCancelCallback: () => void;
  showAuthTypeLabels: boolean;
  animationStart = performance.now();
  stopAnimation: (() => void) | undefined;
  private _focused = false;

  get focused(): boolean {
    return this._focused;
  }

  set focused(value: boolean) {
    this._focused = value;
    this.searchInput.focused = value;
  }

  constructor(
    mode: 'login' | 'logout',
    providers: ProviderOption[],
    onSelect: (providerId: string, authType: 'oauth' | 'api_key') => void,
    onCancel: () => void,
    initialSearchInput = '',
    tui?: {
      requestRender: () => void;
      setTerminalColorSchemeNotifications: (enabled: boolean) => void;
    }
  ) {
    super();
    this.mode = mode;
    this.allProviders = providers;
    this.filteredProviders = providers;
    this.showAuthTypeLabels = new Set(providers.map((p) => p.authType)).size > 1;
    this.onSelectCallback = onSelect;
    this.onCancelCallback = onCancel;

    this.addChild(new DynamicBorder());
    this.addChild(new Spacer(1));
    const title = mode === 'login' ? 'Select provider to configure:' : 'Select provider to logout:';
    this.addChild(new TruncatedText(theme.fg('accent', theme.bold(title)), 1, 0));
    this.addChild(new Spacer(1));
    this.buildSearchInput(initialSearchInput);
    this.addChild(this.searchInput);
    this.addChild(new Spacer(1));
    this.listContainer = new Container();
    this.addChild(this.listContainer);
    if (mode === 'login') {
      // The ambient notice for the highlighted row, kept beside the list rather
      // than inside it so it does not scroll away with the providers above it.
      this.ambientDetail = new Container();
      this.addChild(new Spacer(1));
      this.addChild(this.ambientDetail);
    }
    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorder());

    this.filterProviders(initialSearchInput ?? '');
    if (tui)
      this.stopAnimation = startBrandAnimation(
        tui,
        () => this.getSelectedBrandStyle() !== undefined
      );
  }

  private buildSearchInput(initialSearchInput: string): void {
    this.searchInput = new Input();
    if (initialSearchInput) this.searchInput.setValue(initialSearchInput);
    this.searchInput.onSubmit = () => {
      const selectedProvider = this.filteredProviders[this.selectedIndex];
      if (selectedProvider) this.onSelectCallback(selectedProvider.id, selectedProvider.authType);
    };
  }

  private lastListUpdateMs = 0;
  override render(width: number): readonly string[] {
    // Only rebuild the list when the brand animation actually needs a repaint;
    // throttling avoids rebuilding the whole container on every frame.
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
      ? fuzzyFilter(
          this.allProviders,
          query,
          (provider) =>
            `${provider.name} ${provider.id} ${provider.authType} ${provider.method?.loginLabel ?? ''}`
        )
      : this.allProviders;
    this.selectedIndex = Math.max(
      0,
      Math.min(this.selectedIndex, Math.max(0, this.filteredProviders.length - 1))
    );
    this.updateList();
  }

  updateList(): void {
    this.listContainer.clear();
    const { startIndex, endIndex } = this.visibleRange();
    for (let i = startIndex; i < endIndex; i++) {
      const provider = this.filteredProviders[i];
      if (provider)
        this.listContainer.addChild(
          new TruncatedText(this.renderRow(provider, i === this.selectedIndex), 1, 0)
        );
    }
    if (startIndex > 0 || endIndex < this.filteredProviders.length) {
      this.listContainer.addChild(
        new TruncatedText(
          theme.fg('muted', `  (${this.selectedIndex + 1}/${this.filteredProviders.length})`),
          1,
          0
        )
      );
    }
    if (this.filteredProviders.length === 0) {
      this.listContainer.addChild(
        new TruncatedText(theme.fg('muted', `  ${this.emptyMessage()}`), 1, 0)
      );
    }
    this.updateAmbientDetail();
  }

  private visibleRange(): { startIndex: number; endIndex: number } {
    const startIndex = Math.max(
      0,
      Math.min(
        this.selectedIndex - Math.floor(MAX_VISIBLE / 2),
        this.filteredProviders.length - MAX_VISIBLE
      )
    );
    return {
      startIndex,
      endIndex: Math.min(startIndex + MAX_VISIBLE, this.filteredProviders.length),
    };
  }

  private emptyMessage(): string {
    if (this.allProviders.length > 0) return 'No matching providers';
    if (this.mode === 'login') return 'No providers available';
    return 'No providers logged in. Use /login first.';
  }

  private renderRow(provider: ProviderOption, isSelected: boolean): string {
    const statusIndicator = formatAuthSelectorProviderStatus({ ...provider });
    const partnerMarker = isSelected ? theme.fg('muted', ' ✦') : '';
    const authTypeLabel = this.showAuthTypeLabels
      ? theme.fg(
          'muted',
          ` [${formatAuthSelectorProviderType(provider.authType, provider.subscription)}]`
        )
      : '';
    if (isSelected) {
      const brandStyle = this.stopAnimation && this.getSelectedBrandStyle();
      const text = brandStyle
        ? brandStyle(provider.name, performance.now() - this.animationStart)
        : theme.fg('accent', provider.name);
      return theme.fg('accent', '→ ') + text + partnerMarker + authTypeLabel + statusIndicator;
    }
    return `  ${theme.fg('text', provider.name)}` + partnerMarker + authTypeLabel + statusIndicator;
  }

  /**
   * Refill the ambient notice under the list for the highlighted provider.
   *
   * A route that resolves its own credentials (an AWS profile, an ADC file, a
   * provider env var) needs no login, so the row's badge says so and this
   * block spells it out with the sources it detected.
   */
  updateAmbientDetail(): void {
    if (this.ambientDetail === undefined) return;
    this.ambientDetail.clear();
    const provider = this.filteredProviders[this.selectedIndex];
    if (provider?.ambientSources === undefined) return;
    for (const line of formatAmbientAuthNotice(provider.ambientSources))
      this.ambientDetail.addChild(new Text(line, 0, 0));
  }

  handleInput(keyData: string): void {
    const kb = getKeybindings();
    const pageIndex = getSelectPageIndex(
      kb,
      keyData,
      this.selectedIndex,
      this.filteredProviders.length,
      MAX_VISIBLE
    );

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
      if (selectedProvider) this.onSelectCallback(selectedProvider.id, selectedProvider.authType);
    } else if (kb.matches(keyData, 'tui.select.cancel')) {
      this.onCancelCallback();
    } else {
      this.searchInput.handleInput(keyData);
      this.filterProviders(this.searchInput.getValue());
    }
  }
}
