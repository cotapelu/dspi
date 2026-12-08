/**
 * UI Settings Persistence
 *
 * TUI-side preferences that survive restarts, stored beside the keybindings
 * and theme files. Only settings the UI can actually honour belong here;
 * anything owned by DSH (context policy, sandbox) stays out.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { lazydshConfigDir } from './theme.ts';

/** When Mermaid code blocks render as Unicode diagrams. */
export type MermaidMode = 'off' | 'final' | 'streaming';

/** The persisted UI preferences. */
export interface UiSettings {
  /** Ask before exiting from a key-driven exit (Ctrl+D / idle Ctrl+C). */
  confirmExit: boolean;
  /** Mermaid diagram rendering mode. */
  mermaidMode: MermaidMode;
  /** Whether to show images in the transcript. */
  showImages?: boolean;
  /** Whether to auto-resize images to fit the terminal width. */
  autoResizeImages?: boolean;
  /** Whether to block images entirely. */
  blockImages?: boolean;
  /** Image width in terminal cells when rendered. */
  imageWidthCells?: number;

  // Model settings
  autoCompact?: boolean;
  defaultModel?: string;
  thinkingLevel?: string;
  hideThinkingBlock?: boolean;
  modelThinkingLevels?: Record<string, string[]>;

  // Skills
  enableSkillCommands?: boolean;

  // Steering/FollowUp
  steeringMode?: 'manual' | 'auto';
  followUpMode?: 'manual' | 'auto';

  // Transport, Session Share, HTTP, Cache Warming
  transport?: string;
  sessionShareDestination?: string;
  httpIdleTimeoutMs?: number;
  cacheWarmingMode?: string;

  // Theme
  currentTheme?: string;
  terminalTheme?: string;
  mermaidRenderingMode?: 'unicode' | 'svg';

  // Changelog
  collapseChangelog?: boolean;

  // Double Escape
  doubleEscapeAction?: 'exit' | 'clear' | 'none';

  // Tree Filter
  treeFilterMode?: 'default' | 'user-only' | 'no-tools' | 'labeled-only' | 'all';

  // Hardware Cursor
  showHardwareCursor?: boolean;

  // Project Trust
  defaultProjectTrust?: string;

  // Editor
  editorPaddingX?: number;
  outputPad?: number;
  autocompleteMaxVisible?: number;

  // Quiet Startup
  quietStartup?: boolean | 'header';

  // Clear on Shrink
  clearOnShrink?: boolean;

  // Terminal Progress
  showTerminalProgress?: boolean;

  // TUI Mode
  tuiMode?: string;

  // Fullscreen
  fullscreenExitOutput?: string;
  fullscreenScrollbar?: string;
  fullscreenCopyOnSelect?: boolean;
  fullscreenWheelScrollLines?: number;

  // Warnings, Notices
  warnings?: Record<string, boolean>;
  notices?: Record<string, boolean>;

  // Scoped Models (for Ctrl+P cycling)
  /** Enabled model IDs for scoped model cycling. null = all enabled. */
  scopedModelIds?: string[] | null;
}

/**
 * The mandatory defaults.
 *
 * Only the two required preferences belong here: the extended settings above
 * are optional, and `readUiSettings` returns exactly the fields a file
 * declares (plus these two), so a round-trip of `{confirmExit, mermaidMode}`
 * must not grow extra keys. The selector applies its own inline defaults when
 * a field is absent.
 */
export const DEFAULT_UI_SETTINGS: UiSettings = {
  confirmExit: false,
  mermaidMode: 'streaming',
};

/** `$XDG_CONFIG_HOME/lazydsh/settings.json` (default `~/.config/lazydsh/settings.json`). */
export function uiSettingsPath(configDir?: string): string {
  return join(configDir ?? lazydshConfigDir(), 'settings.json');
}

