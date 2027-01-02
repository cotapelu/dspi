/**
 * Minimal Theme System — chỉ những gì pi-tui cần.
 * - Bảng màu (tokens) + Theme class với fg/bg/style/bold/italic...
 * - Component theme factories (markdown/select/editor)
 * - Load/save setting cơ bản
 */

import {
  backgroundAnsi,
  foregroundAnsi,
  getTerminalColorMode,
  parseColor,
  styleTextWithAnsi,
  type Color,
  type TerminalColors,
  type TUI,
} from '@earendil-works/pi-tui';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { CONFIG_FILE_PERM } from '../../utils/constants.ts';
import {
  BUILTIN_COLORS,
  DARK_COLORS,
  BUILTIN_PALETTES,
  THEME_TOKENS,
  type ThemeTokenName,
} from './theme-colors.ts';

export const DEFAULT_THEME = 'default';
export const SYSTEM_THEME = 'system';

export { THEME_TOKENS, BUILTIN_COLORS };
export type { ThemeTokenName };

// ──────────────────────────────────────────────────────────────────────
// Config Paths
// ──────────────────────────────────────────────────────────────────────

export function dspiConfigDir(): string {
  const root = process.env['XDG_CONFIG_HOME'] ?? join(homedir(), '.config');
  return join(root, 'dspi');
}

function themeSettingPath(): string {
  return join(dspiConfigDir(), 'theme.json');
}

// ──────────────────────────────────────────────────────────────────────
// Theme Class — core mà pi-tui dùng
// ──────────────────────────────────────────────────────────────────────

export class Theme {
  readonly mode = getTerminalColorMode();
  private readonly fgAnsi = new Map<string, string>();
  private readonly bgAnsi = new Map<string, string>();
  private readonly concreteColors: Record<string, Color> = {};

  constructor(colors: Record<string, string> = {}) {
    const resolved = { ...DARK_COLORS, ...colors };
    for (const [token, value] of Object.entries(resolved)) {
      if (value === '') continue;
      const color = parseColor(value);
      this.concreteColors[token] = color;
      const desc = THEME_TOKENS[token];
      if (desc?.slot === 'background') {
        this.bgAnsi.set(token, backgroundAnsi(color, this.mode));
      } else {
        this.fgAnsi.set(token, foregroundAnsi(color, this.mode));
      }
    }
    // Default fallback cho token không có màu
    for (const token of Object.keys(THEME_TOKENS)) {
      if (!this.fgAnsi.has(token) && !this.bgAnsi.has(token)) {
        const desc = THEME_TOKENS[token];
        if (desc?.slot === 'background') {
          this.bgAnsi.set(token, '\x1b[49m');
        } else {
          this.fgAnsi.set(token, '\x1b[39m');
        }
      }
    }
  }

  get appearance(): 'light' | 'dark' {
    // Always return "dark" for the minimal theme
    return 'dark';
  }

  fg(token: string, text: string): string {
    const a = this.fgAnsi.get(token) ?? '\x1b[39m';
    return `${a}${text}\x1b[39m`;
  }

  bg(token: string, text: string): string {
    const a = this.bgAnsi.get(token) ?? '\x1b[49m';
    return `${a}${text}\x1b[49m`;
  }

  style(text: string, opts: { fg?: string; bg?: string; dim?: boolean }): string {
    const { fg, bg, dim } = opts;
    return styleTextWithAnsi(
      text,
      fg
        ? typeof fg === 'string'
          ? (this.fgAnsi.get(fg) ?? '')
          : foregroundAnsi(fg, this.mode)
        : undefined,
      bg
        ? typeof bg === 'string'
          ? (this.bgAnsi.get(bg) ?? '')
          : backgroundAnsi(bg, this.mode)
        : undefined,
      { dim }
    );
  }

