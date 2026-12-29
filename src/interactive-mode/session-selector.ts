/**
 * Session Selector Component (DSH-native)
 *
 * A resume/archive picker over the DSH session registry. Unlike
 * pi-coding-agent's file-path-based selector, DSH sessions are addressed by id
 * and managed through `Runtime.sessions()` / `Runtime.manageSession()`, so this
 * component is driven by the Runtime rather than by the filesystem.
 *
 * Features: threaded tree, fuzzy search (tokens + `re:` regex + `"phrase"`),
 * scope toggle (all folders / current folder), sort toggle (threaded / recent /
 * relevance), named-only filter, current-session and pinned markers, and age /
 * message-count metadata.
 */

import {
  Container,
  Input,
  Spacer,
  Text,
  truncateToWidth,
  visibleWidth,
} from '@earendil-works/pi-tui';
import { theme } from './theme.ts';
import { DynamicBorder } from './components/dynamic-border.ts';
import { getAppKeybindings, KeybindingsManager } from './keybindings.ts';
import { keyText } from './keybinding-hints.ts';
import { FILTER_DEBOUNCE_MS, SESSION_STATUS_DELAY_MS } from '../utils/constants.ts';
import {
  matchSession,
  parseSearchQuery,
  type SessionRecord,
  type SessionScope,
  type SessionSortMode,
  type SessionNameFilter,
} from './components/session-selector-search.ts';
import { formatAge, SessionSelectorHeader } from './session-selector-header.ts';

export interface SessionSelectorCallbacks {
  onSelect(sessionId: string): void | Promise<void>;
  onCancel(): void;
  onToggleScope?(scope: SessionScope): void;
  onToggleSort?(mode: SessionSortMode): void;
  onToggleNamedFilter?(filter: SessionNameFilter): void;
  onTogglePath?(show: boolean): void;
  onDelete?(sessionId: string): void | Promise<void>;
  onDeleteMultiple?(sessionIds: string[]): void | Promise<void>;
  onRename?(sessionId: string): void;
  requestRender(): void;
}

export interface SessionSelectorOptions extends SessionSelectorCallbacks {
  keybindings?: KeybindingsManager;
  currentSessionId?: string;
  currentDirectory?: string;
  canDelete?: boolean;
  canRename?: boolean;
  canMultiDelete?: boolean;
}

/**
 * Directory shortening for the list, shared with the footer/status rows.
 *
 * This was a private copy that read `$HOME` directly instead of
 * `os.homedir()`, so it disagreed with the footer on the few platforms where
 * the two differ. Re-exporting the shared helper keeps one behaviour and
 * preserves this module's public `shortenHome` name for existing callers.
 */
export { shortenHome } from './ui-helpers.ts';
import { shortenHome } from './ui-helpers.ts';

const MAX_VISIBLE = 10;

/**
 * The selector. Sessions are pushed in with `setSessions`; selection returns a
 * session **id** through `onSelect`.
 */
export class SessionSelector extends Container {
  readonly capturesViewportInput = true;

  private readonly searchInput = new Input();
  private readonly listContainer = new Container();
  private readonly header: SessionSelectorHeader;
  private readonly callbacks: SessionSelectorCallbacks;
  private readonly keybindings: KeybindingsManager;
  private readonly currentSessionId: string | undefined;
  private readonly currentDirectory: string | undefined;
  private readonly canDelete: boolean;
  private readonly canRename: boolean;
  private readonly canMultiDelete: boolean;

  private sessions: SessionRecord[] = [];
  private selectedSet = new Set<string>();
  private filtered: SessionRecord[] = [];
  private selectedIndex = 0;
  private scope: SessionScope = 'all';
  private sortMode: SessionSortMode = 'threaded';
  private nameFilter: SessionNameFilter = 'all';
  private showPath = false;
  private _focused = false;
  private renderWidth = 0;
  /**
   * Debounce timer for the search filter. Typing fast would otherwise rebuild
   * the filtered list (and re-render the whole panel) on every keystroke; a
   * short delay coalesces bursts while still feeling instant.
   */
  private filterTimer: ReturnType<typeof setTimeout> | undefined;

  get focused(): boolean {
    return this._focused;
  }
  set focused(value: boolean) {
    this._focused = value;
    this.searchInput.focused = value;
  }