/** Read the persisted preferences, falling back per-field on anything unreadable. */
export function readUiSettings(configDir?: string): UiSettings {
  try {
    const doc = JSON.parse(readFileSync(uiSettingsPath(configDir), 'utf-8')) as {
      confirmExit?: unknown;
      mermaidMode?: unknown;
      showImages?: unknown;
      autoResizeImages?: unknown;
      blockImages?: unknown;
      imageWidthCells?: unknown;
      autoCompact?: unknown;
      defaultModel?: unknown;
      thinkingLevel?: unknown;
      hideThinkingBlock?: unknown;
      modelThinkingLevels?: unknown;
      enableSkillCommands?: unknown;
      steeringMode?: unknown;
      followUpMode?: unknown;
      transport?: unknown;
      sessionShareDestination?: unknown;
      httpIdleTimeoutMs?: unknown;
      cacheWarmingMode?: unknown;
      currentTheme?: unknown;
      terminalTheme?: unknown;
      mermaidRenderingMode?: unknown;
      collapseChangelog?: unknown;
      doubleEscapeAction?: unknown;
      treeFilterMode?: unknown;
      showHardwareCursor?: unknown;
      defaultProjectTrust?: unknown;
      editorPaddingX?: unknown;
      outputPad?: unknown;
      autocompleteMaxVisible?: unknown;
      quietStartup?: unknown;
      clearOnShrink?: unknown;
      showTerminalProgress?: unknown;
      tuiMode?: unknown;
      fullscreenExitOutput?: unknown;
      fullscreenScrollbar?: unknown;
      fullscreenCopyOnSelect?: unknown;
      fullscreenWheelScrollLines?: unknown;
      warnings?: unknown;
      notices?: unknown;
      scopedModelIds?: unknown;
    };
    const mode = doc.mermaidMode;
    const result: UiSettings = {
      confirmExit:
        typeof doc.confirmExit === 'boolean' ? doc.confirmExit : DEFAULT_UI_SETTINGS.confirmExit,
      mermaidMode:
        mode === 'off' || mode === 'final' || mode === 'streaming'
          ? mode
          : DEFAULT_UI_SETTINGS.mermaidMode,
    };
    if (typeof doc.showImages === 'boolean') result.showImages = doc.showImages;
    if (typeof doc.autoResizeImages === 'boolean') result.autoResizeImages = doc.autoResizeImages;
    if (typeof doc.blockImages === 'boolean') result.blockImages = doc.blockImages;
    if (typeof doc.imageWidthCells === 'number') result.imageWidthCells = doc.imageWidthCells;

    // Model settings
    if (typeof doc.autoCompact === 'boolean') result.autoCompact = doc.autoCompact;
    if (typeof doc.defaultModel === 'string') result.defaultModel = doc.defaultModel;
    if (typeof doc.thinkingLevel === 'string') result.thinkingLevel = doc.thinkingLevel;
    if (typeof doc.hideThinkingBlock === 'boolean')
      result.hideThinkingBlock = doc.hideThinkingBlock;
    if (doc.modelThinkingLevels && typeof doc.modelThinkingLevels === 'object')
      result.modelThinkingLevels = doc.modelThinkingLevels as Record<string, string[]>;

    // Skills
    if (typeof doc.enableSkillCommands === 'boolean')
      result.enableSkillCommands = doc.enableSkillCommands;

    // Steering/FollowUp
    if (typeof doc.steeringMode === 'string')
      result.steeringMode = doc.steeringMode as 'manual' | 'auto';
    if (typeof doc.followUpMode === 'string')
      result.followUpMode = doc.followUpMode as 'manual' | 'auto';

    // Transport, Session Share, HTTP, Cache Warming
    if (typeof doc.transport === 'string') result.transport = doc.transport;
    if (typeof doc.sessionShareDestination === 'string')
      result.sessionShareDestination = doc.sessionShareDestination;
    if (typeof doc.httpIdleTimeoutMs === 'number') result.httpIdleTimeoutMs = doc.httpIdleTimeoutMs;
    if (typeof doc.cacheWarmingMode === 'string') result.cacheWarmingMode = doc.cacheWarmingMode;

    // Theme
    if (typeof doc.currentTheme === 'string') result.currentTheme = doc.currentTheme;
    if (typeof doc.terminalTheme === 'string') result.terminalTheme = doc.terminalTheme;
    if (doc.mermaidRenderingMode === 'unicode' || doc.mermaidRenderingMode === 'svg')
      result.mermaidRenderingMode = doc.mermaidRenderingMode;

    // Changelog
    if (typeof doc.collapseChangelog === 'boolean')
      result.collapseChangelog = doc.collapseChangelog;

    // Double Escape
    if (typeof doc.doubleEscapeAction === 'string')
      result.doubleEscapeAction = doc.doubleEscapeAction as 'exit' | 'clear' | 'none';

    // Tree Filter
    if (typeof doc.treeFilterMode === 'string')
      result.treeFilterMode = doc.treeFilterMode as
        | 'default'
        | 'user-only'
        | 'no-tools'
        | 'labeled-only'
        | 'all';

    // Hardware Cursor
    if (typeof doc.showHardwareCursor === 'boolean')
      result.showHardwareCursor = doc.showHardwareCursor;

    // Project Trust
    if (typeof doc.defaultProjectTrust === 'string')
      result.defaultProjectTrust = doc.defaultProjectTrust;

    // Editor
    if (typeof doc.editorPaddingX === 'number') result.editorPaddingX = doc.editorPaddingX;
    if (typeof doc.outputPad === 'number') result.outputPad = doc.outputPad;
    if (typeof doc.autocompleteMaxVisible === 'number')
      result.autocompleteMaxVisible = doc.autocompleteMaxVisible;

    // Quiet Startup
    if (typeof doc.quietStartup === 'boolean' || doc.quietStartup === 'header')
      result.quietStartup = doc.quietStartup as boolean | 'header';

    // Clear on Shrink
    if (typeof doc.clearOnShrink === 'boolean') result.clearOnShrink = doc.clearOnShrink;

    // Terminal Progress
    if (typeof doc.showTerminalProgress === 'boolean')
      result.showTerminalProgress = doc.showTerminalProgress;

    // TUI Mode
    if (typeof doc.tuiMode === 'string') result.tuiMode = doc.tuiMode;

    // Fullscreen
    if (typeof doc.fullscreenExitOutput === 'string')
      result.fullscreenExitOutput = doc.fullscreenExitOutput;
    if (typeof doc.fullscreenScrollbar === 'string')
      result.fullscreenScrollbar = doc.fullscreenScrollbar;
    if (typeof doc.fullscreenCopyOnSelect === 'boolean')
      result.fullscreenCopyOnSelect = doc.fullscreenCopyOnSelect;
    if (typeof doc.fullscreenWheelScrollLines === 'number')
      result.fullscreenWheelScrollLines = doc.fullscreenWheelScrollLines;

    // Warnings, Notices
    if (doc.warnings && typeof doc.warnings === 'object')
      result.warnings = doc.warnings as Record<string, boolean>;
    if (doc.notices && typeof doc.notices === 'object')
      result.notices = doc.notices as Record<string, boolean>;

    // Scoped Models: null means "all enabled"; an array is an explicit set.
    if (doc.scopedModelIds === null) result.scopedModelIds = null;
    else if (
      Array.isArray(doc.scopedModelIds) &&
      doc.scopedModelIds.every((id) => typeof id === 'string')
    )
      result.scopedModelIds = doc.scopedModelIds as string[];

    return result;
  } catch {
    return { ...DEFAULT_UI_SETTINGS };
  }
}