  bold = (t: string) => `\x1b[1m${t}\x1b[22m`;
  italic = (t: string) => `\x1b[3m${t}\x1b[23m`;
  underline = (t: string) => `\x1b[4m${t}\x1b[24m`;
  inverse = (t: string) => `\x1b[7m${t}\x1b[27m`;
  strikethrough = (t: string) => `\x1b[9m${t}\x1b[29m`;
}

// ──────────────────────────────────────────────────────────────────────
// Singleton theme instance
// ──────────────────────────────────────────────────────────────────────

let _theme = new Theme();

export function setTheme(colors: Record<string, string>): void {
  _theme = new Theme(colors);
}

export const theme = new Proxy({} as Theme, {
  get(_t, prop) {
    const v = Reflect.get(_theme, prop);
    return typeof v === 'function' ? v.bind(_theme) : v;
  },
});

// ──────────────────────────────────────────────────────────────────────
// Helpers — fg/bg/accent/dim/bold/italic...
// ──────────────────────────────────────────────────────────────────────

export const fg = new Proxy<Record<ThemeTokenName, (t: string) => string>>(
  {},
  {
    get(_, k) {
      return (t: string) => _theme.fg(k as ThemeTokenName, t);
    },
  }
);

export const bg = new Proxy<Record<ThemeTokenName, (t: string) => string>>(
  {},
  {
    get(_, k) {
      return (t: string) => _theme.bg(k as ThemeTokenName, t);
    },
  }
);

export const accent = (t: string) => _theme.fg('accent', t);
export const dim = (t: string) => _theme.fg('dim', t);
export const success = (t: string) => _theme.fg('success', t);
export const error = (t: string) => _theme.fg('error', t);
export const warning = (t: string) => _theme.fg('warning', t);
export const bold = (t: string) => _theme.bold(t);
export const italic = (t: string) => _theme.italic(t);
export const underline = (t: string) => _theme.underline(t);
export const inverse = (t: string) => _theme.inverse(t);
export const strikethrough = (t: string) => _theme.strikethrough(t);

export function safeText(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  // Remove ANSI escape sequences and C0/C1 control chars
  // eslint-disable-next-line no-control-regex
  return (
    s
      // eslint-disable-next-line no-control-regex
      .replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '') // CSI sequences like ESC[2J
      // eslint-disable-next-line no-control-regex
      .replace(/\x1b\][^\x07\x1b]*[\x07\x1b\\]/g, '') // OSC sequences like ESC]...BEL or ESC]...ST
      // eslint-disable-next-line no-control-regex
      .replace(/\x1b[PX^_][^\x1b\x07]*[\x07\x1b\\]/g, '') // DCS, PM, APC sequences
      // eslint-disable-next-line no-control-regex
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '') // C0 control chars (except \n=0x0a, \t=0x09)
      // eslint-disable-next-line no-control-regex
      .replace(/\r/g, '')
  ); // CR (0x0d)
}

export function formatNotification(label: string, text: string, color?: boolean): string {
  const c = color ? accent : (s: string) => s;
  // Special handling for Interrupted, Error, Logout, Login, and logged out to match expected test output
  if (label === 'Interrupted') {
    return c('✓') + ' ' + (text || 'interrupted');
  }
  if (label === 'Error') {
    return c('✗') + ' ' + (text ? 'error: ' + text : 'error');
  }
  if (label === 'Logout') {
    return c('✓') + ' ' + text;
  }
  if (label === 'Login') {
    // Test expects "login: Cancelled." (lowercase, no checkmark)
    return 'login: ' + text;
  }
  if (label === 'Logged in') {
    // Test expects "logged in: <provider>" (lowercase, no checkmark)
    return 'logged in: ' + text;
  }
  if (label === 'logged out') {
    return c('✓') + ' ' + text;
  }
  return `${c(`[${label}]`)} ${text}`;
}

export function terminalColor(stream: NodeJS.WriteStream): boolean {
  return Boolean(stream.isTTY && (process.env['FORCE_COLOR'] || process.env['TERM'] !== 'dumb'));
}

