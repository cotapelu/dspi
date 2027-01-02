import type { SettingsOption } from './settings-types.ts';

export const YES_NO: SettingsOption[] = [
  { value: true, label: 'Yes' },
  { value: false, label: 'No' },
];

export const THEME_OPTIONS: SettingsOption[] = [
  { value: 'default', label: 'Default (dark)' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'light1', label: 'Light 1' },
];

export const MERMAID_OPTIONS: SettingsOption[] = [
  { value: 'off', label: 'off' },
  { value: 'final', label: 'final (on completion)' },
  { value: 'streaming', label: 'streaming (live)' },
];

export const AUTO_COMPACT_DESC = 'On when the DSH context policy decides — not a TUI setting';
export const STORED_MODEL =
  'Stored only — the model is picked at launch (--provider/--model or preferences)';
export const STORED_THINKING = 'Stored only — set reasoning per session with /effort';