/** Persist the preferences; an unwritable path must never break the UI. */
export function writeUiSettings(settings: UiSettings, configDir?: string): void {
  try {
    const path = uiSettingsPath(configDir);
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, `${JSON.stringify(settings, null, 2)}\n`);
  } catch {}
}

/**
 * Merge a partial update into the persisted settings.
 *
 * A read-modify-write through `readUiSettings` would lose every field the
 * whitelist does not know about (a setting a newer version added, or one this
 * build ignores), so this works on the raw document instead.
 */
export function patchUiSettings(
  patch: Partial<UiSettings>,
  configDir?: string,
): UiSettings | undefined {
  const path = uiSettingsPath(configDir);
  try {
    let doc: Record<string, unknown> = {};
    try {
      const parsed: unknown = JSON.parse(readFileSync(path, 'utf-8'));
      if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed))
        doc = parsed as Record<string, unknown>;
    } catch {
      // Unreadable or absent file: start from a fresh document.
    }
    const next: Record<string, unknown> = { ...DEFAULT_UI_SETTINGS, ...doc };
    for (const [key, value] of Object.entries(patch)) {
      // An explicit null must be written to the file so that scopedModelIds
      // === null (meaning "all enabled") round-trips instead of becoming
      // undefined. Only delete if the value is explicitly undefined.
      if (value === undefined) delete next[key];
      else next[key] = value;
    }
    writeUiSettings(next as unknown as UiSettings, configDir);
    return readUiSettings(configDir);
  } catch {
    return undefined;
  }
}
