/**
 * Config Browser Component
 *
 * The `/config` panel: a read-only browser over dspi's live configuration
 * resources, grouped the way the resource manager grouped them — origin
 * (package vs top-level) → scope (user vs project) → source — with the same
 * smart display names, search and windowed navigation.
 *
 * Rows come from the live DSH sources the UI layer can reach without importing
 * DSH service types (see `openConfigSelector` in `ui-panels.ts`):
 * - settings namespaces — `runtime.ctx.get('settings').describe()`, one row per
 *   profile plugin row that carries a config form
 * - skills — `runtime.ctx.get('skills').list()`, whose records carry a
 *   discovery `source` (`user-dsh`, `project-dsh`, `bundled`, …) that resolves
 *   to a scope and an origin here
 * - themes — the app's built-in theme registry
 *
 * The ported write path (a `SettingsManager` with `+pattern`/`-pattern`
 * setters) is deliberately NOT restored: no DSH API in this tree writes those
 * resource keys, so the browser activates rows and reports, it never toggles.
 */

import { Container, Input, Spacer, Text, getSelectPageIndex } from '@earendil-works/pi-tui';
import { getAppKeybindings } from '../keybindings.ts';
import { theme } from '../theme/theme.ts';
import { DynamicBorder } from './dynamic-border.ts';
import { keyDisplayText } from '../keybinding-hints.ts';
import {
  RESOURCE_KIND_LABELS,
  builtinThemeRows,
  buildConfigGroups,
  countRowsByKind,
  describeGroupLabel,
  filterConfigEntries,
  firstItemIndex,
  flattenConfigGroups,
  formatBaseDir,
  indexOfItemKey,
  namespaceConfigRow,
  nearestItemIndex,
  nextItemIndex,
  normalizeDisplayName,
  pathBasename,
  pathDirname,
  selectedItemKey,
  skillConfigRow,
  skillOriginOf,
  skillRootDir,
  skillScopeOf,
  windowRange,
  type ConfigFlatEntry,
  type ConfigGroup,
  type ConfigNamespaceDescriptor,
  type ConfigRow,
  type ConfigSkillRecord,
} from './config-selector-model.ts';

export {
  RESOURCE_KIND_LABELS,
  builtinThemeRows,
  buildConfigGroups,
  countRowsByKind,
  describeGroupLabel,
  filterConfigEntries,
  firstItemIndex,
  flattenConfigGroups,
  formatBaseDir,
  indexOfItemKey,
  namespaceConfigRow,
  nearestItemIndex,
  nextItemIndex,
  normalizeDisplayName,
  pathBasename,
  pathDirname,
  selectedItemKey,
  skillConfigRow,
  skillOriginOf,
  skillRootDir,
  skillScopeOf,
  windowRange,
};
export type {
  ConfigFlatEntry,
  ConfigGroup,
  ConfigNamespaceDescriptor,
  ConfigRow,
  ConfigSkillRecord,
};

// ── component ────────────────────────────────────────────────────────────────

const DEFAULT_MAX_VISIBLE = 12;
/** Lines the frame around the list costs (borders, title, search, footer). */
const LIST_CHROME = 11;

export interface ConfigBrowserOptions {
  /** Rows to browse; the panel is live, so they can be replaced later. */
  rows: readonly ConfigRow[];
  /** Home directory, used to shorten `~`-prefixed group headers. */
  home?: string;
  /** Muted notes for sources that could not be read. */
  notices?: readonly string[];
  /** Visible rows of the list window. */
  maxVisible?: number;
  /** Enter on a row: act on the resource (namespace hint, theme picker). */
  onSelect: (row: ConfigRow) => void;
  /** Esc: close the browser. */
  onCancel: () => void;
  /** Ctrl+C: leave the browser (and, by convention, the overlay stack). */
  onExit?: () => void;
}

/**
 * Searchable, windowed browser over the configuration resources of this
 * session. Read-only: there is no write path to any of these sources here, so
 * rows activate instead of toggling.
 */
export class ConfigSelectorComponent extends Container {
  capturesViewportInput = true;
  private readonly options: ConfigBrowserOptions;
  private readonly home: string | undefined;
  private readonly maxVisible: number;
  private rows: readonly ConfigRow[];
  private groups: ConfigGroup[] = [];
  private entries: ConfigFlatEntry[] = [];
  private selectedIndex = 0;
  private readonly searchInput: Input;
  private readonly listContainer: Container;
  private readonly noticeText: Text | undefined;
  private readonly footerText: Text;
  private readonly summaryText: Text;
  private _focused = false;

