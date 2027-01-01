import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProcessTerminal, TUI } from '@earendil-works/pi-tui';
import open from 'open';
import {
  DEFAULT_FULLSCREEN_WHEEL_SCROLL_LINES,
  createInteractiveTui,
  createInteractiveTuiReference,
  narrowedUi,
} from '../src/interactive-mode/tui-renderer.ts';

const { altInstances, mainInstances } = vi.hoisted(() => ({
  altInstances: [] as {
    terminal: unknown;
    cursor: unknown;
    logDir: unknown;
    options: Record<string, unknown>;
  }[],
  mainInstances: [] as { terminal: unknown; cursor: unknown; logDir: unknown }[],
}));

vi.mock('@earendil-works/pi-tui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@earendil-works/pi-tui')>();
  class TuiAltScreen {
    terminal: unknown;
    cursor: unknown;
    logDir: unknown;
    options: Record<string, unknown>;
    constructor(
      terminal: unknown,
      cursor: unknown,
      logDir: unknown,
      options: Record<string, unknown>
    ) {
      this.terminal = terminal;
      this.cursor = cursor;
      this.logDir = logDir;
      this.options = options;
      altInstances.push(this);
    }
  }
  class TuiMainScreen {
    terminal: unknown;
    cursor: unknown;
    logDir: unknown;
    constructor(terminal: unknown, cursor: unknown, logDir: unknown) {
      this.terminal = terminal;
      this.cursor = cursor;
      this.logDir = logDir;
      mainInstances.push(this);
    }
  }
  return { ...actual, TuiAltScreen, TuiMainScreen };
});

vi.mock('open', () => ({ default: vi.fn() }));

const fakeTerminal = { rows: 24, columns: 80 } as unknown as ProcessTerminal;

afterEach(() => {
  altInstances.length = 0;
  mainInstances.length = 0;
  vi.restoreAllMocks();
});

describe('narrowedUi', () => {
  it('passes the host through as the declared TUI', () => {
    const host = { requestRender: vi.fn() };
    expect(narrowedUi(host as never)).toBe(host);
  });
});

describe('createInteractiveTui', () => {
  it('defaults to the main-screen renderer', () => {
    createInteractiveTui({ terminal: fakeTerminal });
    expect(mainInstances).toHaveLength(1);
    expect(altInstances).toHaveLength(0);
    expect(mainInstances[0]?.terminal).toBe(fakeTerminal);
  });

  it('forwards cursor and log directory in regular mode', () => {
    createInteractiveTui({
      terminal: fakeTerminal,
      showHardwareCursor: true,
      logDirectory: '/tmp/logs',
    });
    expect(mainInstances[0]).toMatchObject({ cursor: true, logDir: '/tmp/logs' });
  });

  it('builds the fullscreen renderer with the default wheel budget', () => {
    createInteractiveTui({ terminal: fakeTerminal, tuiMode: 'fullscreen' });
    expect(altInstances).toHaveLength(1);
    expect(altInstances[0]?.options.wheelScrollLines).toBe(DEFAULT_FULLSCREEN_WHEEL_SCROLL_LINES);
    expect(DEFAULT_FULLSCREEN_WHEEL_SCROLL_LINES).toBe(1);
  });

  it('omits the mouse option when unset and includes it when set', () => {
    createInteractiveTui({ terminal: fakeTerminal, tuiMode: 'fullscreen' });
    expect('mouse' in (altInstances[0]?.options ?? {})).toBe(false);
    createInteractiveTui({ terminal: fakeTerminal, tuiMode: 'fullscreen', mouse: true });
    expect(altInstances[1]?.options.mouse).toBe(true);
  });

  it('wires the fullscreen style and indicator functions', () => {
    createInteractiveTui({ terminal: fakeTerminal, tuiMode: 'fullscreen' });
    const options = altInstances[0]?.options ?? {};
    const matchStyle = options.searchMatchStyle as (text: string) => string;
    const currentStyle = options.searchCurrentMatchStyle as (text: string) => string;
    const navButton = options.searchNavigationButtonStyle as (
      text: string,
      hovered: boolean
    ) => string;
    const endIndicator = options.scrollToEndIndicator as () => string;

    expect(matchStyle('hit')).toContain('hit');
    expect(currentStyle('hit')).toContain('hit');
    expect(navButton('next', true)).toContain('next');
    expect(navButton('next', false)).toBe('next');
    expect(endIndicator()).toContain('Jump to latest message');
  });

  it('wraps clipboard copy into a boolean-or-message result', async () => {
    createInteractiveTui({ terminal: fakeTerminal, tuiMode: 'fullscreen' });
    const copySelection = altInstances[0]?.options.copySelection as (
      text: string
    ) => Promise<unknown>;
    const result = await copySelection('payload');
    // The real clipboard layer either succeeds (true) or reports its failure message.
    expect(result === true || typeof result === 'string').toBe(true);
  });

  it('opens URLs through the open package and logs failures', async () => {
    vi.mocked(open).mockResolvedValueOnce('https://example.com' as never);
    createInteractiveTui({ terminal: fakeTerminal, tuiMode: 'fullscreen' });
    const openUrl = altInstances[0]?.options.openUrl as (target: string) => void;
    openUrl('https://example.com');
    await vi.waitFor(() => expect(open).toHaveBeenCalledWith('https://example.com'));

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(open).mockRejectedValueOnce(new Error('no browser'));
    openUrl('https://example.com/2');
    await vi.waitFor(() =>
      expect(errorSpy).toHaveBeenCalledWith('Failed to open browser:', expect.any(Error))
    );
  });
});

