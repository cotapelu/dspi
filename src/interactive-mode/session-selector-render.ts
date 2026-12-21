/**
 * Rendering helpers for SessionSelectorComponent.
 */

import {
  Text,
  truncateToWidth,
  visibleWidth,
} from '@earendil-works/pi-tui';
import { theme } from './theme.ts';
import { keyText } from './keybinding-hints.ts';
import { shortenHome } from './ui-helpers.ts';
import type { SessionRecord } from './components/session-selector-search.ts';

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const MS_PER_DAY = 86_400_000;
const DAYS_PER_WEEK = 7;
const DAYS_PER_MONTH = 30;
const DAYS_PER_YEAR = 365;
const MAX_VISIBLE = 10;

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

export function renderList(
  listContainer: { clear(): void; addChild(child: unknown): void },
  filtered: SessionRecord[],
  selectedIndex: number,
  currentSessionId: string | undefined,
  showPath: boolean,
  scope: 'all' | 'current',
  widthForLabel: (overhead: number) => number
): void {
  listContainer.clear();
  if (filtered.length === 0) {
    const message =
      scope === 'current'
        ? `  No sessions in this folder. Press ${keyText('tui.input.tab')} to view all.`
        : '  No sessions match';
    listContainer.addChild(new Text(theme.fg('muted', message), 0, 0));
    return;
  }

  const startIndex = Math.max(
    0,
    Math.min(selectedIndex - Math.floor(MAX_VISIBLE / 2), filtered.length - MAX_VISIBLE)
  );
  const endIndex = Math.min(startIndex + MAX_VISIBLE, filtered.length);

  for (let index = startIndex; index < endIndex; index++) {
    const session = filtered[index];
    if (session === undefined) continue;
    listContainer.addChild(
      renderSessionRow(session, index, selectedIndex, currentSessionId, showPath, widthForLabel)
    );
  }

  if (startIndex > 0 || endIndex < filtered.length) {
    listContainer.addChild(
      new Text(theme.fg('muted', `  (${selectedIndex + 1}/${filtered.length})`), 0, 0)
    );
  }
}

function renderSessionRow(
  session: SessionRecord,
  index: number,
  selectedIndex: number,
  currentSessionId: string | undefined,
  showPath: boolean,
  widthForLabel: (overhead: number) => number
): Text {
  const isSelected = index === selectedIndex;
  const isCurrent = session.id === currentSessionId;
  const pinned = session.pinned;

  const cursor = isSelected ? theme.fg('accent', '› ') : '  ';
  const marker = isCurrent
    ? theme.fg('accent', '✓ ')
    : pinned
      ? theme.fg('warning', '★ ')
      : '  ';
  const label = session.title.trim() === '' ? session.id : session.title;

  const rightParts: string[] = [];
  if (isCurrent) rightParts.push(theme.fg('accent', 'current'));
  if (pinned) rightParts.push(theme.fg('warning', 'pinned'));
  if (showPath) rightParts.push(shortenHome(session.directory));
  rightParts.push(`${session.messageCount} msg`);
  rightParts.push(formatAge(session.modified));
  const rightPart = rightParts.join(theme.fg('dim', ' · '));

  const availableForLabel = Math.max(
    10,
    widthForLabel(
      visibleWidth(cursor) + visibleWidth(marker) + visibleWidth(rightPart) + 2
    )
  );
  const truncatedLabel = truncateToWidth(label, availableForLabel, '…');
  const styledLabel = isSelected ? theme.bold(truncatedLabel) : truncatedLabel;

  const left = `${cursor}${marker}${styledLabel}`;
  const leftWidth = visibleWidth(left);
  const spacing = Math.max(1, widthForLabel(0) - leftWidth - visibleWidth(rightPart));
  return new Text(`${left}${' '.repeat(spacing)}${theme.fg('dim', rightPart)}`, 0, 0);
}
