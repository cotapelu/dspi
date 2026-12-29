/**
 * The resume-session header line and the age formatter, split out of
 * ./session-selector.ts. Pure view logic: no Runtime, no filesystem.
 */

import { truncateToWidth, visibleWidth } from '@earendil-works/pi-tui';
import { theme } from './theme.ts';
import { keyHint } from './keybinding-hints.ts';
import type {
  SessionScope,
  SessionSortMode,
  SessionNameFilter,
} from './components/session-selector-search.ts';

// Constants for magic numbers in formatAge
const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const MS_PER_DAY = 86_400_000;
const DAYS_PER_WEEK = 7;
const DAYS_PER_MONTH = 30;
const DAYS_PER_YEAR = 365;

export function formatAge(modified: number): string {
  const now = Date.now();
  const diffMs = Math.max(0, now - modified);
  const mins = Math.floor(diffMs / MS_PER_MINUTE);
  const hours = Math.floor(mins / MINUTES_PER_HOUR);
  const days = Math.floor(diffMs / MS_PER_DAY);
  if (mins < 1) return 'now';
  if (mins < MINUTES_PER_HOUR) return `${mins}m`;
  if (hours < 24) return `${hours}h`;
  if (days < DAYS_PER_WEEK) return `${days}d`;
  if (days < DAYS_PER_MONTH) return `${Math.floor(days / DAYS_PER_WEEK)}w`;
  if (days < DAYS_PER_YEAR) return `${Math.floor(days / DAYS_PER_MONTH)}mo`;
  return `${Math.floor(days / DAYS_PER_YEAR)}y`;
}

/** Header line: title, scope, sort, name filter, and path toggle. */
export class SessionSelectorHeader {
  private scope: SessionScope;
  private sortMode: SessionSortMode;
  private nameFilter: SessionNameFilter;
  private showPath: boolean;
  private requestRender: () => void;
  loading = false;
  progress: { loaded: number; total: number } | undefined;
  status: { type: 'error' | 'info'; message: string } | undefined;
  private statusTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    scope: SessionScope,
    sortMode: SessionSortMode,
    nameFilter: SessionNameFilter,
    showPath: boolean,
    requestRender: () => void
  ) {
    this.scope = scope;
    this.sortMode = sortMode;
    this.nameFilter = nameFilter;
    this.showPath = showPath;
    this.requestRender = requestRender;
  }

  setScope(scope: SessionScope): void {
    this.scope = scope;
  }
  setSortMode(mode: SessionSortMode): void {
    this.sortMode = mode;
  }
  setNameFilter(filter: SessionNameFilter): void {
    this.nameFilter = filter;
  }
  setShowPath(show: boolean): void {
    this.showPath = show;
  }
  setLoading(loading: boolean): void {
    this.loading = loading;
    this.progress = undefined;
  }
  setProgress(loaded: number, total: number): void {
    this.progress = { loaded, total };
  }
  setStatus(
    status: { type: 'error' | 'info'; message: string } | undefined,
    autoHideMs?: number
  ): void {
    this.clearTimer();
    this.status = status;
    if (status !== undefined && autoHideMs !== undefined) {
      this.statusTimer = setTimeout(() => {
        this.status = undefined;
        this.requestRender();
      }, autoHideMs);
    }
  }
  private clearTimer(): void {
    if (this.statusTimer !== undefined) clearTimeout(this.statusTimer);
    this.statusTimer = undefined;
  }
  dispose(): void {
    this.clearTimer();
  }

  invalidate(): void {}

  render(width: number): readonly string[] {
    const title = theme.bold(
      this.scope === 'current' ? 'Resume Session (Current Folder)' : 'Resume Session (All)'
    );
    const sortLabel =
      this.sortMode === 'threaded' ? 'Threaded' : this.sortMode === 'recent' ? 'Recent' : 'Fuzzy';
    const sortText = `${theme.fg('muted', 'Sort: ')}${theme.fg('accent', sortLabel)}`;
    const nameLabel = this.nameFilter === 'all' ? 'All' : 'Named';
    const nameText = `${theme.fg('muted', 'Name: ')}${theme.fg('accent', nameLabel)}`;

    let scopeText: string;
    if (this.loading) {
      const progressText = this.progress ? `${this.progress.loaded}/${this.progress.total}` : '…';
      scopeText = `${theme.fg('muted', '○ Current Folder | ')}${theme.fg('accent', `Loading ${progressText}`)}`;
    } else if (this.scope === 'current') {
      scopeText = `${theme.fg('accent', '◉ Current Folder')}${theme.fg('muted', ' | ○ All')}`;
    } else {
      scopeText = `${theme.fg('muted', '○ Current Folder | ')}${theme.fg('accent', '◉ All')}`;
    }

    const rightText = truncateToWidth(`${scopeText}  ${nameText}  ${sortText}`, width, '');
    const availableLeft = Math.max(0, width - visibleWidth(rightText) - 1);
    const left = truncateToWidth(title, availableLeft, '');
    const spacing = Math.max(0, width - visibleWidth(left) - visibleWidth(rightText));

    let hint1: string;
    let hint2: string;
    const sep = theme.fg('muted', ' · ');
    if (this.status !== undefined) {
      const color = this.status.type === 'error' ? 'error' : 'accent';
      hint1 = theme.fg(color, truncateToWidth(this.status.message, width, '…'));
      hint2 = '';
    } else {
      const pathState = this.showPath ? '(on)' : '(off)';
      hint1 =
        keyHint('tui.input.tab', 'scope') + sep + theme.fg('muted', 'type to search · re:pattern');
      hint2 = [
        keyHint('app.session.toggleSort', 'sort'),
        keyHint('app.session.toggleNamedFilter', 'named'),
        keyHint('app.session.togglePath', `path ${pathState}`),
      ].join(sep);
    }
    return [
      `${left}${' '.repeat(spacing)}${rightText}`,
      truncateToWidth(hint1, width, '…'),
      truncateToWidth(hint2, width, '…'),
    ];
  }
}