describe('createInteractiveTuiReference', () => {
  function makeReference(initial: object = { requestRender: vi.fn() }) {
    let current: object = initial;
    const ref = createInteractiveTuiReference(() => current as unknown as TUI);
    return {
      ref,
      swap(next: object) {
        current = next;
      },
      get current() {
        return current as Record<string, unknown>;
      },
    };
  }

  it('forwards method calls to the current renderer', () => {
    const { ref, current } = makeReference();
    (ref as unknown as { requestRender: () => void }).requestRender();
    expect((current.requestRender as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(1);
  });

  it('re-resolves methods against a swapped renderer', () => {
    const { ref, swap, current } = makeReference();
    const accessor = ref as unknown as { requestRender: () => void };
    accessor.requestRender();
    const replacement = { requestRender: vi.fn() };
    swap(replacement);
    accessor.requestRender();
    expect((current.requestRender as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(1);
    expect((replacement.requestRender as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(1);
  });

  it('throws when the swapped renderer no longer exposes the property as a function', () => {
    const { ref, swap } = makeReference({ gone: vi.fn() });
    // The wrapper caches the renderer at property-access time; swapping to a
    // renderer without the property must surface the module's TypeError.
    const accessor = (ref as unknown as { gone: () => void }).gone;
    swap({});
    expect(() => accessor()).toThrow('TUI property gone is not callable');
  });

  it('reads non-function properties from the current renderer', () => {
    const { ref, swap } = makeReference({ label: 'first' });
    expect((ref as unknown as { label: string }).label).toBe('first');
    swap({ label: 'second' });
    expect((ref as unknown as { label: string }).label).toBe('second');
  });

  it('forwards property writes to the current renderer', () => {
    const { ref, current } = makeReference();
    (ref as unknown as { custom: number }).custom = 42;
    expect(current.custom).toBe(42);
  });

  it('forwards the has check to the current renderer', () => {
    const { ref, swap } = makeReference();
    expect('requestRender' in ref).toBe(true);
    swap({});
    expect('requestRender' in ref).toBe(false);
  });

  it('forwards the prototype lookup to the current renderer', () => {
    class FakeRenderer {
      requestRender(): void {}
    }
    const { ref, swap } = makeReference(new FakeRenderer());
    expect(Object.getPrototypeOf(ref)).toBe(FakeRenderer.prototype);
    swap({});
    expect(Object.getPrototypeOf(ref)).toBe(Object.prototype);
  });
});
