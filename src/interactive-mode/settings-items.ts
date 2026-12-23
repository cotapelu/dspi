/**
 * Build the settings item list for the settings selector panel.
 *
 * Items are grouped by category and rendered by `SettingsSelectorComponent`.
 * Values come from launch options; items marked `info` are read-only hints.
 * The catalog is a data table (`SETTING_ROWS`) mapped to `SettingsItem`s so
 * adding a preference is one row, not one object literal.
 */

import type {
  SettingsCategory,
  SettingsItem,
  SettingsOption,
  SettingsValue,
} from './settings-types.ts';
import { packageVersion } from './utils/version.ts';

export interface SettingsSelectorOptions {
  currentTheme?: string;
  version?: string;
  confirmExit?: boolean;
  mermaidMode?: string;
  autoCompact?: boolean;
  defaultModel?: string;
  thinkingLevel?: string;
  hideThinkingBlock?: boolean;
  modelThinkingLevels?: Record<string, string[]>;
  showImages?: boolean;
  imageWidthCells?: number;
  autoResizeImages?: boolean;
  blockImages?: boolean;
  enableSkillCommands?: boolean;
  steeringMode?: string;
  followUpMode?: string;
  transport?: string;
  sessionShareDestination?: string;
  httpIdleTimeoutMs?: number;
  cacheWarmingMode?: string;
  terminalTheme?: string;
  mermaidRenderingMode?: string;
  collapseChangelog?: boolean;
  doubleEscapeAction?: string;
  treeFilterMode?: string;
  showHardwareCursor?: boolean;
  defaultProjectTrust?: string;
  editorPaddingX?: number;
  outputPad?: number;
  autocompleteMaxVisible?: number;
  quietStartup?: boolean | 'header';
  clearOnShrink?: boolean;
  showTerminalProgress?: boolean;
  tuiMode?: string;
  fullscreenExitOutput?: string;
  fullscreenScrollbar?: string;
  fullscreenCopyOnSelect?: boolean;
  fullscreenWheelScrollLines?: number;
  warnings?: Record<string, boolean>;
  notices?: Record<string, boolean>;
  onToggle?: (key: string, value: boolean) => void;
  onSelect?: (key: string, value: string) => void;
}

/** One catalog row: key, label, description, category, type, default value. */
type SettingRow = [
  key: string,
  label: string,
  description: string,
  category: SettingsCategory,
  type: SettingsItem['type'],
  value?: SettingsValue,
  options?: SettingsOption[],
];

const YES_NO: SettingsOption[] = [
  { value: true, label: 'Yes' },
  { value: false, label: 'No' },
];

const THEME_OPTIONS: SettingsOption[] = [
  { value: 'default', label: 'Default (dark)' },
  { value: 'light', label: 'Light' },
];

const MERMAID_OPTIONS: SettingsOption[] = [
  { value: 'off', label: 'off' },
  { value: 'final', label: 'final (on completion)' },
  { value: 'streaming', label: 'streaming (live)' },
];

const AUTO_COMPACT_DESC = 'On when the DSH context policy decides — not a TUI setting';
const STORED_MODEL =
  'Stored only — the model is picked at launch (--provider/--model or preferences)';
const STORED_THINKING = 'Stored only — set reasoning per session with /effort';

function settingRows(options: SettingsSelectorOptions): SettingRow[] {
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
  ];
}

