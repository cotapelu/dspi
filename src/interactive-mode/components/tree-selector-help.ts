/**
 * Tree help: semantic rows with chunk-aware wrapping.
 */
import { visibleWidth, wrapTextWithAnsi, type Keybindings } from '@earendil-works/pi-tui';
import { theme } from '../theme/theme.ts';
import { formatKeyText } from '../keybinding-hints.ts';
import { getAppKeybindings } from '../keybindings.ts';
export class TreeHelp {
  invalidate(): void {}
  render(width: number): string[] {
    const items = TREE_HELP_ITEMS.map(({ keys, label, labelFirst }) => {
      const text = formatHelpKeys(keys);
      if (!text) return label;
      return labelFirst ? `${label} ${text}` : `${text} ${label}`;
    });
    const availableWidth = Math.max(1, width);
    const indent = '  ';
    const separator = ' · ';
    const lines: string[] = [];
    let currentLine = '';
    for (const item of items) {
      const candidate = currentLine
        ? `${currentLine}${separator}${item}`
        : visibleWidth(`${indent}${item}`) <= availableWidth
          ? `${indent}${item}`
          : item;
      if (!currentLine || visibleWidth(candidate) <= availableWidth) {
        currentLine = candidate;
        continue;
      }
      lines.push(...wrapTextWithAnsi(currentLine.trimEnd(), availableWidth));
      currentLine = visibleWidth(`${indent}${item}`) <= availableWidth ? `${indent}${item}` : item;
    }
    if (currentLine) {
      lines.push(...wrapTextWithAnsi(currentLine.trimEnd(), availableWidth));
    }
    return lines.map((line) => theme.fg('muted', line));
  }
}

const TREE_HELP_ITEMS = [
  { keys: ['tui.select.up', 'tui.select.down'], label: 'move' },
  { keys: ['tui.editor.cursorLeft', 'tui.editor.cursorRight'], label: 'page' },
  { keys: ['app.tree.foldOrUp', 'app.tree.unfoldOrDown'], label: 'branch' },
  { keys: ['app.message.copy'], label: 'copy' },
  { keys: ['app.tree.editLabel'], label: 'label' },
  { keys: ['app.tree.toggleLabelTimestamp'], label: 'label time' },
  {
    keys: [
      'app.tree.filter.default',
      'app.tree.filter.noTools',
      'app.tree.filter.userOnly',
      'app.tree.filter.labeledOnly',
      'app.tree.filter.all',
    ],
    label: 'filters',
    labelFirst: true,
  },
  {
    keys: ['app.tree.filter.cycleForward', 'app.tree.filter.cycleBackward'],
    label: 'cycle',
    labelFirst: true,
  },
];

function formatHelpKeys(keybindings: string[]): string {
  const keys: string[] = [];
  const kb = getAppKeybindings();
  for (const keybinding of keybindings) {
    const key = kb.getKeys(keybinding as keyof Keybindings)[0];
    if (key !== undefined) keys.push(key);
  }
  if (keys.length === 0) return '';
  return formatKeyText(compactRawKeys(keys))
    .replace(/\bpageUp\b/g, 'pgup')
    .replace(/\bpageDown\b/g, 'pgdn')
    .replace(/\bup\b/g, '↑')
    .replace(/\bdown\b/g, '↓')
    .replace(/\bleft\b/g, '←')
    .replace(/\bright\b/g, '→');
}

function compactRawKeys(keys: string[]): string {
  if (keys.length === 1) return keys[0]!;
  const parts = keys.map((key) => {
    const separatorIndex = key.lastIndexOf('+');
    return separatorIndex === -1
      ? { prefix: '', suffix: key }
      : { prefix: key.slice(0, separatorIndex + 1), suffix: key.slice(separatorIndex + 1) };
  });
  const prefix = parts[0]!.prefix;
  return prefix && parts.every((part) => part.prefix === prefix)
    ? `${prefix}${parts.map((part) => part.suffix).join('/')}`
    : keys.join('/');
}

/** Label input component shown when editing a label */
