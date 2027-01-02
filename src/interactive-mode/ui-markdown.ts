/**
 * Markdown pipeline shared by the TUI, extracted from `ui.ts` so the
 * orchestrator, the wiring module, and the runtime services can all reach it
 * without an import cycle.
 */

import { theme as themeProxy, getMarkdownTheme } from './theme.ts';
import { createMermaidMarkdownTransformer } from './components/mermaid.ts';
import { DEFAULT_UI_SETTINGS } from './settings-store.ts';

export const markdownTheme = getMarkdownTheme();

/**
 * Live Mermaid rendering mode. Read by the transformer on every render, so a
 * settings change applies without rebuilding the pipeline; seeded from the
 * persisted `UiSettings` when the UI starts.
 * Uses a shared mutable object so settings changes propagate to the transformer.
 */
export const mermaidMode = { current: DEFAULT_UI_SETTINGS.mermaidMode };

/** Mermaid diagram transformer for assistant/user messages. */
export const mermaidTransformer = createMermaidMarkdownTransformer({
  getMode: () => mermaidMode.current,
  theme: themeProxy,
});

/**
 * The palettes this build ships. The theme creator UI is still missing
 * (see AGENTS.md "Remaining"), so there is no user theme list to report —
 * an extension asking for `getAllThemes()` gets exactly these rather than
 * a fabricated directory scan.
 */
export function builtinThemeNames(): string[] {
  return ['default', 'light', 'dark', 'light1'];
}
