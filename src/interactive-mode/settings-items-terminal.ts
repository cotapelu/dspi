import type { SettingsSelectorOptions, SettingRow } from './settings-items-types.ts';

/** Terminal settings rows. */
export function TerminalRows(options: SettingsSelectorOptions): SettingRow[] {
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
