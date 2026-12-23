/**
 * Settings categories and item types for the settings selector panel.
 *
 * The first five are the original dspi tabs (General, Appearance,
 * Keybindings, Extensions, About); the rest carry the wider pi-coding-agent
 * preference surface. Keeping the originals first preserves the tab order
 * (and therefore the key sequences) the existing tests rely on.
 */

export type SettingsCategory =
  | 'general'
  | 'appearance'
  | 'keybindings'
  | 'extensions'
  | 'about'
  | 'model'
  | 'images'
  | 'skills'
  | 'steering'
  | 'transport'
  | 'thinking'
  | 'changelog'
  | 'editor'
  | 'terminal';

/** Value a settings item can hold: boolean toggle, string option, or number. */
export type SettingsValue = boolean | string | number;

/** One selectable option rendered for a `select`-type setting. */
export interface SettingsOption {
  value: SettingsValue;
  label: string;
}

interface SettingsItem {
  key: string;
  label: string;
  description: string;
  category: SettingsCategory;
  type: 'toggle' | 'select' | 'text' | 'info';
  value?: SettingsValue;
  options?: SettingsOption[];
  onChange?: (value: SettingsValue) => void;
}

export { SettingsItem };

export const SETTINGS_CATEGORIES: { key: SettingsCategory; label: string }[] = [
  { key: 'general', label: 'General' },
  { key: 'appearance', label: 'Appearance' },
  { key: 'keybindings', label: 'Keybindings' },
  { key: 'extensions', label: 'Extensions' },
  { key: 'about', label: 'About' },
  { key: 'model', label: 'Model' },
  { key: 'images', label: 'Images' },
  { key: 'skills', label: 'Skills' },
  { key: 'steering', label: 'Steering' },
  { key: 'transport', label: 'Transport' },
  { key: 'thinking', label: 'Reasoning' },
  { key: 'changelog', label: 'Changelog' },
  { key: 'editor', label: 'Editor' },
  { key: 'terminal', label: 'Terminal' },
];
