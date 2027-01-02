import { afterEach, describe, expect, it, vi } from 'vitest';
import { stripVTControlCharacters } from 'node:util';
import { UserMessageSelectorComponent } from '../src/interactive-mode/components/user-message-selector.ts';
import { AUTO_CANCEL_MS } from '../src/utils/constants.ts';

const ENTER = '\r';
const ESC = '\x1b';
const UP = '\x1b[A';
const DOWN = '\x1b[B';
const PAGE_UP = '\x1b[5~';
const PAGE_DOWN = '\x1b[6~';

const plain = (value: string) => stripVTControlCharacters(value);

const MESSAGES = [
  { id: 'm1', text: 'first message' },
  { id: 'm2', text: 'second message' },
  { id: 'm3', text: 'third message' },
];

function makeSelector(
  messages = MESSAGES,
  initialSelectedId?: string
): {
  component: UserMessageSelectorComponent;
  onSelect: ReturnType<typeof vi.fn>;
  onCancel: ReturnType<typeof vi.fn>;
  press: (key: string) => void;
  shown: (width?: number) => string;
} {
  const onSelect = vi.fn();
  const onCancel = vi.fn();
  const component = new UserMessageSelectorComponent(
    messages,
    onSelect,
    onCancel,
    initialSelectedId
  );
  return {
    component,
    onSelect,
    onCancel,
    press: (key) => component.getMessageList().handleInput(key),
    shown: (width = 100) => plain(component.render(width).join('\n')),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('UserMessageSelectorComponent rendering', () => {
  it('renders the header and every message with its position metadata', () => {
    const { shown } = makeSelector();
    const text = shown();
    expect(text).toContain('Fork from Message');
    expect(text).toContain('Select a user message');
    expect(text).toContain('first message');
    expect(text).toContain('Message 1 of 3');
    expect(text).toContain('Message 3 of 3');
    expect(text).toContain('›');
  });

  it('defaults the selection to the most recent message', () => {
    const { press, onSelect } = makeSelector();
    press(ENTER);
    expect(onSelect).toHaveBeenCalledWith('m3');
  });

  it('selects the initial message when its id exists', () => {
    const { press, onSelect } = makeSelector(MESSAGES, 'm1');
    press(ENTER);
    expect(onSelect).toHaveBeenCalledWith('m1');
  });

  it('falls back to the newest message when the initial id is unknown', () => {
    const { press, onSelect } = makeSelector(MESSAGES, 'missing');
    press(ENTER);
    expect(onSelect).toHaveBeenCalledWith('m3');
  });

  it('normalizes newlines and truncates long messages to the width', () => {
    const { shown } = makeSelector([{ id: 'm1', text: 'line one\nline two' }]);
    const text = shown(20);
    expect(text).toContain('line one line two');
    expect(text).not.toContain('\nline two');
  });

  it('shows an empty state when there are no user messages', () => {
    const { shown } = makeSelector([]);
    expect(shown()).toContain('No user messages found');
  });

  it('renders a scroll indicator when the window is clipped', () => {
    const many = Array.from({ length: 15 }, (_v, i) => ({ id: `m${i}`, text: `msg ${i}` }));
    const { shown } = makeSelector(many, 'm0');
    const text = shown();
    expect(text).toContain('(1/15)');
  });
});

describe('UserMessageSelectorComponent navigation', () => {
  it('moves up and down with wrap-around', () => {
    const { press, onSelect } = makeSelector();
    // starts on the newest (index 2)
    press(UP);
    press(ENTER);
    expect(onSelect).toHaveBeenLastCalledWith('m2');
    press(DOWN);
    press(DOWN);
    press(ENTER);
    expect(onSelect).toHaveBeenLastCalledWith('m1');
    press(UP);
    press(ENTER);
    expect(onSelect).toHaveBeenLastCalledWith('m3');
  });

  it('pages with page keys', () => {
    const many = Array.from({ length: 25 }, (_v, i) => ({ id: `m${i}`, text: `msg ${i}` }));
    const { press, onSelect } = makeSelector(many, 'm0');
    press(PAGE_DOWN);
    press(ENTER);
    expect(onSelect).toHaveBeenCalledWith('m10');
  });

  it('ignores page navigation on an empty list', () => {
    const { press, onSelect, onCancel } = makeSelector([]);
    press(PAGE_DOWN);
    press(ENTER);
    expect(onSelect).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('cancels on Escape', () => {
    const { press, onCancel } = makeSelector();
    press(ESC);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('does not throw when selection has no callback', () => {
    const component = new UserMessageSelectorComponent(
      MESSAGES,
      () => {},
      () => {}
    );
    const list = component.getMessageList();
    list.onSelect = undefined;
    list.onCancel = undefined;
    expect(() => {
      list.handleInput(ENTER);
      list.handleInput(ESC);
    }).not.toThrow();
  });
});

describe('UserMessageSelectorComponent lifecycle', () => {
  it('auto-cancels shortly after opening with no messages', () => {
    vi.useFakeTimers();
    const { onCancel } = makeSelector([]);
    expect(onCancel).not.toHaveBeenCalled();
    vi.advanceTimersByTime(AUTO_CANCEL_MS);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('does not auto-cancel when messages exist', () => {
    vi.useFakeTimers();
    const { onCancel } = makeSelector();
    vi.advanceTimersByTime(AUTO_CANCEL_MS * 5);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('dispose clears the auto-cancel timer and is idempotent', () => {
    vi.useFakeTimers();
    const { component, onCancel } = makeSelector([]);
    component.dispose();
    component.dispose();
    vi.advanceTimersByTime(AUTO_CANCEL_MS);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('invalidate is a safe no-op for the list', () => {
    const { component } = makeSelector();
    expect(() => component.getMessageList().invalidate()).not.toThrow();
  });
});
