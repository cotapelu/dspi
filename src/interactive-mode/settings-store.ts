/**
 * UI Settings Persistence
 *
 * TUI-side preferences that survive restarts, stored beside the keybindings
 * and theme files. Only settings the UI can actually honour belong here;
 * anything owned by DSH (context policy, sandbox) stays out.
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dspiConfigDir } from './theme.ts';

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

  // Loop mode
  /**
   * The configuration `/loop` last armed with, reused by the keybinding and by
   * `/loop` with no arguments. Kept here rather than in the runtime because it
   * is a UI preference: which budget the user habitually reaches for.
   */
  loopConfig?: {
    maxIterations?: number;
    maxDurationMs?: number;
    stopOnError?: boolean;
    stopOnSuccess?: boolean;
  };
  /** The vibe level `/vibe` last armed with, reused by the bare `/vibe` form. */
  vibeLevel?: 'explore' | 'build' | 'anything';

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

/** `$XDG_CONFIG_HOME/dspi/settings.json` (default `~/.config/dspi/settings.json`). */
export function uiSettingsPath(configDir?: string): string {
  return join(configDir ?? dspiConfigDir(), 'settings.json');
}

function parseSettings(doc: Record<string, unknown>): UiSettings {
  const mode = doc['mermaidMode'];
  const result: UiSettings = {
    confirmExit:
      typeof doc['confirmExit'] === 'boolean'
        ? doc['confirmExit']
        : DEFAULT_UI_SETTINGS.confirmExit,
    mermaidMode:
      mode === 'off' || mode === 'final' || mode === 'streaming'
        ? mode
        : DEFAULT_UI_SETTINGS.mermaidMode,
  };
  applyImageSettings(doc, result);
  applyModelSettings(doc, result);
  applyTransportSettings(doc, result);
  applyMiscSettings(doc, result);
  applyThemeSettings(doc, result);
  applyLoopSettings(doc, result);
  applyEditorSettings(doc, result);
  applyFullscreenSettings(doc, result);
  applyScopedModelIds(doc, result);
  return result;
}

function applyImageSettings(doc: Record<string, unknown>, result: UiSettings): void {
  if (typeof doc['showImages'] === 'boolean') result.showImages = doc['showImages'];
  if (typeof doc['autoResizeImages'] === 'boolean')
    result.autoResizeImages = doc['autoResizeImages'];
  if (typeof doc['blockImages'] === 'boolean') result.blockImages = doc['blockImages'];
  if (typeof doc['imageWidthCells'] === 'number') result.imageWidthCells = doc['imageWidthCells'];
}

function applyModelSettings(doc: Record<string, unknown>, result: UiSettings): void {
  // Model settings
  if (typeof doc['autoCompact'] === 'boolean') result.autoCompact = doc['autoCompact'];
  if (typeof doc['defaultModel'] === 'string') result.defaultModel = doc['defaultModel'];
  if (typeof doc['thinkingLevel'] === 'string') result.thinkingLevel = doc['thinkingLevel'];
  if (typeof doc['hideThinkingBlock'] === 'boolean')
    result.hideThinkingBlock = doc['hideThinkingBlock'];
  if (typeof doc['modelThinkingLevels'] === 'object' && doc['modelThinkingLevels'] !== null)
    result.modelThinkingLevels = doc['modelThinkingLevels'] as Record<string, string[]>;

  // Skills
  if (typeof doc['enableSkillCommands'] === 'boolean')
    result.enableSkillCommands = doc['enableSkillCommands'];

  // Steering/FollowUp
  if (typeof doc['steeringMode'] === 'string')
    result.steeringMode = doc['steeringMode'] as 'manual' | 'auto';
  if (typeof doc['followUpMode'] === 'string')
    result.followUpMode = doc['followUpMode'] as 'manual' | 'auto';

  // Tree Filter
  if (typeof doc['treeFilterMode'] === 'string')
    result.treeFilterMode = doc['treeFilterMode'] as
      | 'default'
      | 'user-only'
      | 'no-tools'
      | 'labeled-only'
      | 'all';

  // Hardware Cursor
  if (typeof doc['showHardwareCursor'] === 'boolean')
    result.showHardwareCursor = doc['showHardwareCursor'];

  // Project Trust
  if (typeof doc['defaultProjectTrust'] === 'string')
    result.defaultProjectTrust = doc['defaultProjectTrust'];
}

