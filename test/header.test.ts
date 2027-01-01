import { describe, expect, it, vi } from 'vitest';
import { HeaderComponent } from '../src/interactive-mode/components/header.ts';

describe('HeaderComponent', () => {
  it('defaults to compact mode with onboarding', () => {
    const header = new HeaderComponent();
    expect(header.isExpanded()).toBe(false);
    const lines = header.render(80);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((line) => typeof line === 'string')).toBe(true);
  });

  it('honors constructor options', () => {
    const header = new HeaderComponent({ expanded: true, showOnboarding: false });
    expect(header.isExpanded()).toBe(true);
  });

  it('setExpanded flips the state and invalidates the cache', () => {
    const header = new HeaderComponent();
    const before = header.render(80);
    header.setExpanded(true);
    expect(header.isExpanded()).toBe(true);
    const after = header.render(80);
    expect(after).not.toBe(before);
  });

  it('caches render lines per width and rebuilds on new width', () => {
    const header = new HeaderComponent();
    const first = header.render(80);
    expect(header.render(80)).toBe(first);
    const wide = header.render(100);
    expect(wide).not.toBe(first);
    expect(header.render(100)).toBe(wide);
  });

  it('invalidate clears the cache', () => {
    const header = new HeaderComponent();
    const first = header.render(80);
    header.invalidate();
    expect(header.render(80)).not.toBe(first);
  });

  it('expanded mode shows the full hint list, compact mode the condensed line', () => {
    const expanded = new HeaderComponent({ expanded: true, showOnboarding: false });
    const expandedText = expanded.render(120).join('\n');
    expect(expandedText).toContain('to exit (empty)');
    expect(expandedText).toContain('to queue follow-up');

    const compact = new HeaderComponent({ showOnboarding: false });
    const compactText = compact.render(120).join('\n');
    expect(compactText).toContain('clear/exit');
    expect(compactText).not.toContain('to queue follow-up');
  });

  it('shows the onboarding paragraph only when enabled', () => {
    const withOnboarding = new HeaderComponent({ expanded: true, showOnboarding: true });
    expect(withOnboarding.render(120).join('\n')).toContain('standalone TUI');

    const without = new HeaderComponent({ expanded: true, showOnboarding: false });
    expect(without.render(120).join('\n')).not.toContain('standalone TUI');
  });

  it('ignores mouse events that are not left clicks', () => {
    const header = new HeaderComponent();
    expect(header.handleMouse?.({ type: 'press', button: 'left' })).toBeUndefined();
    expect(header.handleMouse?.({ type: 'click', button: 'right' })).toBeUndefined();
    expect(header.isExpanded()).toBe(false);
  });

  it('toggles expansion on left click and reports it through onToggle', () => {
    const header = new HeaderComponent();
    const onToggle = vi.fn();
    header.onToggle = onToggle;
    const result = header.handleMouse?.({ type: 'click', button: 'left' });
    expect(result).toEqual({ handled: true });
    expect(header.isExpanded()).toBe(true);
    expect(onToggle).toHaveBeenCalledWith(true);

    header.handleMouse?.({ type: 'click', button: 'left' });
    expect(header.isExpanded()).toBe(false);
    expect(onToggle).toHaveBeenLastCalledWith(false);
  });

  it('toggles without a listener attached', () => {
    const header = new HeaderComponent();
    header.handleMouse?.({ type: 'click', button: 'left' });
    expect(header.isExpanded()).toBe(true);
  });
});
