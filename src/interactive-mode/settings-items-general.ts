import type { SettingsSelectorOptions, SettingRow } from './settings-items-types.ts';
import { AUTO_COMPACT_DESC } from './settings-items-catalog.ts';

/** General settings rows. */
export function GeneralRows(options: SettingsSelectorOptions): SettingRow[] {
  return [
    // ── General ──
    ['autoCompact', 'Auto-compact context', AUTO_COMPACT_DESC, 'general', 'info'],
    [
      'confirmExit',
      'Confirm on exit',
      'Ask for confirmation when pressing Ctrl+D or an idle Ctrl+C',
      'general',
      'toggle',
      options.confirmExit ?? false,
    ],
  ];
}
