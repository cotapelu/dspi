import type { SettingsSelectorOptions, SettingRow } from './settings-items-types.ts';
import { YES_NO } from './settings-items-catalog.ts';

/** Images settings rows. */
export function ImagesRows(options: SettingsSelectorOptions): SettingRow[] {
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
