import type { SettingsSelectorOptions, SettingRow } from './settings-items-types.ts';
import { packageVersion } from './utils/version.ts';

/** Keybindings, extensions, and about rows. */
export function KeybindingsExtensionsAboutRows(options: SettingsSelectorOptions): SettingRow[] {
  return [
    // ── Keybindings / Extensions / About ──
    [
      'keybindings',
      'Configure keybindings',
      'Open keybindings configuration file',
      'keybindings',
      'info',
    ],
    [
      'extensions',
      'Manage extensions',
      'View and configure installed extensions',
      'extensions',
      'info',
    ],
    [
      'version',
      'Version',
      'dspi version information',
      'about',
      'info',
      options.version ?? packageVersion(),
    ],
    ['github', 'GitHub repository', 'Open dspi on GitHub', 'about', 'info'],
    ['license', 'License', 'MIT License', 'about', 'info'],
  ];
}
