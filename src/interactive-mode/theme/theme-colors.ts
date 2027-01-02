/**
 * Theme color tables — the token registry and the built-in palettes, split
 * out of ./theme.ts. Pure data: no I/O, no state.
 *
 * Palette data tables live in ./theme-palettes.ts (dark palettes) and
 * ./theme-light.ts (light palettes + registry), kept separate so each source
 * module stays under the project MAX_FILE_LINES limit (500). This module
 * re-exports them so the public API is unchanged for ./theme.ts and any other
 * importer.
 */

// ──────────────────────────────────────────────────────────────────────
// Token Registry — định nghĩa tên token, slot fg/bg
// ──────────────────────────────────────────────────────────────────────

interface TokenDescriptor {
  slot: 'foreground' | 'background';
}

export const THEME_TOKENS: Record<string, TokenDescriptor> = {
  // Foreground
  accent: { slot: 'foreground' },
  border: { slot: 'foreground' },
  borderAccent: { slot: 'foreground' },
  borderMuted: { slot: 'foreground' },
  success: { slot: 'foreground' },
  error: { slot: 'foreground' },
  warning: { slot: 'foreground' },
  muted: { slot: 'foreground' },
  dim: { slot: 'foreground' },
  text: { slot: 'foreground' },
  thinkingText: { slot: 'foreground' },
  mdHeading: { slot: 'foreground' },
  mdLink: { slot: 'foreground' },
  mdLinkUrl: { slot: 'foreground' },
  mdCode: { slot: 'foreground' },
  mdCodeBlock: { slot: 'foreground' },
  mdCodeBlockBorder: { slot: 'foreground' },
  mdQuote: { slot: 'foreground' },
  mdQuoteBorder: { slot: 'foreground' },
  mdHr: { slot: 'foreground' },
  mdListBullet: { slot: 'foreground' },
  syntaxString: { slot: 'foreground' },
  // Background
  selectedBg: { slot: 'background' },
  searchMatchBg: { slot: 'background' },
  userMessageBg: { slot: 'background' },
  userMessageText: { slot: 'foreground' },
  assistantMessageBg: { slot: 'background' },
  customMessageBg: { slot: 'background' },
  customMessageText: { slot: 'foreground' },
  customMessageLabel: { slot: 'foreground' },
  reasoningBg: { slot: 'background' },
  toolPendingBg: { slot: 'background' },
  toolSuccessBg: { slot: 'background' },
  toolErrorBg: { slot: 'background' },
  toolTitle: { slot: 'foreground' },
  toolOutput: { slot: 'foreground' },
  toolDiffAdded: { slot: 'foreground' },
  toolDiffRemoved: { slot: 'foreground' },
  bashMode: { slot: 'foreground' },
  bashSuccess: { slot: 'foreground' },
} as const;

export type ThemeTokenName = keyof typeof THEME_TOKENS;

// ──────────────────────────────────────────────────────────────────────
// Re-export built-in palettes (data lives in ./theme-palettes.ts and
// ./theme-light.ts)
// ──────────────────────────────────────────────────────────────────────

export {
  DARK_COLORS,
  DARK_COLORS_1,
  DARK_COLORS_2,
  DARK_COLORS_3,
  DARK_COLORS_4,
  DARK_COLORS_5,
  DARK_COLORS_6,
} from './theme-palettes.ts';
export { LIGHT_COLORS, LIGHT_COLORS_1, BUILTIN_COLORS, BUILTIN_PALETTES } from './theme-light.ts';
