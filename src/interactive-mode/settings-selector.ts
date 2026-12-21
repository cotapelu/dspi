/**
 * Settings selector component.
 *
 * Renders a category-tabbed list of settings items (toggle/select/text/info).
 * The launcher injects real values via options and responds to toggles/selects
 * through callbacks.
 */

import { Container, Text, Spacer, matchesKey } from '@earendil-works/pi-tui';
import { theme, accent, dim } from './theme.ts';
import { DynamicBorder } from './components/index.ts';
import { keyHint } from './keybinding-hints.ts';
import { SETTINGS_CATEGORIES, type SettingsCategory, type SettingsItem } from './settings-types.ts';
import { initializeItems, type SettingsSelectorOptions } from './settings-items.ts';

/** Settings selector component. */
export class SettingsSelectorComponent extends Container {
  readonly capturesViewportInput = true;
  private _focused = false;
  private currentCategory: SettingsCategory = 'general';
  private selectedIndex = 0;
  private items: SettingsItem[] = [];
  private filteredItems: SettingsItem[] = [];
  private categories = SETTINGS_CATEGORIES;

  private tui: { requestRender: () => void };

  onCancel?: () => void;

  /**
   * Called on Enter for any item. Return `true` when the launcher handled the
   * activation itself (the built-in toggle/cycle is then skipped).
   */
  onActivate?: (key: string) => boolean | void;

  /** Called after a toggle flipped, with the new value. */
  onToggle?: (key: string, value: boolean) => void;

  /** Called after a select item cycled, with the new value. */
  onSelect?: (key: string, value: string) => void;

  constructor(
    tui: { requestRender: () => void },
    options: SettingsSelectorOptions = {}
  ) {
    super();
    this.tui = tui;
    this.onToggle = options.onToggle;
    this.onSelect = options.onSelect;
    this.items = initializeItems(options);
    this.filterItems();
    this.rebuild();
  }

  get focused(): boolean {
    return this._focused;
  }

  set focused(value: boolean) {
    this._focused = value;
  }

  private filterItems(): void {
    this.filteredItems = this.items.filter((item) => item.category === this.currentCategory);
    this.selectedIndex = Math.min(this.selectedIndex, Math.max(0, this.filteredItems.length - 1));
  }

  private rebuild(): void {
    this.clear();
    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorder((s) => theme.fg('accent', s)));
    this.addChild(new Spacer(1));

    this.addChild(new Text(this.renderCategoryTabs(), 0, 0));
    this.addChild(new Spacer(1));

    this.renderSettingsList();

    this.addChild(new Spacer(1));
    this.addChild(
      new Text(
        dim(
          `${keyHint('tui.input.tab', 'category')} · ${keyHint('tui.select.up', 'navigate')} · ${keyHint('tui.select.confirm', 'toggle/edit')} · ${keyHint('tui.select.cancel', 'back')}`
        ),
        0,
        0
      )
    );
    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorder((s) => theme.fg('accent', s)));
  }

  handleInput(data: string): void {
    if (matchesKey(data, 'tab')) {
      this.cycleCategory(1);
      this.tui.requestRender();
      return;
    }

    if (matchesKey(data, 'shift+tab')) {
      this.cycleCategory(-1);
      this.tui.requestRender();
      return;
    }

    if (matchesKey(data, 'up')) {
      this.selectedIndex = Math.max(0, this.selectedIndex - 1);
      this.rebuild();
      this.tui.requestRender();
      return;
    }

    if (matchesKey(data, 'down')) {
      this.selectedIndex = Math.min(this.filteredItems.length - 1, this.selectedIndex + 1);
      this.rebuild();
      this.tui.requestRender();
      return;
    }

    if (matchesKey(data, 'enter')) {
      const item = this.filteredItems[this.selectedIndex];
      if (!item) return;

      if (this.onActivate?.(item.key) === true) return;

      if (item.type === 'toggle') {
        item.value = !item.value;
        item.onChange?.(item.value);
        this.onToggle?.(item.key, Boolean(item.value));
        this.rebuild();
        this.tui.requestRender();
      } else if (item.type === 'select' && item.options) {
        const currentIdx = item.options.findIndex((o) => o.value === item.value);
        const nextIdx = (currentIdx + 1) % item.options.length;
        item.value = item.options[nextIdx].value;
        item.onChange?.(item.value);
        this.onSelect?.(item.key, String(item.value));
        this.rebuild();
        this.tui.requestRender();
      } else if (item.type === 'info') {
        if (item.key === 'keybindings') {
          void openKeybindingsConfig();
        } else if (item.key === 'github') {
          void openGitHub();
        }
      }
      return;
    }

    if (matchesKey(data, 'escape')) {
      this.onCancel?.();
      return;
    }
  }

  private cycleCategory(direction: 1 | -1): void {
    const currentIdx = this.categories.findIndex((c) => c.key === this.currentCategory);
    const nextIdx = (currentIdx + direction + this.categories.length) % this.categories.length;
    this.currentCategory = this.categories[nextIdx].key;
    this.filterItems();
    this.rebuild();
    this.tui.requestRender();
  }

  private renderCategoryTabs(): string {
    const cats = SETTINGS_CATEGORIES;
    return cats
      .map((cat) => {
        const isActive = cat.key === this.currentCategory;
        const prefix = isActive ? accent('▸ ') : '  ';
        const label = isActive ? accent(cat.label) : cat.label;
        return `${prefix}${label}`;
      })
      .join(dim('  '));
  }

  private renderSettingsList(): void {
    if (this.filteredItems.length === 0) {
      this.addChild(new Text(dim('  No settings in this category'), 0, 0));
      return;
    }
    for (let i = 0; i < this.filteredItems.length; i++) {
      const item = this.filteredItems[i];
      const isSelected = i === this.selectedIndex;
      const cursor = isSelected ? accent('› ') : '  ';

      let valueText = '';
      if (item.type === 'toggle') {
        valueText = item.value ? accent('ON') : dim('OFF');
      } else if (item.type === 'select') {
        valueText = accent(String(item.value));
      } else if (item.type === 'info' && item.value !== undefined) {
        valueText = accent(String(item.value));
      }

      const label = isSelected ? accent(item.label) : item.label;
      const desc = dim(item.description);
      const line = `${cursor}${label} ${valueText ? ` ${valueText}` : ''} ${desc}`;
      this.addChild(new Text(line, 0, 0));
    }
  }
}

async function openKeybindingsConfig(): Promise<void> {
  const { default: open } = await import('open');
  const configPath = await import('./keybindings.ts').then((m) => m.keybindingsConfigPath());
  await open(configPath);
}

async function openGitHub(): Promise<void> {
  const { default: open } = await import('open');
  await open('https://github.com/cotapelu/dspi');
}