function applyTransportSettings(doc: Record<string, unknown>, result: UiSettings): void {
  // Transport, Session Share, HTTP, Cache Warming
  if (typeof doc['transport'] === 'string') result.transport = doc['transport'];
  if (typeof doc['sessionShareDestination'] === 'string')
    result.sessionShareDestination = doc['sessionShareDestination'];
  if (typeof doc['httpIdleTimeoutMs'] === 'number')
    result.httpIdleTimeoutMs = doc['httpIdleTimeoutMs'];
  if (typeof doc['cacheWarmingMode'] === 'string')
    result.cacheWarmingMode = doc['cacheWarmingMode'];
}

function applyMiscSettings(doc: Record<string, unknown>, result: UiSettings): void {
  // Changelog
  if (typeof doc['collapseChangelog'] === 'boolean')
    result.collapseChangelog = doc['collapseChangelog'];

  // Double Escape
  if (typeof doc['doubleEscapeAction'] === 'string')
    result.doubleEscapeAction = doc['doubleEscapeAction'] as 'exit' | 'clear' | 'none';

  // Quiet Startup
  if (typeof doc['quietStartup'] === 'boolean' || doc['quietStartup'] === 'header')
    result.quietStartup = doc['quietStartup'];

  // Clear on Shrink
  if (typeof doc['clearOnShrink'] === 'boolean') result.clearOnShrink = doc['clearOnShrink'];

  // Terminal Progress
  if (typeof doc['showTerminalProgress'] === 'boolean')
    result.showTerminalProgress = doc['showTerminalProgress'];

  // TUI Mode
  if (typeof doc['tuiMode'] === 'string') result.tuiMode = doc['tuiMode'];

  // Warnings, Notices
  if (typeof doc['warnings'] === 'object' && doc['warnings'] !== null)
    result.warnings = doc['warnings'] as Record<string, boolean>;
  if (typeof doc['notices'] === 'object' && doc['notices'] !== null)
    result.notices = doc['notices'] as Record<string, boolean>;
}

function applyThemeSettings(doc: Record<string, unknown>, result: UiSettings): void {
  // Theme
  if (typeof doc['currentTheme'] === 'string') result.currentTheme = doc['currentTheme'];
  if (typeof doc['terminalTheme'] === 'string') result.terminalTheme = doc['terminalTheme'];
  if (doc['mermaidRenderingMode'] === 'unicode' || doc['mermaidRenderingMode'] === 'svg')
    result.mermaidRenderingMode = doc['mermaidRenderingMode'];
}

function applyLoopSettings(doc: Record<string, unknown>, result: UiSettings): void {
  // Loop mode: only the numeric and boolean fields this build understands, so a
  // config written by a newer build cannot smuggle in an unknown shape.
  if (
    doc['vibeLevel'] === 'explore' ||
    doc['vibeLevel'] === 'build' ||
    doc['vibeLevel'] === 'anything'
  )
    result.vibeLevel = doc['vibeLevel'];

  if (typeof doc['loopConfig'] === 'object' && doc['loopConfig'] !== null) {
    const raw = doc['loopConfig'] as Record<string, unknown>;
    const loop: UiSettings['loopConfig'] = {};
    if (typeof raw['maxIterations'] === 'number' && raw['maxIterations'] > 0)
      loop.maxIterations = Math.floor(raw['maxIterations']);
    if (typeof raw['maxDurationMs'] === 'number' && raw['maxDurationMs'] > 0)
      loop.maxDurationMs = Math.floor(raw['maxDurationMs']);
    if (typeof raw['stopOnError'] === 'boolean') loop.stopOnError = raw['stopOnError'];
    if (typeof raw['stopOnSuccess'] === 'boolean') loop.stopOnSuccess = raw['stopOnSuccess'];
    if (Object.keys(loop).length > 0) result.loopConfig = loop;
  }
}