  /** Current terminal width, minus the dock padding, used for label fitting. */
  private widthForLabel(overhead: number): number {
    const columns = this.renderWidth > 0 ? this.renderWidth : (process.stdout.columns ?? 80);
    return Math.max(10, columns - 2 - overhead);
  }

  render(width: number): readonly string[] {
    // Rebuild the list when the terminal width changes so labels are fitted to
    // the actual render width instead of the (possibly stale) process columns.
    if (width !== this.renderWidth) {
      this.renderWidth = width;
      this.renderList();
    }
    return super.render(width);
  }

  constructor(options: SessionSelectorOptions) {
    super();
    this.callbacks = options;
    this.keybindings = options.keybindings ?? KeybindingsManager.create();
    this.currentSessionId = options.currentSessionId;
    this.currentDirectory = options.currentDirectory;
    this.canDelete = options.canDelete ?? true;
    this.canRename = options.canRename ?? true;
    this.canMultiDelete = options.canMultiDelete ?? true;
    this.header = new SessionSelectorHeader(
      this.scope,
      this.sortMode,
      this.nameFilter,
      this.showPath,
      () => this.callbacks.requestRender()
    );

    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorder((s) => theme.fg('accent', s)));
    this.addChild(new Spacer(1));
    this.addChild(this.header);
    this.addChild(new Spacer(1));
    this.addChild(this.searchInput);
    this.addChild(new Spacer(1));
    this.addChild(this.listContainer);
    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorder((s) => theme.fg('accent', s)));

    this.filter('');
  }

  /** Replace the session list and re-render. */
  setSessions(sessions: SessionRecord[]): void {
    const selectedId = this.sessions[this.selectedIndex]?.id;
    this.sessions = sessions;
    this.header.setLoading(false);
    this.filter(this.searchInput.getValue());
    if (selectedId !== undefined) {
      const index = this.filtered.findIndex((session) => session.id === selectedId);
      if (index >= 0) this.selectedIndex = index;
    }
    this.callbacks.requestRender();
  }

  setLoading(): void {
    this.header.setLoading(true);
    this.renderList();
    this.callbacks.requestRender();
  }

  setStatus(status: { type: 'error' | 'info'; message: string }, autoHideMs?: number): void {
    this.header.setStatus(status, autoHideMs);
    this.callbacks.requestRender();
  }

  private filter(query: string): void {
    let list = this.sessions.filter((session) => !session.archived);
    if (this.scope === 'current' && this.currentDirectory !== undefined)
      list = list.filter((session) => session.directory === this.currentDirectory);
    if (this.nameFilter === 'named') list = list.filter((session) => session.title.trim() !== '');

    if (query.trim() !== '') {
      // The footer advertises `re:pattern` and `"quoted phrase"`; both are
      // implemented by the shared search module. The selector used to run its
      // own substring match, so the advertised regex mode never matched
      // anything and multi-word phrases lost their spaces.
      const parsed = parseSearchQuery(query);
      const scored = list
        .map((session) => ({ session, score: matchSession(session, parsed) }))
        .filter((entry) => entry.score.matches);
      if (this.sortMode === 'recent') list = scored.map((entry) => entry.session);
      else
        // Tier scores rank name matches above id/directory above fuzzy, so a
        // lower score is the better row (an ascending sort, not descending).
        list = scored
          .sort((a, b) => a.score.score - b.score.score || b.session.modified - a.session.modified)
          .map((entry) => entry.session);
    } else if (this.sortMode === 'recent') list = [...list].sort((a, b) => b.modified - a.modified);

    this.filtered = list;
    this.selectedIndex = Math.min(this.selectedIndex, Math.max(0, this.filtered.length - 1));
    this.renderList();
  }

  private renderList(): void {
    this.listContainer.clear();
    if (this.filtered.length === 0) {
      const message =
        this.scope === 'current'
          ? `  No sessions in this folder. Press ${keyText('tui.input.tab')} to view all.`
          : '  No sessions match';
      this.listContainer.addChild(new Text(theme.fg('muted', message), 0, 0));
      return;
    }

    const { startIndex, endIndex } = this.visibleRange();
    for (let index = startIndex; index < endIndex; index++) {
      const session = this.filtered[index];
      if (session === undefined) continue;
      this.listContainer.addChild(new Text(this.renderRow(session, index), 0, 0));
    }

    if (startIndex > 0 || endIndex < this.filtered.length)
      this.listContainer.addChild(
        new Text(theme.fg('muted', `  (${this.selectedIndex + 1}/${this.filtered.length})`), 0, 0)
      );
  }

  private visibleRange(): { startIndex: number; endIndex: number } {
    const startIndex = Math.max(
      0,
      Math.min(this.selectedIndex - Math.floor(MAX_VISIBLE / 2), this.filtered.length - MAX_VISIBLE)
    );
    return { startIndex, endIndex: Math.min(startIndex + MAX_VISIBLE, this.filtered.length) };
  }

  private renderRow(session: SessionRecord, index: number): string {
    const isSelected = index === this.selectedIndex;
    const isCurrent = session.id === this.currentSessionId;
    const pinned = session.pinned;
    const isMultiSelected = this.selectedSet.has(session.id);

    const cursor = isSelected ? theme.fg('accent', '› ') : '  ';
    const marker = isCurrent
      ? theme.fg('accent', '✓ ')
      : pinned
        ? theme.fg('warning', '★ ')
        : isMultiSelected
          ? theme.fg('accent', '✓ ')
          : '  ';
    const label = session.title.trim() === '' ? session.id : session.title;
    const rightPart = this.rowRightPart(session, isCurrent, pinned, isMultiSelected);

    const availableForLabel = Math.max(
      10,
      this.widthForLabel(visibleWidth(cursor) + visibleWidth(marker) + visibleWidth(rightPart) + 2)
    );
    const truncatedLabel = truncateToWidth(label, availableForLabel, '…');
    const styledLabel = isSelected ? theme.bold(truncatedLabel) : truncatedLabel;

    const left = `${cursor}${marker}${styledLabel}`;
    const spacing = Math.max(
      1,
      this.widthForLabel(0) - visibleWidth(left) - visibleWidth(rightPart)
    );
    return `${left}${' '.repeat(spacing)}${theme.fg('dim', rightPart)}`;
  }

  private rowRightPart(
    session: SessionRecord,
    isCurrent: boolean,
    pinned: boolean | undefined,
    isMultiSelected: boolean
  ): string {
    const rightParts: string[] = [];
    if (isCurrent) rightParts.push(theme.fg('accent', 'current'));
    if (pinned) rightParts.push(theme.fg('warning', 'pinned'));
    if (isMultiSelected) rightParts.push(theme.fg('accent', 'selected'));
    if (this.showPath) rightParts.push(shortenHome(session.directory));
    rightParts.push(`${session.messageCount} msg`);
    rightParts.push(formatAge(session.modified));
    return rightParts.join(theme.fg('dim', ' · '));
  }

  dispose(): void {
    if (this.filterTimer !== undefined) {
      clearTimeout(this.filterTimer);
      this.filterTimer = undefined;
    }
    this.header.dispose();
  }

  handleInput(data: string): void {
    const kb = getAppKeybindings();
    if (this.handleToggleKeys(data, kb)) return;
    if (this.handleSelectionKeys(data, kb)) return;
    this.handleSearchInput(data);
  }

  private refilter(): void {
    this.filter(this.searchInput.getValue());
    this.callbacks.requestRender();
  }

  /** Scope / sort / named-filter / path toggles; true when the key was consumed. */
  private handleToggleKeys(data: string, kb: KeybindingsManager): boolean {
    if (kb.matches(data, 'tui.input.tab')) {
      const next = this.scope === 'all' ? 'current' : 'all';
      this.scope = next;
      this.header.setScope(next);
      this.callbacks.onToggleScope?.(next);
      this.refilter();
      return true;
    }
    if (kb.matches(data, 'app.session.toggleSort')) {
      const next =
        this.sortMode === 'threaded'
          ? 'recent'
          : this.sortMode === 'recent'
            ? 'relevance'
            : 'threaded';
      this.sortMode = next;
      this.header.setSortMode(next);
      this.callbacks.onToggleSort?.(next);
      this.refilter();
      return true;
    }
    if (kb.matches(data, 'app.session.toggleNamedFilter')) {
      const next = this.nameFilter === 'all' ? 'named' : 'all';
      this.nameFilter = next;
      this.header.setNameFilter(next);
      this.callbacks.onToggleNamedFilter?.(next);
      this.refilter();
      return true;
    }
    if (kb.matches(data, 'app.session.togglePath')) {
      this.showPath = !this.showPath;
      this.header.setShowPath(this.showPath);
      this.callbacks.onTogglePath?.(this.showPath);
      this.renderList();
      this.callbacks.requestRender();
      return true;
    }
    return false;
  }

  /** Delete / multi-select / rename / navigation / confirm / cancel keys. */
  private handleSelectionKeys(data: string, kb: KeybindingsManager): boolean {
    if (this.canDelete && kb.matches(data, 'app.session.delete')) {
      this.deleteSelected();
      return true;
    }
    if (data === ' ' && this.canMultiDelete) {
      this.toggleMultiSelect();
      return true;
    }
    if (this.canMultiDelete && kb.matches(data, 'app.session.deleteMultiple')) {
      this.deleteMultiple();
      return true;
    }
    if (this.canRename && kb.matches(data, 'app.session.rename')) {
      const selected = this.filtered[this.selectedIndex];
      if (selected !== undefined) this.callbacks.onRename?.(selected.id);
      return true;
    }
    if (this.moveSelection(data)) return true;
    if (kb.matches(data, 'tui.select.confirm')) {
      const selected = this.filtered[this.selectedIndex];
      if (selected !== undefined) void this.callbacks.onSelect(selected.id);
      return true;
    }
    if (kb.matches(data, 'tui.select.cancel')) {
      this.callbacks.onCancel();
      return true;
    }
    return false;
  }

  private moveSelection(data: string): boolean {
    const kb = getAppKeybindings();
    let next = this.selectedIndex;
    if (kb.matches(data, 'tui.select.up')) next = Math.max(0, this.selectedIndex - 1);
    else if (kb.matches(data, 'tui.select.down'))
      next = Math.min(this.filtered.length - 1, this.selectedIndex + 1);
    else if (kb.matches(data, 'tui.select.pageUp'))
      next = Math.max(0, this.selectedIndex - MAX_VISIBLE);
    else if (kb.matches(data, 'tui.select.pageDown'))
      next = Math.min(this.filtered.length - 1, this.selectedIndex + MAX_VISIBLE);
    else return false;
    this.selectedIndex = next;
    this.renderList();
    this.callbacks.requestRender();
    return true;
  }

  private deleteSelected(): void {
    const selected = this.filtered[this.selectedIndex];
    if (selected === undefined) return;
    if (selected.id !== this.currentSessionId) void this.callbacks.onDelete?.(selected.id);
    else
      this.setStatus(
        { type: 'error', message: 'Cannot archive the current session' },
        SESSION_STATUS_DELAY_MS
      );
  }

  private toggleMultiSelect(): void {
    const selected = this.filtered[this.selectedIndex];
    if (selected === undefined || selected.id === this.currentSessionId) return;
    if (this.selectedSet.has(selected.id)) this.selectedSet.delete(selected.id);
    else this.selectedSet.add(selected.id);
    this.renderList();
  }

  private deleteMultiple(): void {
    if (this.selectedSet.size === 0) {
      this.setStatus(
        { type: 'error', message: 'No sessions selected. Use Space to select multiple.' },
        SESSION_STATUS_DELAY_MS
      );
      return;
    }
    const ids = Array.from(this.selectedSet);
    void this.callbacks.onDeleteMultiple?.(ids);
    this.selectedSet.clear();
  }

  private handleSearchInput(data: string): void {
    this.searchInput.handleInput(data);
    // Coalesce rapid keystrokes: rebuild the filtered list at most every 80 ms.
    // The input itself renders immediately so the typed text stays responsive.
    this.callbacks.requestRender();
    if (this.filterTimer !== undefined) clearTimeout(this.filterTimer);
    this.filterTimer = setTimeout(() => {
      this.filterTimer = undefined;
      this.filter(this.searchInput.getValue());
      this.callbacks.requestRender();
    }, FILTER_DEBOUNCE_MS);
  }
}

export { SessionSelectorHeader, formatAge };
