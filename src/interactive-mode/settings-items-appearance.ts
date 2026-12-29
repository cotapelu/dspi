import type { SettingsSelectorOptions, SettingRow } from './settings-items-types.ts';
import { MERMAID_OPTIONS, THEME_OPTIONS, YES_NO } from './settings-items-catalog.ts';

/** Appearance settings rows. */
export function AppearanceRows(options: SettingsSelectorOptions): SettingRow[] {
  return [
    // ── Appearance ──
    themeRow(options),
    transparentBackgroundRow(),
    mermaidRow(options),
    showLineNumbersRow(),
    showImagesRow(options),
    imageWidthCellsRow(options),
    autoResizeImagesRow(options),
    blockImagesRow(options),
    submenuRow(),
  ];
}

function themeRow(options: SettingsSelectorOptions): SettingRow {
  return [
    'theme',
    'Theme',
    'Color theme for the UI',
    'appearance',
    'select',
    options.currentTheme ?? 'default',
    THEME_OPTIONS,
  ];
}

function transparentBackgroundRow(): SettingRow {
  return [
    'transparentBackground',
    'Background',
    'Set by the active theme — edit its JSON for a transparent background',
    'appearance',
    'info',
  ];
}

function mermaidRow(options: SettingsSelectorOptions): SettingRow {
  return [
    'mermaidMode',
    'Mermaid diagrams',
    'Render ```mermaid blocks as Unicode diagrams — never, on completion, or live',
    'appearance',
    'select',
    options.mermaidMode ?? 'final',
    MERMAID_OPTIONS,
  ];
}

function showLineNumbersRow(): SettingRow {
  return [
    'showLineNumbers',
    'Line numbers in code',
    'Not rendered by the Markdown component — theme and colors only',
    'appearance',
    'info',
  ];
}

function showImagesRow(options: SettingsSelectorOptions): SettingRow {
  return [
    'showImages',
    'Show images',
    'Display images inline in the terminal',
    'appearance',
    'select',
    options.showImages ?? true,
    YES_NO,
  ];
}

function imageWidthCellsRow(options: SettingsSelectorOptions): SettingRow {
  return [
    'imageWidthCells',
    'Image width (cells)',
    'Width of inline images in terminal cells',
    'appearance',
    'text',
    options.imageWidthCells ?? 40,
  ];
}

function autoResizeImagesRow(options: SettingsSelectorOptions): SettingRow {
  return [
    'autoResizeImages',
    'Auto-resize images',
    'Automatically resize images to fit terminal width',
    'appearance',
    'toggle',
    options.autoResizeImages ?? true,
  ];
}

function blockImagesRow(options: SettingsSelectorOptions): SettingRow {
  return [
    'blockImages',
    'Block images',
    'Block all images from being displayed',
    'appearance',
    'toggle',
    options.blockImages ?? false,
  ];
}

function submenuRow(): SettingRow {
  return [
    'submenu',
    'Settings submenu',
    'Open submenu for additional settings',
    'appearance',
    'info',
  ];
}
