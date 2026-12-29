/**
 * Overlay stack — panel push/pop/delegate primitives.
 *
 * Extracted from `ui-panels.ts`. Every function receives the shared `ctx`
 * object (state + layout + methods) and reads `ctx.*`, so the orchestrator
 * keeps ownership of the state while the panel code lives on its own.
 */

import type { Component, SelectItem } from '@earendil-works/pi-tui';
import { MAX_PICKER_HEIGHT, PANEL_WIDTH_OFFSET } from '../utils/constants.ts';
import type { UIContext } from './ui-types.ts';
import { SearchPicker } from './picker.ts';

/** The message a thrown value carries, for notices that must not rethrow. */
function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** A panel that can be pushed onto the overlay stack and consume keyboard input. */
export interface Panel extends Component {
  handleInput(data: string): void;
}

/** Pop one overlay (or all of them when `clearAll`). */
export function dismissPanel(ctx: UIContext, clearAll = false): void {
  if (clearAll) {
    // Close all nested overlays (e.g., provider -> model picker)
    while (ctx.overlayHandles.length > 0) {
      const handle = ctx.overlayHandles.pop();
      ctx.overlayPanels.pop();
      handle?.hide();
    }
  } else if (ctx.overlayHandles.length > 0) {
    // Close only the topmost overlay
    const handle = ctx.overlayHandles.pop();
    ctx.overlayPanels.pop();
    handle?.hide();
  }
  ctx.selecting = ctx.overlayHandles.length > 0;
  if (!ctx.selecting) ctx.tui.setFocus(ctx.editor);
  ctx.tui.requestRender();
}

/**
 * Hand a key to the panel that currently owns the screen.
 *
 * The TUI dispatches input listeners *before* the focused component and a
 * listener that returns `consume` stops the dispatch, so hiding the overlay
 * from here would strip the panel of its own cancel path: it never settles
 * the promise it owns and the caller awaiting it (approval, question, login,
 * resume-directory picker) hangs with the editor still disabled. Letting the
 * panel see the key keeps dismiss and settle symmetric. Returns false when
 * the top panel takes no keyboard input, so the caller can fall back to the
 * blunt clear-all hide.
 */
export function delegateToTopPanel(ctx: UIContext, data: string): boolean {
  const panel = ctx.overlayPanels[ctx.overlayPanels.length - 1] as Panel | undefined;
  if (panel === undefined || typeof panel.handleInput !== 'function') return false;
  panel.handleInput(data);
  return true;
}

/** Show a panel (picker, dialog) as an overlay above the editor. */
export function showPanel(ctx: UIContext, panel: Panel): void {
  ctx.selecting = true;
  ctx.programStatus.blocked('question', 'Waiting for input');
  const handle = ctx.tui.showOverlay(panel, {
    anchor: 'center',
    margin: 2,
    minWidth: 50,
    maxHeight: ctx.tui.terminal.rows - 8,
  });
  ctx.overlayHandles.push(handle);
  ctx.overlayPanels.push(panel);
  ctx.tui.setFocus(panel);
  ctx.tui.requestRender();
}

/**
 * Rows a question/approval panel may use above the always-visible status row.
 * A function (not a number) so a terminal resized while the panel is open
 * keeps the panel on screen.
 */
export function panelHeight(ctx: UIContext): number {
  return Math.max(
    1,
    ctx.tui.terminal.rows - ctx.statusContainer.render(Math.max(1, ctx.tui.terminal.columns)).length
  );
}

/** A generic searchable select list as an overlay; returns the picker. */
export function select(
  ctx: UIContext,
  items: SelectItem[],
  title: string,
  onSelect: (value: string) => void,
  selected?: string,
  searchable = true
): SearchPicker {
  const picker = new SearchPicker(
    items,
    title,
    Math.max(1, Math.min(MAX_PICKER_HEIGHT, ctx.tui.terminal.rows - PANEL_WIDTH_OFFSET)),
    selected,
    searchable
  );
  picker.onCancel = () => ctx.dismissPanel();
  picker.onSelect = (value: string) => {
    ctx.dismissPanel();
    onSelect(value);
  };
  ctx.showPanel(picker);
  return picker;
}

export { describeError };
