import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProcessTerminal, TuiMainScreen, visibleWidth } from '@earendil-works/pi-tui';
import { CustomEditor } from '../src/interactive-mode/components/custom-editor.ts';
import { editorBorder } from '../src/interactive-mode/presentation.ts';
import type { KeybindingsManager } from '../src/interactive-mode/keybindings.ts';

/**
 * Unit tests for the app-keybinding editor. The keybinding field is public,
 * so the matcher is stubbed with an action→key map — every branch of the
 * dispatch order becomes reachable with deterministic data. The real pi-tui
 * Editor runs underneath (same construction pattern as presentation.test.ts).
 */

const identity = (text: string) => text;
const theme = {
  borderColor: editorBorder,
  selectList: {
    selectedPrefix: identity,
    selectedText: identity,
    description: identity,
    scrollInfo: identity,
    noMatch: identity,
  },
};

let editor: CustomEditor | undefined;

function makeEditor(options: { embedWorkingStatus?: boolean } = {}): CustomEditor {
  editor = new CustomEditor(new TuiMainScreen(new ProcessTerminal()), theme, options);
  return editor;
}

/** Replace the matcher with an action→data map (the real manager stays off). */
function stubKeys(target: CustomEditor, map: Record<string, string>): void {
  target.keybindings = {
    matches: (data: string, action: string) => map[action] === data,
  } as unknown as KeybindingsManager;
}

afterEach(() => {
  editor = undefined;
  vi.restoreAllMocks();
});

describe('handleInput dispatch order', () => {
  it('lets an extension shortcut claim the key first', () => {
    const target = makeEditor();
    stubKeys(target, { 'app.thinking.toggle': 'K1' });
    const onExtensionShortcut = vi.fn(() => true);
    target.onExtensionShortcut = onExtensionShortcut;
    const thinking = vi.fn();
    target.onAction('app.thinking.toggle', thinking);

    target.handleInput('K1');

    expect(onExtensionShortcut).toHaveBeenCalledWith('K1');
    expect(thinking).not.toHaveBeenCalled();
    expect(target.getText()).toBe(''); // the editor never saw the key
  });

  it('routes the paste-image binding to onPasteImage', () => {
    const target = makeEditor();
    stubKeys(target, { 'app.clipboard.pasteImage': 'K1' });
    const onPasteImage = vi.fn();
    target.onPasteImage = onPasteImage;
    target.handleInput('K1');
    expect(onPasteImage).toHaveBeenCalledOnce();
    expect(target.getText()).toBe('');
  });

  it('passes autocomplete page keys to the editor even though they are app keys', () => {
    const target = makeEditor();
    stubKeys(target, {
      'tui.select.pageDown': 'K1',
      'app.thinking.cycle': 'K1',
    });
    const spy = vi.spyOn(target, 'isShowingAutocomplete').mockReturnValue(true);
    const cycling = vi.fn();
    target.onAction('app.thinking.cycle', cycling);

    target.handleInput('K1');

    expect(spy).toHaveBeenCalled();
    expect(cycling).not.toHaveBeenCalled();
  });

  it('fires the escape handler when autocomplete is closed', () => {
    const target = makeEditor();
    stubKeys(target, { 'app.interrupt': 'ESC' });
    vi.spyOn(target, 'isShowingAutocomplete').mockReturnValue(false);
    const onEscape = vi.fn();
    target.onEscape = onEscape;
    target.handleInput('ESC');
    expect(onEscape).toHaveBeenCalledOnce();
  });

  it('falls back to the registered interrupt handler, then to the editor', () => {
    const registered = makeEditor();
    stubKeys(registered, { 'app.interrupt': 'ESC' });
    vi.spyOn(registered, 'isShowingAutocomplete').mockReturnValue(false);
    const interruptHandler = vi.fn();
    registered.onAction('app.interrupt', interruptHandler);
    registered.handleInput('ESC');
    expect(interruptHandler).toHaveBeenCalledOnce();

    // No handler anywhere: escape still consumes at this layer (super sees it)
    // and must not throw.
    const bare = makeEditor();
    stubKeys(bare, { 'app.interrupt': 'ESC' });
    vi.spyOn(bare, 'isShowingAutocomplete').mockReturnValue(false);
    expect(() => bare.handleInput('ESC')).not.toThrow();
  });

  it('passes escape to the editor while autocomplete is open', () => {
    const target = makeEditor();
    stubKeys(target, { 'app.interrupt': 'ESC' });
    vi.spyOn(target, 'isShowingAutocomplete').mockReturnValue(true);
    const onEscape = vi.fn();
    target.onEscape = onEscape;
    target.handleInput('ESC');
    expect(onEscape).not.toHaveBeenCalled();
  });

  it('fires Ctrl+D only on an empty draft', () => {
    const target = makeEditor();
    // The real ctrl+d byte: when the draft is non-empty the key falls through
    // to the editor, which consumes it as delete-char-forward.
    stubKeys(target, { 'app.exit': '\x04' });
    const onCtrlD = vi.fn();
    target.onCtrlD = onCtrlD;

    target.handleInput('\x04'); // empty draft → exit fires
    expect(onCtrlD).toHaveBeenCalledOnce();

    const typed = makeEditor();
    stubKeys(typed, { 'app.exit': '\x04' });
    const exitHandler = vi.fn();
    typed.onAction('app.exit', exitHandler);
    typed.setText('abc');
    typed.handleInput('\x04'); // non-empty → falls through to the editor
    expect(exitHandler).not.toHaveBeenCalled();
    // [pi-tui upstream: whether ctrl+d forward-deletes depends on the editor's
    // focus state, which this harness does not activate. CustomEditor's
    // contract — exit does NOT fire on a non-empty draft — is what is pinned.]
  });

  it('gives explicit history bindings precedence over app actions', () => {
    const target = makeEditor();
    stubKeys(target, {
      'tui.editor.historyPrevious': 'K1',
      'app.thinking.toggle': 'K1',
    });
    const thinking = vi.fn();
    target.onAction('app.thinking.toggle', thinking);
    target.handleInput('K1');
    expect(thinking).not.toHaveBeenCalled();
  });

  it('runs registered app actions for other keys', () => {
    const target = makeEditor();
    stubKeys(target, { 'app.thinking.toggle': 'K1' });
    const thinking = vi.fn();
    target.onAction('app.thinking.toggle', thinking);
    target.handleInput('K1');
    expect(thinking).toHaveBeenCalledOnce();
  });

  it('passes unhandled keys to the editor', () => {
    const target = makeEditor();
    stubKeys(target, {});
    target.handleInput('a');
    target.handleInput('b');
    expect(target.getText()).toBe('ab');
  });
});

