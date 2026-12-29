import type { SettingsSelectorOptions, SettingRow } from './settings-items-types.ts';

/** Editor settings rows. */
export function EditorRows(options: SettingsSelectorOptions): SettingRow[] {
  return [
    [
      'doubleEscapeAction',
      'Double escape action',
      'Stored only — double-Escape behavior is fixed for now',
      'editor',
      'info',
    ],
    [
      'treeFilterMode',
      'Tree filter mode',
      'Stored only — filter is chosen inside the tree view',
      'editor',
      'info',
    ],
    [
      'showHardwareCursor',
      'Show hardware cursor',
      'Show terminal hardware cursor in editor',
      'editor',
      'toggle',
      options.showHardwareCursor ?? true,
    ],
    [
      'defaultProjectTrust',
      'Default project trust',
      'Stored only — trust is decided per project via /trust',
      'editor',
      'info',
    ],
    [
      'editorPaddingX',
      'Editor padding X',
      'Horizontal padding inside the editor',
      'editor',
      'text',
      options.editorPaddingX ?? 1,
    ],
    ['outputPad', 'Output padding', 'Stored only — output padding is fixed', 'editor', 'info'],
    [
      'autocompleteMaxVisible',
      'Autocomplete max visible',
      'Maximum autocomplete suggestions to show',
      'editor',
      'text',
      options.autocompleteMaxVisible ?? 10,
    ],
  ];
}
