import type { SettingRow } from './settings-items-types.ts';
import { STORED_MODEL, STORED_THINKING } from './settings-items-catalog.ts';

/** Model settings rows. */
export function ModelRows(): SettingRow[] {
  return [
    // ── Model ──
    ['autoCompact', 'Auto-compact context', STORED_MODEL, 'model', 'info'],
    ['defaultModel', 'Default model', STORED_MODEL, 'model', 'info'],
    ['thinkingLevel', 'Reasoning level', STORED_THINKING, 'model', 'info'],
    [
      'modelThinkingLevels',
      'Per-model thinking levels',
      'Configure per-model reasoning effort overrides',
      'model',
      'info',
    ],
  ];
}