  constructor(options: ConfigBrowserOptions) {
    super();
    this.options = options;
    this.home = options.home;
    this.rows = [...options.rows];
    this.maxVisible = Math.max(3, options.maxVisible ?? DEFAULT_MAX_VISIBLE);

    this.addChild(new DynamicBorder());
    this.addChild(new Spacer(1));
    this.addChild(new Text(theme.fg('accent', theme.bold('Configuration browser')), 0, 0));
    this.addChild(
      new Text(
        theme.fg(
          'muted',
          'Read-only. Open a namespace to edit it in your profile patch file (cordis.patch.yml).'
        ),
        0,
        0
      )
    );
    this.addChild(new Spacer(1));
    this.searchInput = new Input();
    this.addChild(this.searchInput);
    this.addChild(new Spacer(1));
    if (options.notices !== undefined && options.notices.length > 0) {
      this.noticeText = new Text(theme.fg('warning', `  ${options.notices.join(' · ')}`), 0, 0);
      this.addChild(this.noticeText);
      this.addChild(new Spacer(1));
    }
    this.listContainer = new Container();
    this.addChild(this.listContainer);
    this.addChild(new Spacer(1));
    this.footerText = new Text(this.footerLine(), 0, 0);
    this.addChild(this.footerText);
    this.summaryText = new Text(this.summaryLine(), 0, 0);
    this.addChild(this.summaryText);
    this.addChild(new DynamicBorder());
    this.rebuild();
  }

  /** Replace every row (used when a slow source, like skills, arrives late). */
  setRows(rows: readonly ConfigRow[]): void {
    const anchor = selectedItemKey(this.entries, this.selectedIndex);
    this.rows = [...rows];
    this.groups = buildConfigGroups(this.rows, this.home);
    this.entries = filterConfigEntries(
      flattenConfigGroups(this.groups),
      this.searchInput.getValue()
    );
    this.selectedIndex = indexOfItemKey(this.entries, anchor);
    this.updateList();
    this.footerText.setText(this.footerLine());
    this.summaryText.setText(this.summaryLine());
  }

  /** The row the cursor is on, for activation and for tests. */
  selectedRow(): ConfigRow | undefined {
    const entry = this.entries[this.selectedIndex];
    return entry !== undefined && entry.type === 'item' ? entry.item.row : undefined;
  }

  /** Every row currently in the browser. */
  getRows(): readonly ConfigRow[] {
    return this.rows;
  }

  get focused(): boolean {
    return this._focused;
  }

  set focused(value: boolean) {
    this._focused = value;
    this.searchInput.focused = value;
  }

  private rebuild(): void {
    this.groups = buildConfigGroups(this.rows, this.home);
    this.entries = flattenConfigGroups(this.groups);
    this.selectedIndex = firstItemIndex(this.entries);
    this.updateList();
    this.footerText.setText(this.footerLine());
    this.summaryText.setText(this.summaryLine());
  }

  private footerLine(): string {
    return theme.fg(
      'dim',
      `  ${[
        `${keyDisplayText('tui.select.confirm')} open`,
        `${keyDisplayText('app.interrupt')} close`,
        'type to search',
      ].join(' · ')}`
    );
  }

  /** Row counts per source, plus how many the current filter shows. */
  private summaryLine(): string {
    const counts = countRowsByKind(this.rows);
    const parts = [
      counts.settings === 1
        ? '1 namespace'
        : counts.settings > 1
          ? `${counts.settings} namespaces`
          : '',
      counts.skills === 1 ? '1 skill' : counts.skills > 1 ? `${counts.skills} skills` : '',
      counts.themes === 1 ? '1 theme' : counts.themes > 1 ? `${counts.themes} themes` : '',
    ].filter(Boolean);
    const shown = this.entries.filter((entry) => entry.type === 'item').length;
    parts.push(shown === 1 ? '1 shown' : `${shown} shown`);
    return theme.fg('dim', `  ${parts.join(' · ')}`);
  }

