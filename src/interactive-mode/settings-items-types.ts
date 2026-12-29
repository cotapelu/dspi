import type {
  SettingsCategory,
  SettingsItem,
  SettingsOption,
  SettingsValue,
} from './settings-types.ts';

export type SettingsSelectorOptions = {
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
  fullscreenShowImages?: boolean;
  fullscreenCopyOnSelect?: boolean;
  fullscreenWheelScrollLines?: number;
  warnings?: Record<string, boolean>;
  notices?: Record<string, boolean>;
  onToggle?: (key: string, value: boolean) => void;
  onSelect?: (key: string, value: string) => void;
};

/** One catalog row: key, label, description, category, type, default value. */
export type SettingRow = [
  key: string,
  label: string,
  description: string,
  category: SettingsCategory,
  type: SettingsItem['type'],
  value?: SettingsValue,
  options?: SettingsOption[],
];
