/**
 * Build the settings item list for the settings selector panel.
 *
 * Items are grouped by category and rendered by `SettingsSelectorComponent`.
 * Values come from launch options; items marked `info` are read-only hints.
 */

import type { SettingsItem } from './settings-types.ts';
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

export function initializeItems(options: SettingsSelectorOptions): SettingsItem[] {
  return [
    // ── General ── (original tab: confirmExit first, autoCompact as info)
    {
      key: 'autoCompact',
      label: 'Auto-compact context',
      description: 'On when the DSH context policy decides — not a TUI setting',
      category: 'general',
      type: 'info',
    },
    {
      key: 'confirmExit',
      label: 'Confirm on exit',
      description: 'Ask for confirmation when pressing Ctrl+D or an idle Ctrl+C',
      category: 'general',
      type: 'toggle',
      value: options.confirmExit ?? false,
    },

    // ── Appearance ── (original tab order)
    {
      key: 'theme',
      label: 'Theme',
      description: 'Color theme for the UI',
      category: 'appearance',
      type: 'select',
      value: options.currentTheme ?? 'default',
      options: [
        { value: 'default', label: 'Default (dark)' },
        { value: 'light', label: 'Light' },
      ],
    },
    {
      key: 'transparentBackground',
      label: 'Background',
      description: 'Set by the active theme — edit its JSON for a transparent background',
      category: 'appearance',
      type: 'info',
    },
    {
      key: 'mermaidMode',
      label: 'Mermaid diagrams',
      description: 'Render ```mermaid blocks as Unicode diagrams — never, on completion, or live',
      category: 'appearance',
      type: 'select',
      value: options.mermaidMode ?? 'final',
      options: [
        { value: 'off', label: 'off' },
        { value: 'final', label: 'final (on completion)' },
        { value: 'streaming', label: 'streaming (live)' },
      ],
    },
    {
      key: 'showLineNumbers',
      label: 'Line numbers in code',
      description: 'Not rendered by the Markdown component — theme and colors only',
      category: 'appearance',
      type: 'info',
    },
    {
      key: 'showImages',
      label: 'Show images',
      description: 'Display images inline in the terminal',
      category: 'appearance',
      type: 'select',
      value: options.showImages ?? true,
      options: [
        { value: true, label: 'Yes' },
        { value: false, label: 'No' },
      ],
    },
    {
      key: 'imageWidthCells',
      label: 'Image width (cells)',
      description: 'Width of inline images in terminal cells',
      category: 'appearance',
      type: 'text',
      value: options.imageWidthCells ?? 40,
    },
    {
      key: 'autoResizeImages',
      label: 'Auto-resize images',
      description: 'Automatically resize images to fit terminal width',
      category: 'appearance',
      type: 'toggle',
      value: options.autoResizeImages ?? true,
    },
    {
      key: 'blockImages',
      label: 'Block images',
      description: 'Block all images from being displayed',
      category: 'appearance',
      type: 'toggle',
      value: options.blockImages ?? false,
    },
    {
      key: 'submenu',
      label: 'Settings submenu',
      description: 'Open submenu for additional settings',
      category: 'appearance',
      type: 'info',
    },

    // ── Keybindings ──
    {
      key: 'keybindings',
      label: 'Configure keybindings',
      description: 'Open keybindings configuration file',
      category: 'keybindings',
      type: 'info',
    },

    // ── Extensions ──
    {
      key: 'extensions',
      label: 'Manage extensions',
      description: 'View and configure installed extensions',
      category: 'extensions',
      type: 'info',
    },

    // ── About ──
    {
      key: 'version',
      label: 'Version',
      description: 'dspi version information',
      category: 'about',
      type: 'info',
      value: options.version ?? packageVersion(),
    },
    {
      key: 'github',
      label: 'GitHub repository',
      description: 'Open dspi on GitHub',
      category: 'about',
      type: 'info',
    },
    {
      key: 'license',
      label: 'License',
      description: 'MIT License',
      category: 'about',
      type: 'info',
    },

    // ── Model ── (new categories)
    {
      key: 'autoCompact',
      label: 'Auto-compact context',
      description: 'On when the DSH context policy decides — not a TUI setting',
      category: 'model',
      type: 'info',
    },
    {
      key: 'defaultModel',
      label: 'Default model',
      description:
        'Stored only — the model is picked at launch (--provider/--model or preferences)',
      category: 'model',
      type: 'info',
    },
    {
      key: 'thinkingLevel',
      label: 'Thinking level',
      description: 'Stored only — set reasoning per session with /effort',
      category: 'model',
      type: 'info',
    },
    {
      key: 'modelThinkingLevels',
      label: 'Per-model thinking levels',
      description: 'Configure per-model reasoning effort overrides',
      category: 'model',
      type: 'info',
    },

    // ── Images ──
    {
      key: 'showImages',
      label: 'Show images',
      description: 'Display images inline in the terminal',
      category: 'images',
      type: 'select',
      value: options.showImages ?? true,
      options: [
        { value: true, label: 'Yes' },
        { value: false, label: 'No' },
      ],
    },
    {
      key: 'imageWidthCells',
      label: 'Image width (cells)',
      description: 'Width of inline images in terminal cells',
      category: 'images',
      type: 'text',
      value: options.imageWidthCells ?? 40,
    },
    {
      key: 'autoResizeImages',
      label: 'Auto-resize images',
      description: 'Automatically resize images to fit terminal width',
      category: 'images',
      type: 'toggle',
      value: options.autoResizeImages ?? true,
    },
    {
      key: 'blockImages',
      label: 'Block images',
      description: 'Block all images from being displayed',
      category: 'images',
      type: 'toggle',
      value: options.blockImages ?? false,
    },

    // ── Skills ──
    {
      key: 'enableSkillCommands',
      label: 'Enable skill commands',
      description: 'Stored only — skills are loaded by DSH; no toggle yet',
      category: 'skills',
      type: 'info',
    },

    // ── Steering/FollowUp ──
    {
      key: 'steeringMode',
      label: 'Steering mode',
      description: 'Stored only — mid-turn steering is not configurable yet',
      category: 'steering',
      type: 'info',
    },
    {
      key: 'followUpMode',
      label: 'Follow-up mode',
      description: 'Stored only — follow-ups queue after the turn',
      category: 'steering',
      type: 'info',
    },

    // ── Transport ──
    {
      key: 'transport',
      label: 'Transport',
      description: 'Stored only — transport is chosen by the provider runtime',
      category: 'transport',
      type: 'info',
    },
    {
      key: 'sessionShareDestination',
      label: 'Session share destination',
      description: 'Stored only — share target is not configurable yet',
      category: 'transport',
      type: 'info',
    },
    {
      key: 'httpIdleTimeoutMs',
      label: 'HTTP idle timeout (ms)',
      description: 'Stored only — owned by the HTTP transport',
      category: 'transport',
      type: 'info',
    },
    {
      key: 'cacheWarmingMode',
      label: 'Cache warming mode',
      description: 'Stored only — cache warming is provider-managed',
      category: 'transport',
      type: 'info',
    },

    // ── Thinking ──
    {
      key: 'thinkingLevel',
      label: 'Thinking level',
      description: 'Stored only — set reasoning per session with /effort',
      category: 'thinking',
      type: 'info',
    },
    {
      key: 'hideThinkingBlock',
      label: 'Hide thinking block',
      description: 'Collapse reasoning blocks by default',
      category: 'thinking',
      type: 'toggle',
      value: options.hideThinkingBlock ?? false,
    },
    {
      key: 'modelThinkingLevels',
      label: 'Per-model thinking levels',
      description: 'Per-model reasoning effort overrides',
      category: 'thinking',
      type: 'info',
    },

    // ── Changelog ──
    {
      key: 'collapseChangelog',
      label: 'Collapse changelog',
      description: 'Stored only — changelog opens via /changelog only',
      category: 'changelog',
      type: 'info',
    },

    // ── Editor ──
    {
      key: 'doubleEscapeAction',
      label: 'Double escape action',
      description: 'Stored only — double-Escape behavior is fixed for now',
      category: 'editor',
      type: 'info',
    },
    {
      key: 'treeFilterMode',
      label: 'Tree filter mode',
      description: 'Stored only — filter is chosen inside the tree view',
      category: 'editor',
      type: 'info',
    },
    {
      key: 'showHardwareCursor',
      label: 'Show hardware cursor',
      description: 'Show terminal hardware cursor in editor',
      category: 'editor',
      type: 'toggle',
      value: options.showHardwareCursor ?? true,
    },
    {
      key: 'defaultProjectTrust',
      label: 'Default project trust',
      description: 'Stored only — trust is decided per project via /trust',
      category: 'editor',
      type: 'info',
    },
    {
      key: 'editorPaddingX',
      label: 'Editor padding X',
      description: 'Horizontal padding inside the editor',
      category: 'editor',
      type: 'text',
      value: options.editorPaddingX ?? 1,
    },
    {
      key: 'outputPad',
      label: 'Output padding',
      description: 'Stored only — output padding is fixed',
      category: 'editor',
      type: 'info',
    },
    {
      key: 'autocompleteMaxVisible',
      label: 'Autocomplete max visible',
      description: 'Maximum autocomplete suggestions to show',
      category: 'editor',
      type: 'text',
      value: options.autocompleteMaxVisible ?? 10,
    },

    // ── Terminal ──
    {
      key: 'clearOnShrink',
      label: 'Clear on shrink',
      description: 'Stored only — not wired in this build',
      category: 'terminal',
      type: 'info',
    },
    {
      key: 'showTerminalProgress',
      label: 'Show terminal progress',
      description: 'Stored only — terminal title progress is not wired yet',
      category: 'terminal',
      type: 'info',
    },
    {
      key: 'tuiMode',
      label: 'TUI mode',
      description: 'Stored only — fullscreen is the only wired mode',
      category: 'terminal',
      type: 'info',
    },
    {
      key: 'fullscreenExitOutput',
      label: 'Fullscreen exit output',
      description: 'Not supported by this terminal backend',
      category: 'terminal',
      type: 'info',
    },
    {
      key: 'fullscreenScrollbar',
      label: 'Fullscreen scrollbar',
      description: 'Not supported by this terminal backend',
      category: 'terminal',
      type: 'info',
    },
    {
      key: 'fullscreenCopyOnSelect',
      label: 'Fullscreen copy on select',
      description: 'Copy selection to clipboard on mouse release',
      category: 'terminal',
      type: 'toggle',
      value: options.fullscreenCopyOnSelect ?? true,
    },
    {
      key: 'fullscreenWheelScrollLines',
      label: 'Fullscreen wheel scroll lines',
      description: 'Lines to scroll per mouse wheel notch in fullscreen',
      category: 'terminal',
      type: 'text',
      value: options.fullscreenWheelScrollLines ?? 3,
    },
  ];
}
