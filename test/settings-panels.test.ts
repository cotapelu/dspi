import { describe, expect, it, vi } from 'vitest';
import { stripVTControlCharacters } from 'node:util';
import { openSettingsSubmenu } from '../src/interactive-mode/settings-panels.ts';
import type { UIContext } from '../src/interactive-mode/ui-types.ts';
import type { SteppedSubmenu } from '../src/interactive-mode/components/settings-submenu.ts';

const plain = (value: string) => stripVTControlCharacters(value);

const ENTER = '\r';
const ESC = '\x1b';

function makeCtx() {
  const raw = {
    add: vi.fn(),
    dismissPanel: vi.fn(),
    showPanel: vi.fn(),
  };
  return { ctx: raw as unknown as UIContext, raw };
}

function shown(panel: SteppedSubmenu, width = 100): string {
  return plain(panel.render(width).join('\n'));
}

describe('openSettingsSubmenu', () => {
  it('shows the first settings group with its options', async () => {
    const { ctx, raw } = makeCtx();
    await openSettingsSubmenu(ctx);
    expect(raw.showPanel).toHaveBeenCalledTimes(1);
    const panel = raw.showPanel.mock.calls[0]?.[0] as SteppedSubmenu;
    const text = shown(panel);
    expect(text).toContain('Step 1/4');
    expect(text).toContain('Editor Settings');
    expect(text).toContain('Editor padding');
    expect(text).toContain('Autocomplete max visible');
  });

  it('walks all four groups and announces the completed context', async () => {
    const { ctx, raw } = makeCtx();
    await openSettingsSubmenu(ctx);
    const panel = raw.showPanel.mock.calls[0]?.[0] as SteppedSubmenu;
    for (const group of [
      'Editor Settings',
      'Session Settings',
      'Display Settings',
      'Advanced Settings',
    ]) {
      expect(shown(panel)).toContain(group);
      panel.handleInput(ENTER);
    }
    expect(raw.add).toHaveBeenCalledTimes(1);
    const label = raw.add.mock.calls[0]?.[0] as string;
    expect(label).toBe('Settings Submenu');
    expect(raw.add.mock.calls[0]?.[1]).toContain('editorPadding');
    expect(raw.dismissPanel).toHaveBeenCalledTimes(1);
  });

  it('cancels the whole submenu with Escape on the first step', async () => {
    const { ctx, raw } = makeCtx();
    await openSettingsSubmenu(ctx);
    const panel = raw.showPanel.mock.calls[0]?.[0] as SteppedSubmenu;
    panel.handleInput(ESC);
    expect(raw.dismissPanel).toHaveBeenCalledTimes(1);
    expect(raw.add).not.toHaveBeenCalled();
  });

  it('goes back one step with Escape after advancing', async () => {
    const { ctx, raw } = makeCtx();
    await openSettingsSubmenu(ctx);
    const panel = raw.showPanel.mock.calls[0]?.[0] as SteppedSubmenu;
    panel.handleInput(ENTER);
    expect(shown(panel)).toContain('Session Settings');
    panel.handleInput(ESC);
    expect(shown(panel)).toContain('Editor Settings');
    expect(raw.dismissPanel).not.toHaveBeenCalled();
  });
});