describe('renderTopBorder', () => {
  it('uses the plain border without an embedded indicator', () => {
    const target = makeEditor();
    const line = target.renderTopBorder(40, 0);
    expect(typeof line).toBe('string');
    expect(line.length).toBeGreaterThan(0);
  });

  it('embeds the working status when configured', () => {
    const target = makeEditor({ embedWorkingStatus: true });
    target.setWorkingStatusIndicator({
      renderInBorder: () => ' Working ',
      renderSpinnerInBorder: () => '◐',
    });
    const line = target.renderTopBorder(40, 0);
    // pi-tui decorates borders with NUL style markers (\u0000border:…) that
    // visibleWidth counts; strip them before measuring the visible fit.
    const visible = line.replace(/\x1b\[[0-9;]*m/g, '').replaceAll('\u0000border:', '');
    expect(visibleWidth(visible)).toBeLessThanOrEqual(40);
    expect(line).toContain('Working');
  });

  it('falls back to the plain border when the status renders empty', () => {
    const plain = makeEditor();
    const plainBorder = plain.renderTopBorder(40, 0);
    const target = makeEditor({ embedWorkingStatus: true });
    target.setWorkingStatusIndicator({
      renderInBorder: () => '',
      renderSpinnerInBorder: () => '◐',
    });
    expect(target.renderTopBorder(40, 0)).toBe(plainBorder);
  });

  it('centers the overflow label on wide borders', () => {
    const target = makeEditor({ embedWorkingStatus: true });
    target.setWorkingStatusIndicator({
      renderInBorder: () => ' Working ',
      renderSpinnerInBorder: () => '◐',
    });
    const line = target.renderTopBorder(80, 3);
    expect(line).toContain('↑ 3 more');
  });

  it('swaps to the spinner when the overflow cannot fit', () => {
    const target = makeEditor({ embedWorkingStatus: true });
    target.setWorkingStatusIndicator({
      renderInBorder: () => 'A very long working status string',
      renderSpinnerInBorder: () => '◐',
    });
    const line = target.renderTopBorder(20, 5);
    expect(line).toContain('◐');
  });

  it('handles the tightest widths without throwing', () => {
    const target = makeEditor({ embedWorkingStatus: true });
    target.setWorkingStatusIndicator({
      renderInBorder: () => 'Working',
      renderSpinnerInBorder: () => '◐',
    });
    for (const width of [1, 4, 8, 12]) {
      expect(() => target.renderTopBorder(width, 0)).not.toThrow();
    }
  });

  it('ignores non-positive widths', () => {
    const target = makeEditor({ embedWorkingStatus: true });
    target.setWorkingStatusIndicator({
      renderInBorder: () => 'Working',
      renderSpinnerInBorder: () => '◐',
    });
    expect(() => target.renderTopBorder(0, 0)).not.toThrow();
  });
});

describe('configuration', () => {
  it('defaults embedWorkingStatus to false and honours the option', () => {
    expect(makeEditor().embedWorkingStatus).toBe(false);
    expect(makeEditor({ embedWorkingStatus: true }).embedWorkingStatus).toBe(true);
  });

  it('registers and replaces action handlers', () => {
    const target = makeEditor();
    const first = vi.fn();
    const second = vi.fn();
    target.onAction('app.model.select', first);
    target.onAction('app.model.select', second); // same action replaces
    expect(target.actionHandlers.get('app.model.select')).toBe(second);
    expect(target.actionHandlers.get('app.model.select')).not.toBe(first);
  });
});
