/**
 * Build the settings item list for the settings selector panel.
 *
 * Items are grouped by category and rendered by `SettingsSelectorComponent`.
 * Values come from launch options; items marked `info` are read-only hints.
 * The catalog is a data table mapped to `SettingsItem`s so adding a
 * preference is one row, not one object literal.
 *
 * Split into per-category modules to stay within lint size limits:
 *   settings-items-general.ts   — General rows
 *   settings-items-appearance.ts — Appearance rows
 *   settings-items-keybindings.ts — Keybindings/Extensions/About rows
 *   settings-items-model.ts — Model rows
 *   settings-items-images.ts — Images rows
 *   settings-items-skills.ts — Skills/Steering rows
 *   settings-items-transport.ts — Transport rows
 *   settings-items-thinking.ts — Thinking/Changelog rows
 *   settings-items-editor.ts — Editor rows
 *   settings-items-terminal.ts — Terminal rows
 *   settings-items-catalog.ts — Shared catalog constants
 */

import type { SettingsSelectorOptions } from './settings-items-types.ts';
import type { SettingsItem } from './settings-types.ts';

import { GeneralRows } from './settings-items-general.ts';
import { AppearanceRows } from './settings-items-appearance.ts';
import { KeybindingsExtensionsAboutRows } from './settings-items-keybindings.ts';
import { ModelRows } from './settings-items-model.ts';
import { ImagesRows } from './settings-items-images.ts';
import { SkillsSteeringRows } from './settings-items-skills.ts';
import { TransportRows } from './settings-items-transport.ts';
import { ThinkingChangelogRows } from './settings-items-thinking.ts';
import { EditorRows } from './settings-items-editor.ts';
import { TerminalRows } from './settings-items-terminal.ts';

export {
  YES_NO,
  THEME_OPTIONS,
  MERMAID_OPTIONS,
  AUTO_COMPACT_DESC,
  STORED_MODEL,
  STORED_THINKING,
} from './settings-items-catalog.ts';
export {
  GeneralRows,
  AppearanceRows,
  KeybindingsExtensionsAboutRows,
  ModelRows,
  ImagesRows,
  SkillsSteeringRows,
  TransportRows,
  ThinkingChangelogRows,
  EditorRows,
  TerminalRows,
};
export type { SettingRow } from './settings-items-types.ts';
export type { SettingsSelectorOptions } from './settings-items-types.ts';
export type { SettingsItem } from './settings-types.ts';

export function settingRows(options: SettingsSelectorOptions): SettingsItem[] {
  return [
    ...GeneralRows(options),
    ...AppearanceRows(options),
    ...KeybindingsExtensionsAboutRows(options),
    ...ModelRows(),
    ...ImagesRows(options),
    ...SkillsSteeringRows(),
    ...TransportRows(),
    ...ThinkingChangelogRows(options),
    ...EditorRows(options),
    ...TerminalRows(options),
  ].map((row): SettingsItem => ({
    key: row[0],
    label: row[1],
    description: row[2],
    category: row[3],
    type: row[4],
    value: row[5],
    options: row[6],
  }));
}

export const initializeItems = settingRows;