function applyEditorSettings(doc: Record<string, unknown>, result: UiSettings): void {
  // Editor
  if (typeof doc['editorPaddingX'] === 'number') result.editorPaddingX = doc['editorPaddingX'];
  if (typeof doc['outputPad'] === 'number') result.outputPad = doc['outputPad'];
  if (typeof doc['autocompleteMaxVisible'] === 'number')
    result.autocompleteMaxVisible = doc['autocompleteMaxVisible'];
}

function applyFullscreenSettings(doc: Record<string, unknown>, result: UiSettings): void {
  // Fullscreen
  if (typeof doc['fullscreenExitOutput'] === 'string')
    result.fullscreenExitOutput = doc['fullscreenExitOutput'];
  if (typeof doc['fullscreenScrollbar'] === 'string')
    result.fullscreenScrollbar = doc['fullscreenScrollbar'];
  if (typeof doc['fullscreenCopyOnSelect'] === 'boolean')
    result.fullscreenCopyOnSelect = doc['fullscreenCopyOnSelect'];
  if (typeof doc['fullscreenWheelScrollLines'] === 'number')
    result.fullscreenWheelScrollLines = doc['fullscreenWheelScrollLines'];
}

function applyScopedModelIds(doc: Record<string, unknown>, result: UiSettings): void {
  // Scoped Models: null means "all enabled"; an array is an explicit set.
  if (doc['scopedModelIds'] === null) result.scopedModelIds = null;
  else if (
    Array.isArray(doc['scopedModelIds']) &&
    doc['scopedModelIds'].every((id) => typeof id === 'string')
  )
    result.scopedModelIds = doc['scopedModelIds'];
}

/** Read the persisted preferences (sync), falling back per-field on anything unreadable. */
export function readUiSettings(configDir?: string): UiSettings {
  try {
    const content = readFileSync(uiSettingsPath(configDir), 'utf-8');
    const doc = JSON.parse(content) as Record<string, unknown>;
    return parseSettings(doc);
  } catch {
    return { ...DEFAULT_UI_SETTINGS };
  }
}

/** Read the persisted preferences (async), falling back per-field on anything unreadable. */
export async function readUiSettingsAsync(configDir?: string): Promise<UiSettings> {
  try {
    const content = await readFile(uiSettingsPath(configDir), 'utf-8');
    const doc = JSON.parse(content) as Record<string, unknown>;
    return parseSettings(doc);
  } catch {
    return { ...DEFAULT_UI_SETTINGS };
  }
}

/** Persist the preferences; an unwritable path must never break the UI. */
export async function writeUiSettings(settings: UiSettings, configDir?: string): Promise<void> {
  try {
    const path = uiSettingsPath(configDir);
    await mkdir(join(path, '..'), { recursive: true });
    await writeFile(path, `${JSON.stringify(settings, null, 2)}\n`);
  } catch {}
}

/**
 * Merge a partial update into the persisted settings.
 *
 * A read-modify-write through `readUiSettings` would lose every field the
 * whitelist does not know about (a setting a newer version added, or one this
 * build ignores), so this works on the raw document instead.
 */
export async function patchUiSettings(
  patch: Partial<UiSettings>,
  configDir?: string
): Promise<UiSettings | undefined> {
  const path = uiSettingsPath(configDir);
  try {
    let doc: Record<string, unknown> = {};
    try {
      const content = await readFile(path, 'utf-8');
      const parsed: unknown = JSON.parse(content);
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
    await writeUiSettings(next as unknown as UiSettings, configDir);
    return readUiSettings(configDir);
  } catch {
    return undefined;
  }
}
