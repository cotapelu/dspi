import type { SettingsSelectorOptions, SettingRow } from './settings-items-types.ts';
import { STORED_THINKING } from './settings-items-catalog.ts';

/** Thinking / Changelog settings rows. */
export function ThinkingChangelogRows(options: SettingsSelectorOptions): SettingRow[] {
  return [
    // ── Thinking / Changelog ──
    ['thinkingLevel', 'Reasoning level', STORED_THINKING, 'thinking', 'info'],
    [
      'hideThinkingBlock',
      'Hide thinking block',
      'Collapse reasoning blocks by default',
      'thinking',
      'toggle',
      options.hideThinkingBlock ?? false,
    ],
    [
      'modelThinkingLevels',
      'Per-model thinking levels',
      'Per-model reasoning effort overrides',
      'thinking',
      'info',
    ],
    [
      'collapseChangelog',
      'Collapse changelog',
      'Stored only — changelog opens via /changelog only',
      'changelog',
      'info',
    ],
  ];
}