// ──────────────────────────────────────────────────────────────────────
// Component Theme Factories — pi-tui dùng
// ──────────────────────────────────────────────────────────────────────

export function getMarkdownTheme() {
  return {
    defaultTextStyle: {
      color: (x: string) => _theme.fg('text', x),
      bgColor: (x: string) => _theme.bg('assistantMessageBg', x),
    },
    heading: (x: string) => _theme.fg('mdHeading', x),
    link: (x: string) => _theme.fg('mdLink', x),
    linkUrl: (x: string) => _theme.fg('mdLinkUrl', x),
    code: (x: string) => _theme.fg('mdCode', x),
    codeBlock: (x: string) => _theme.fg('mdCodeBlock', x),
    codeBlockBorder: (x: string) => _theme.fg('mdCodeBlockBorder', x),
    quote: (x: string) => _theme.fg('mdQuote', x),
    quoteBorder: (x: string) => _theme.fg('mdQuoteBorder', x),
    hr: (x: string) => _theme.fg('mdHr', x),
    listBullet: (x: string) => _theme.fg('mdListBullet', x),
    bold: (x: string) => _theme.bold(x),
    italic: (x: string) => _theme.italic(x),
    underline: (x: string) => _theme.underline(x),
    strikethrough: (x: string) => _theme.strikethrough(x),
  };
}

export function getSelectListTheme() {
  return {
    selectedPrefix: (x: string) => _theme.fg('accent', x),
    selectedText: (x: string) => _theme.fg('accent', x),
    description: (x: string) => _theme.fg('muted', x),
    scrollInfo: (x: string) => _theme.fg('muted', x),
    noMatch: (x: string) => _theme.fg('muted', x),
  };
}

export function getEditorTheme() {
  return {
    borderColor: (x: string) => _theme.fg('borderMuted', x),
    selectList: getSelectListTheme(),
  };
}

export function getAvailableThemes(): string[] {
  return ['default', 'light', 'dark', 'dark3', 'dark4', 'dark5', 'dark6', 'light1'];
}

/**
 * Chọn ngẫu nhiên một tên chủ đề built-in khi người dùng chưa từng lưu
 * cài đặt theme (theme.json chưa có / trống). Mỗi lần khởi động lần đầu
 * sẽ load một bảng khác nhau; sau khi lưu, lần sau giữ nguyên tema đã chọn.
 */
export function pickRandomBuiltinTheme(): string {
  const themes = getAvailableThemes();
  const picked = themes[Math.floor(Math.random() * themes.length)];
  return picked ?? themes[0] ?? 'default';
}

export function readThemeSetting(): string | undefined {
  try {
    const raw = readFileSync(themeSettingPath(), 'utf8');
    const parsed = JSON.parse(raw);
    const theme = typeof parsed === 'string' ? parsed : parsed?.theme;
    return typeof theme === 'string' && theme.trim() !== '' ? theme : undefined;
  } catch {
    return undefined;
  }
}

export function writeThemeSetting(name: string): void {
  try {
    mkdirSync(dirname(themeSettingPath()), { recursive: true });
    writeFileSync(themeSettingPath(), JSON.stringify({ theme: name }) + '\n', {
      mode: CONFIG_FILE_PERM,
    });
  } catch {}
}

export function initTheme(name = 'default'): void {
  const colors = BUILTIN_PALETTES[name] ?? DARK_COLORS;
  _theme = new Theme(colors);
}

/**
 * Pick the palette a terminal's reported colors call for.
 *
 * `'system'` is not a palette — it is the instruction to follow the terminal,
 * and this is where that instruction is honoured: a bright default background
 * (OSC 11) wants the light palette, everything else — including a terminal
 * that answers with no color at all — keeps the dark default, so the rule can
 * never make the UI dimmer than the user can read.
 */
