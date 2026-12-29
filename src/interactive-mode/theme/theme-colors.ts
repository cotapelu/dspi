/**
 * Theme color tables — the token registry and the built-in palettes, split
 * out of ./theme.ts. Pure data: no I/O, no state.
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
// Built-in Theme (mặc định) — một theme duy nhất, dark
// ──────────────────────────────────────────────────────────────────────

export const BUILTIN_COLORS: Record<string, string> = {
  // Foreground
  accent: '#c49a56',
  border: '#32302f',
  borderAccent: '#504945',
  borderMuted: '#32302f',
  success: '#87a987',
  error: '#c1666b',
  warning: '#b89052',
  muted: '#8f887b',
  dim: '#665c54',
  text: '#d3c6aa',
  thinkingText: '#8f887b',
  mdHeading: '#c49a56',
  mdLink: '#7daea3',
  mdLinkUrl: '#757168',
  mdCode: '#d3869b',
  mdCodeBlock: '#d3c6aa',
  mdCodeBlockBorder: '#32302f',
  mdQuote: '#8f887b',
  mdQuoteBorder: '#504945',
  mdHr: '#32302f',
  mdListBullet: '#c49a56',
  syntaxString: '#a9b665',
  // Background
  selectedBg: '#3c3836',
  searchMatchBg: '#504945',
  userMessageBg: '#282828',
  userMessageText: '#ebdbb2',
  assistantMessageBg: '',
  assistantMessageText: '#d3c6aa',
  customMessageBg: '#1d2021',
  customMessageText: '#d3c6aa',
  customMessageLabel: '#c49a56',
  reasoningBg: '',
  toolPendingBg: '#1d2021',
  toolSuccessBg: '#1e231e',
  toolErrorBg: '#271c1b',
  toolTitle: '#a9b665',
  toolOutput: '#757168',
  toolDiffAdded: '#a9b665',
  toolDiffRemoved: '#c1666b',
  bashMode: '#8f887b',
  bashSuccess: '#87a987',
};

export const LIGHT_COLORS: Record<string, string> = {
  // Foreground
  accent: '#4d6bfe',
  border: '',
  borderAccent: '#4d6bfe',
  borderMuted: '#b0b0b0',
  success: '#2e8b57',
  error: '#cc3333',
  warning: '#b8860b',
  muted: '#5a5a5a',
  dim: '#8a8a8a',
  text: '',
  thinkingText: '#5a7a9a',
  mdHeading: '#4d6bfe',
  mdLink: '#4d6bfe',
  mdLinkUrl: '#5a5a5a',
  mdCode: '#2a6a9a',
  mdCodeBlock: '#333333',
  mdCodeBlockBorder: '#b0b0b0',
  mdQuote: '#5a5a5a',
  mdQuoteBorder: '#b0b0b0',
  mdHr: '#8a8a8a',
  mdListBullet: '#4d6bfe',
  syntaxString: '#2e8b57',
  // Background
  selectedBg: '#4d6bfe',
  searchMatchBg: '#4d6bfe',
  userMessageBg: '#e8edf5',
  userMessageText: '#1a3a6a',
  assistantMessageBg: '',
  customMessageBg: '#e8e8f0',
  customMessageText: '#333344',
  customMessageLabel: '#4d6bfe',
  toolPendingBg: '#f0f0f5',
  toolSuccessBg: '#e8f5e8',
  toolErrorBg: '#f5e8e8',
  toolTitle: '#4d6bfe',
  toolOutput: '#333333',
  toolDiffAdded: '#2e8b57',
  toolDiffRemoved: '#cc3333',
  bashMode: '#5a5a5a',
  bashSuccess: '#8a8a8a',
};