  private updateList(): void {
    this.listContainer.clear();
    if (this.entries.length === 0) {
      this.listContainer.addChild(
        new Text(theme.fg('muted', '  No matching configuration resources'), 0, 0)
      );
      return;
    }
    const { start, end } = windowRange(this.selectedIndex, this.entries.length, this.maxVisible);
    for (let index = start; index < end; index += 1) {
      const entry = this.entries[index]!;
      if (entry.type === 'group') {
        this.listContainer.addChild(
          new Text(`  ${theme.fg('accent', theme.bold(entry.group.label))}`, 0, 0)
        );
      } else if (entry.type === 'subgroup') {
        this.listContainer.addChild(
          new Text(
            `    ${theme.fg('muted', (entry as { subgroup: { label: string } }).subgroup.label)}`,
            0,
            0
          )
        );
      } else {
        const item = entry as { item: { displayName: string; row: { description?: string } } };
        const isSelected = index === this.selectedIndex;
        const cursor = isSelected ? theme.fg('accent', '→ ') : '  ';
        const name = isSelected ? theme.fg('accent', item.item.displayName) : item.item.displayName;
        const description =
          item.item.row.description === undefined
            ? ''
            : theme.fg('muted', `  ${item.item.row.description}`);
        this.listContainer.addChild(new Text(`${cursor}    ${name}${description}`, 0, 0));
      }
    }
    if (start > 0 || end < this.entries.length) {
      const total = this.entries.filter((entry) => entry.type === 'item').length;
      const ordinal = this.entries
        .slice(0, this.selectedIndex + 1)
        .filter((entry) => entry.type === 'item').length;
      this.listContainer.addChild(new Text(theme.fg('dim', `  (${ordinal}/${total})`), 0, 0));
    }
  }

  private refresh(): void {
    const anchor = selectedItemKey(this.entries, this.selectedIndex);
    this.entries = filterConfigEntries(
      flattenConfigGroups(this.groups),
      this.searchInput.getValue()
    );
    this.selectedIndex = indexOfItemKey(this.entries, anchor);
    this.updateList();
    this.footerText.setText(this.footerLine());
    this.summaryText.setText(this.summaryLine());
  }

  handleInput(data: string): void {
    const kb = getAppKeybindings();
    if (this.handleNavigation(data, kb)) return;
    if (kb.matches(data, 'tui.select.confirm')) {
      const row = this.selectedRow();
      if (row !== undefined) this.options.onSelect(row);
      return;
    }
    this.handleActionKeys(data, kb);
  }

  private handleNavigation(data: string, kb: ReturnType<typeof getAppKeybindings>): boolean {
    if (kb.matches(data, 'tui.select.up') || kb.matches(data, 'tui.select.down')) {
      const delta = kb.matches(data, 'tui.select.up') ? -1 : 1;
      this.selectedIndex = nextItemIndex(this.entries, this.selectedIndex, delta);
      this.updateList();
      return true;
    }
    const pageIndex = getSelectPageIndex(
      kb,
      data,
      this.selectedIndex,
      this.entries.length,
      this.maxVisible
    );
    if (pageIndex !== undefined) {
      const target = nearestItemIndex(this.entries, pageIndex);
      if (target >= 0) this.selectedIndex = target;
      this.updateList();
      return true;
    }
    return false;
  }

  private handleActionKeys(data: string, kb: ReturnType<typeof getAppKeybindings>): void {
    // Escape is `app.interrupt` here, exactly like the other pickers: it clears
    // an active search before it closes the panel.
    if (kb.matches(data, 'app.interrupt')) {
      if (this.searchInput.getValue() !== '') {
        this.searchInput.setValue('');
        this.refresh();
        return;
      }
      this.options.onCancel();
      return;
    }
    // Ctrl+C is bound to both `app.clear` and `tui.select.cancel`; exit the
    // panel stack with it, exactly like the ported selector did.
    if (kb.matches(data, 'app.clear')) {
      (this.options.onExit ?? this.options.onCancel)();
      return;
    }
    if (kb.matches(data, 'tui.select.cancel')) {
      this.options.onCancel();
      return;
    }
    this.searchInput.handleInput(data);
    this.refresh();
  }

  /** Row budget the overlay leaves the list at a given terminal height. */
  static maxVisibleForRows(rows: number): number {
    return Math.max(3, rows - LIST_CHROME);
  }
}