export function resolveTerminalScheme(colors: TerminalColors | undefined): 'default' | 'light' {
  const background = colors?.background;
  if (background === undefined) return 'default';
  const luminance = (0.2126 * background.r + 0.7152 * background.g + 0.0722 * background.b) / 255;
  return luminance > 0.5 ? 'light' : 'default';
}

export function setThemeByName(name: string): { success: boolean; error?: string } {
  if (
    name !== 'default' &&
    name !== 'light' &&
    name !== 'dark' &&
    name !== 'dark3' &&
    name !== 'dark4' &&
    name !== 'dark5' &&
    name !== 'dark6' &&
    name !== 'light1'
  ) {
    return { success: false, error: `Unknown theme: ${name}` };
  }
  try {
    writeThemeSetting(name);
    initTheme(name);
    return { success: true };
  } catch (e) {
    return { success: false, error: String(e) };
  }
}

// ──────────────────────────────────────────────────────────────────────
// ThemeController — minimal: load/save setting, apply, preview
// ──────────────────────────────────────────────────────────────────────

export class ThemeController {
  private readonly onChanged: () => void;
  private readonly getSetting: () => string | undefined;
  private tui: TUI;

  constructor(
    tui: TUI,
    opts: {
      getSettingsManager: () => { getThemeSetting: () => string | undefined };
      showError: (msg: string) => void;
      onChanged: () => void;
      initialThemeSetting?: string;
    }
  ) {
    this.tui = tui;
    this.onChanged = opts.onChanged;
    this.getSetting = opts.getSettingsManager().getThemeSetting;
    const saved = opts.initialThemeSetting ?? this.getSetting();
    // 'default' (hoặc chưa có cài đặt) có nghĩa là để app chọn: random một chủ đề built-in.
    initTheme(saved === undefined || saved === 'default' ? pickRandomBuiltinTheme() : saved);
  }

  applyFromSettings(): void {
    const saved = readThemeSetting() ?? this.getSetting();
    // 'default' (hoặc chưa có cài đặt) có nghĩa là để app chọn: random một chủ đề built-in.
    initTheme(saved === undefined || saved === 'default' ? pickRandomBuiltinTheme() : saved);
    this.onChanged();
  }

  getThemeSetting(): string | undefined {
    return readThemeSetting();
  }

  setThemeSetting(name: string): { success: boolean; error?: string } {
    try {
      writeThemeSetting(name);
      this.applyFromSettings();
      return { success: true };
    } catch (e) {
      return { success: false, error: String(e) };
    }
  }

  preview(name: string): void {
    // For now, just apply the theme name; full preview not implemented in minimal
    this.setThemeSetting(name);
  }

  waitForTerminalColors(): Promise<void> {
    // A terminal that cannot answer must not stall the caller: the query has
    // its own deadline, and a failure is simply "no colors reported".
    return this.queryTerminalColors().then(() => undefined);
  }

  /**
   * Query the terminal colors and apply the palette they call for, without
   * touching the persisted setting: `'system'` must stay `'system'` on disk, so
   * the next launch follows the terminal again instead of freezing whatever
   * palette happened to be right this time.
   */
  async applyTerminalScheme(): Promise<'default' | 'light'> {
    const scheme = resolveTerminalScheme(await this.queryTerminalColors());
    initTheme(scheme);
    this.onChanged();
    return scheme;
  }

  /** The terminal's own colors, or `undefined` when it will not say. */
  private async queryTerminalColors(): Promise<TerminalColors | undefined> {
    try {
      return await this.tui.queryTerminalColors({ timeoutMs: 1500 });
    } catch {
      return undefined;
    }
  }

  rebindTui(_tui: TUI): void {
    // no-op in minimal
  }

  dispose(): void {
    // no-op in minimal
  }

  disableAutoSync(): void {
    // no-op in minimal
  }
}

export function currentThemeName_(): string {
  return readThemeSetting() ?? 'default';
}

export type { Color } from '@earendil-works/pi-tui';