function GeneralRows(options: SettingsSelectorOptions): SettingRow[] {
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

function AppearanceRows(options: SettingsSelectorOptions): SettingRow[] {
  return [
    // ── Appearance ──
    [
      'theme',
      'Theme',
      'Color theme for the UI',
      'appearance',
      'select',
      options.currentTheme ?? 'default',
      THEME_OPTIONS,
    ],
    [
      'transparentBackground',
      'Background',
      'Set by the active theme — edit its JSON for a transparent background',
      'appearance',
      'info',
    ],
    [
      'mermaidMode',
      'Mermaid diagrams',
      'Render ```mermaid blocks as Unicode diagrams — never, on completion, or live',
      'appearance',
      'select',
      options.mermaidMode ?? 'final',
      MERMAID_OPTIONS,
    ],
    [
      'showLineNumbers',
      'Line numbers in code',
      'Not rendered by the Markdown component — theme and colors only',
      'appearance',
      'info',
    ],
    [
      'showImages',
      'Show images',
      'Display images inline in the terminal',
      'appearance',
      'select',
      options.showImages ?? true,
      YES_NO,
    ],
    [
      'imageWidthCells',
      'Image width (cells)',
      'Width of inline images in terminal cells',
      'appearance',
      'text',
      options.imageWidthCells ?? 40,
    ],
    [
      'autoResizeImages',
      'Auto-resize images',
      'Automatically resize images to fit terminal width',
      'appearance',
      'toggle',
      options.autoResizeImages ?? true,
    ],
    [
      'blockImages',
      'Block images',
      'Block all images from being displayed',
      'appearance',
      'toggle',
      options.blockImages ?? false,
    ],
    ['submenu', 'Settings submenu', 'Open submenu for additional settings', 'appearance', 'info'],
  ];
}

function KeybindingsExtensionsAboutRows(options: SettingsSelectorOptions): SettingRow[] {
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

function ModelRows(): SettingRow[] {
  return [
    // ── Model ──
    ['autoCompact', 'Auto-compact context', AUTO_COMPACT_DESC, 'model', 'info'],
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

function ImagesRows(options: SettingsSelectorOptions): SettingRow[] {
  return [
    // ── Images ──
    [
      'showImages',
      'Show images',
      'Display images inline in the terminal',
      'images',
      'select',
      options.showImages ?? true,
      YES_NO,
    ],
    [
      'imageWidthCells',
      'Image width (cells)',
      'Width of inline images in terminal cells',
      'images',
      'text',
      options.imageWidthCells ?? 40,
    ],
    [
      'autoResizeImages',
      'Auto-resize images',
      'Automatically resize images to fit terminal width',
      'images',
      'toggle',
      options.autoResizeImages ?? true,
    ],
    [
      'blockImages',
      'Block images',
      'Block all images from being displayed',
      'images',
      'toggle',
      options.blockImages ?? false,
    ],
  ];
}

function SkillsSteeringRows(): SettingRow[] {
  return [
    // ── Skills / Steering ──
    [
      'enableSkillCommands',
      'Enable skill commands',
      'Stored only — skills are loaded by DSH; no toggle yet',
      'skills',
      'info',
    ],
    [
      'steeringMode',
      'Steering mode',
      'Stored only — mid-turn steering is not configurable yet',
      'steering',
      'info',
    ],
    [
      'followUpMode',
      'Follow-up mode',
      'Stored only — follow-ups queue after the turn',
      'steering',
      'info',
    ],
  ];
}

function TransportRows(): SettingRow[] {
  return [
    // ── Transport ──
    [
      'transport',
      'Transport',
      'Stored only — transport is chosen by the provider runtime',
      'transport',
      'info',
    ],
    [
      'sessionShareDestination',
      'Session share destination',
      'Stored only — share target is not configurable yet',
      'transport',
      'info',
    ],
    [
      'httpIdleTimeoutMs',
      'HTTP idle timeout (ms)',
      'Stored only — owned by the HTTP transport',
      'transport',
      'info',
    ],
    [
      'cacheWarmingMode',
      'Cache warming mode',
      'Stored only — cache warming is provider-managed',
      'transport',
      'info',
    ],
  ];
}

function ThinkingChangelogRows(options: SettingsSelectorOptions): SettingRow[] {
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

function EditorRows(options: SettingsSelectorOptions): SettingRow[] {
  return [
    // ── Editor ──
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

function TerminalRows(options: SettingsSelectorOptions): SettingRow[] {
  return [
    // ── Terminal ──
    [
      'clearOnShrink',
      'Clear on shrink',
      'Stored only — not wired in this build',
      'terminal',
      'info',
    ],
    [
      'showTerminalProgress',
      'Show terminal progress',
      'Stored only — terminal title progress is not wired yet',
      'terminal',
      'info',
    ],
    ['tuiMode', 'TUI mode', 'Stored only — fullscreen is the only wired mode', 'terminal', 'info'],
    [
      'fullscreenExitOutput',
      'Fullscreen exit output',
      'Not supported by this terminal backend',
      'terminal',
      'info',
    ],
    [
      'fullscreenScrollbar',
      'Fullscreen scrollbar',
      'Not supported by this terminal backend',
      'terminal',
      'info',
    ],
    [
      'fullscreenCopyOnSelect',
      'Fullscreen copy on select',
      'Copy selection to clipboard on mouse release',
      'terminal',
      'toggle',
      options.fullscreenCopyOnSelect ?? true,
    ],
    [
      'fullscreenWheelScrollLines',
      'Fullscreen wheel scroll lines',
      'Lines to scroll per mouse wheel notch in fullscreen',
      'terminal',
      'text',
      options.fullscreenWheelScrollLines ?? 3,
    ],
  ];
}

function toItem(row: SettingRow): SettingsItem {
  const [key, label, description, category, type, value, options] = row;
  return {
    key,
    label,
    description,
    category,
    type,
    ...(value === undefined ? {} : { value }),
    ...(options === undefined ? {} : { options }),
  };
}

export function initializeItems(options: SettingsSelectorOptions): SettingsItem[] {
  return settingRows(options).map(toItem);
}
