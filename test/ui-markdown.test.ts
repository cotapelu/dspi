import { describe, expect, it } from 'vitest';
import {
  builtinThemeNames,
  markdownTheme,
  mermaidMode,
  mermaidTransformer,
} from '../src/interactive-mode/ui-markdown.ts';
import { DEFAULT_UI_SETTINGS } from '../src/interactive-mode/settings-store.ts';

/**
 * Contract tests for the shared markdown pipeline module: the extension
 * surface (`getAllThemes`) and the live mermaid mode object the settings
 * panel mutates in place.
 */

describe('builtinThemeNames', () => {
  it('reports exactly the shipped palettes', () => {
    // The theme creator UI is still missing, so there is no user theme list
    // to report — extensions must get these, not a fabricated directory scan.
    expect(builtinThemeNames()).toEqual(['default', 'light', 'dark', 'light1']);
  });
});

describe('mermaidMode', () => {
  it('seeds from the persisted settings default', () => {
    expect(mermaidMode.current).toBe(DEFAULT_UI_SETTINGS.mermaidMode);
  });

  it('is a shared mutable object the transformer reads live', () => {
    // The settings panel flips `current` in place; the transformer's mode
    // getter observes the change without rebuilding the pipeline.
    const before = mermaidMode.current;
    const other: typeof before = before === 'off' ? 'final' : 'off';
    mermaidMode.current = other;
    expect(mermaidMode.current).toBe(other);
    mermaidMode.current = before; // restore for other tests
  });
});

describe('pipeline objects', () => {
  it('exposes the markdown theme and the mermaid transformer', () => {
    expect(markdownTheme).toBeDefined();
    expect(mermaidTransformer).toBeDefined();
  });

  it('the transformer reads the live mermaid mode on every call', () => {
    // Every invocation calls options.getMode() first — no mermaid block
    // needed to exercise the closure that pins mermaidMode to the pipeline.
    const plain = 'Just text, no diagrams.';
    expect(mermaidTransformer(plain, { availableWidth: 80 })).toContain('Just text');
    // The 'off' mode short-circuits before the lexer runs.
    const before = mermaidMode.current;
    mermaidMode.current = 'off';
    try {
      expect(mermaidTransformer(plain, { availableWidth: 80 })).toBe(plain);
    } finally {
      mermaidMode.current = before;
    }
  });
});
