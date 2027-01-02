import { describe, expect, it, vi } from 'vitest';
import { stripVTControlCharacters } from 'node:util';
import { FirstTimeSetupComponent } from '../src/interactive-mode/components/first-time-setup.ts';

const ENTER = '\r';
const ESC = '\x1b';
const UP = '\x1b[A';
const DOWN = '\x1b[B';
const NEWLINE = '\n';
const plain = (value: string) => stripVTControlCharacters(value);

function makeSetup() {
  const onThemePreview = vi.fn();
  const onSubmit = vi.fn();
  const onCancel = vi.fn();
  const component = new FirstTimeSetupComponent({ onThemePreview, onSubmit, onCancel });
  return {
    component,
    onThemePreview,
    onSubmit,
    onCancel,
    shown: (width = 100) => plain(component.render(width).join('\n')),
  };
}

describe('FirstTimeSetupComponent', () => {
  it('opens on the theme step with the welcome banner and both themes', () => {
    const h = makeSetup();
    const text = h.shown();
    expect(text).toContain('Welcome to dspi.');
    expect(text).toContain('Pick a theme.');
    expect(text).toContain('Default (dark)');
    expect(text).toContain('Light');
    expect(text).not.toContain('Opt-in to anonymous usage data');
  });

  it('moves the theme selection with arrow keys and previews the choice', () => {
    const h = makeSetup();
    h.component.handleInput(DOWN);
    expect(h.onThemePreview).toHaveBeenCalledWith('light');
    h.component.handleInput(UP);
    expect(h.onThemePreview).toHaveBeenLastCalledWith('default');
  });

  it('accepts j/k as alternate navigation keys', () => {
    const h = makeSetup();
    h.component.handleInput('j');
    expect(h.onThemePreview).toHaveBeenCalledWith('light');
    h.component.handleInput('k');
    expect(h.onThemePreview).toHaveBeenLastCalledWith('default');
  });

  it('does not preview past the ends of the theme list', () => {
    const h = makeSetup();
    h.component.handleInput(UP);
    expect(h.onThemePreview).not.toHaveBeenCalled();
    h.component.handleInput(DOWN);
    h.component.handleInput(DOWN);
    expect(h.onThemePreview).toHaveBeenCalledTimes(1);
  });

  it('advances to the analytics step on confirm and submits the chosen combination', () => {
    const h = makeSetup();
    h.component.handleInput(ENTER);
    expect(h.shown()).toContain('Opt-in to anonymous usage data sharing?');
    expect(h.shown()).toContain('Share anonymous usage data');
    expect(h.shown()).toContain("Don't share");
    expect(h.onSubmit).not.toHaveBeenCalled();
    h.component.handleInput(DOWN);
    h.component.handleInput(ENTER);
    expect(h.onSubmit).toHaveBeenCalledWith({ theme: 'default', shareAnalytics: false });
  });

  it('submits the light theme with analytics enabled when going down then back up', () => {
    const h = makeSetup();
    h.component.handleInput(DOWN);
    h.component.handleInput(ENTER);
    // default analytics index 0 = share
    h.component.handleInput(ENTER);
    expect(h.onSubmit).toHaveBeenCalledWith({ theme: 'light', shareAnalytics: true });
  });

  it('also accepts a raw newline as confirm', () => {
    const h = makeSetup();
    h.component.handleInput(NEWLINE);
    expect(h.shown()).toContain('Opt-in to anonymous usage data sharing?');
  });

  it('clamps the analytics selection within its two options', () => {
    const h = makeSetup();
    h.component.handleInput(ENTER);
    h.component.handleInput(DOWN);
    h.component.handleInput(DOWN);
    h.component.handleInput(ENTER);
    expect(h.onSubmit).toHaveBeenCalledWith({ theme: 'default', shareAnalytics: false });
  });

  it('cancels on Escape at either step', () => {
    const h = makeSetup();
    h.component.handleInput(ESC);
    expect(h.onCancel).toHaveBeenCalledTimes(1);
    h.component.handleInput(ENTER);
    h.component.handleInput(ESC);
    expect(h.onCancel).toHaveBeenCalledTimes(2);
  });

  it('rebuilds the dialog on invalidate', () => {
    const h = makeSetup();
    expect(() => h.component.invalidate()).not.toThrow();
    expect(h.shown()).toContain('Pick a theme.');
  });

  it('ignores unrelated keys', () => {
    const h = makeSetup();
    h.component.handleInput('x');
    expect(h.onThemePreview).not.toHaveBeenCalled();
    expect(h.onCancel).not.toHaveBeenCalled();
    expect(h.onSubmit).not.toHaveBeenCalled();
  });
});
