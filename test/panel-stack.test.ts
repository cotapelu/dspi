import { describe, expect, it, vi } from 'vitest';
import { SearchPicker } from '../src/interactive-mode/picker.ts';
import {
  delegateToTopPanel,
  describeError,
  dismissPanel,
  panelHeight,
  select,
  showPanel,
  type Panel,
} from '../src/interactive-mode/panel-stack.ts';
import type { UIContext } from '../src/interactive-mode/ui-types.ts';

interface TestPanel extends Panel {
  hidden: number;
  hide(): void;
}

function makePanel(handleInput?: (data: string) => void): TestPanel {
  let hidden = 0;
  return {
    handleInput,
    get hidden() {
      return hidden;
    },
    hide() {
      hidden += 1;
    },
    render() {
      return [];
    },
    focused: false,
  } as unknown as TestPanel;
}

function makeCtx(overrides: { rows?: number; columns?: number; statusLines?: string[] } = {}) {
  const raw = {
    overlayHandles: [] as { hide: () => void }[],
    overlayPanels: [] as Panel[],
    selecting: false,
    editor: { kind: 'editor' },
    tui: {
      showOverlay: vi.fn().mockReturnValue({ hide: vi.fn() }),
      setFocus: vi.fn(),
      requestRender: vi.fn(),
      terminal: { rows: overrides.rows ?? 30, columns: overrides.columns ?? 80 },
    },
    programStatus: { blocked: vi.fn(), working: vi.fn(), idle: vi.fn(), done: vi.fn() },
    statusContainer: { render: vi.fn().mockReturnValue(overrides.statusLines ?? ['a', 'b', 'c']) },
    dismissPanel: vi.fn(),
    showPanel: vi.fn(),
  };
  return { ctx: raw as unknown as UIContext, raw };
}

describe('describeError', () => {
  it('uses the message of Error values', () => {
    expect(describeError(new Error('boom'))).toBe('boom');
  });

  it('stringifies non-Error values', () => {
    expect(describeError('plain')).toBe('plain');
    expect(describeError(42)).toBe('42');
  });
});

describe('dismissPanel', () => {
  it('closes every overlay when clearAll is set', () => {
    const { ctx, raw } = makeCtx();
    const first = makePanel();
    const second = makePanel();
    raw.overlayHandles.push({ hide: () => first.hide() }, { hide: () => second.hide() });
    raw.overlayPanels.push(first, second);

    dismissPanel(ctx, true);

    expect(first.hidden).toBe(1);
    expect(second.hidden).toBe(1);
    expect(raw.overlayHandles).toHaveLength(0);
    expect(raw.overlayPanels).toHaveLength(0);
    expect(raw.selecting).toBe(false);
    expect(raw.tui.setFocus).toHaveBeenCalledWith(raw.editor);
    expect(raw.tui.requestRender).toHaveBeenCalled();
  });

  it('closes only the top overlay and keeps selecting while panels remain', () => {
    const { ctx, raw } = makeCtx();
    const first = makePanel();
    const second = makePanel();
    raw.overlayHandles.push({ hide: () => first.hide() }, { hide: () => second.hide() });
    raw.overlayPanels.push(first, second);

    dismissPanel(ctx);

    expect(second.hidden).toBe(1);
    expect(first.hidden).toBe(0);
    expect(raw.overlayPanels).toEqual([first]);
    expect(raw.selecting).toBe(true);
    expect(raw.tui.setFocus).not.toHaveBeenCalled();
    expect(raw.tui.requestRender).toHaveBeenCalled();
  });

  it('restores editor focus when the last overlay closes', () => {
    const { ctx, raw } = makeCtx();
    raw.overlayHandles.push({ hide: vi.fn() });
    raw.overlayPanels.push(makePanel());

    dismissPanel(ctx);

    expect(raw.selecting).toBe(false);
    expect(raw.tui.setFocus).toHaveBeenCalledWith(raw.editor);
  });

  it('is safe on an empty stack', () => {
    const { ctx, raw } = makeCtx();
    dismissPanel(ctx);
    expect(raw.tui.setFocus).toHaveBeenCalledWith(raw.editor);
    expect(raw.tui.requestRender).toHaveBeenCalled();
  });
});

describe('delegateToTopPanel', () => {
  it('returns false with no panel on top', () => {
    const { ctx } = makeCtx();
    expect(delegateToTopPanel(ctx, 'x')).toBe(false);
  });

  it('returns false when the top panel takes no keyboard input', () => {
    const { ctx, raw } = makeCtx();
    raw.overlayPanels.push(makePanel(undefined));
    expect(delegateToTopPanel(ctx, 'x')).toBe(false);
  });

  it('forwards the key to the top panel and reports consumption', () => {
    const { ctx, raw } = makeCtx();
    const handleInput = vi.fn();
    raw.overlayPanels.push(makePanel(handleInput));
    expect(delegateToTopPanel(ctx, '\r')).toBe(true);
    expect(handleInput).toHaveBeenCalledWith('\r');
  });
});

describe('showPanel', () => {
  it('pushes the overlay, blocks status, and focuses the panel', () => {
    const { ctx, raw } = makeCtx({ rows: 30 });
    const panel = makePanel();
    showPanel(ctx, panel);
    expect(raw.selecting).toBe(true);
    expect(raw.programStatus.blocked).toHaveBeenCalledWith('question', 'Waiting for input');
    expect(raw.tui.showOverlay).toHaveBeenCalledWith(panel, {
      anchor: 'center',
      margin: 2,
      minWidth: 50,
      maxHeight: 22,
    });
    expect(raw.overlayHandles).toHaveLength(1);
    expect(raw.overlayPanels).toEqual([panel]);
    expect(raw.tui.setFocus).toHaveBeenCalledWith(panel);
    expect(raw.tui.requestRender).toHaveBeenCalled();
  });
});

describe('panelHeight', () => {
  it('reserves the status row height above the panel', () => {
    const { ctx } = makeCtx({ rows: 30, statusLines: ['a', 'b', 'c'] });
    expect(panelHeight(ctx)).toBe(27);
  });

  it('never drops below one row on tiny terminals', () => {
    const { ctx } = makeCtx({ rows: 3, statusLines: ['a', 'b', 'c', 'd', 'e'] });
    expect(panelHeight(ctx)).toBe(1);
  });
});

describe('select', () => {
  it('builds a searchable picker, wires its callbacks, and shows it', () => {
    const { ctx, raw } = makeCtx({ rows: 40 });
    const onSelect = vi.fn();
    const picker = select(ctx, [{ value: 'a', label: 'A' }], 'Pick', onSelect, 'a', true);

    expect(picker).toBeInstanceOf(SearchPicker);
    expect(raw.showPanel).toHaveBeenCalledWith(picker);

    picker.onSelect?.('a');
    expect(raw.dismissPanel).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('a');
  });

  it('cancel routes through the context dismiss', () => {
    const { ctx, raw } = makeCtx();
    const picker = select(ctx, [], 'Pick', vi.fn());
    picker.onCancel?.();
    expect(raw.dismissPanel).toHaveBeenCalled();
  });
});
