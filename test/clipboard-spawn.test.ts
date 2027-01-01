import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import { getNativeClipboard } from '@earendil-works/pi-tui';
import {
  copyToClipboard,
  readClipboardText,
  readClipboardImage,
  readClipboardFilePaths,
  handleClipboardPaste,
  handleRightClickPaste,
  type ClipboardPasteTarget,
} from '../src/interactive-mode/clipboard.ts';

/**
 * Behavior tests for the clipboard spawn/fallback paths. The external
 * boundaries (child_process.spawn, pi-tui native clipboard) are mocked;
 * the module's own routing logic runs for real.
 */

vi.mock('node:child_process', () => ({ spawn: vi.fn() }));
vi.mock('@earendil-works/pi-tui', () => ({ getNativeClipboard: vi.fn(() => undefined) }));

interface ChildSpec {
  exitCode?: number;
  stdout?: string;
  error?: Error;
}

interface FakeChild extends EventEmitter {
  stdin: { on: (event: string, cb: (err: Error) => void) => void; end: (data?: string) => void };
  stdout: EventEmitter;
}

function makeChild(spec: ChildSpec): FakeChild {
  const child = new EventEmitter() as FakeChild;
  child.stdin = {
    on: vi.fn(),
    end: vi.fn(),
  };
  child.stdout = new EventEmitter();
  queueMicrotask(() => {
    if (spec.error !== undefined) {
      child.emit('error', spec.error);
      return;
    }
    if (spec.stdout !== undefined) child.stdout.emit('data', Buffer.from(spec.stdout));
    child.emit('close', spec.exitCode ?? 0);
  });
  return child;
}

/** Per-command spawn behavior; unset commands exit 0 with no output. */
let routes: Record<string, ChildSpec | ChildSpec[]>;
let routeCalls: { command: string; args: string[] }[];

const originalPlatform = process.platform;

function setPlatform(platform: NodeJS.Platform): void {
  Object.defineProperty(process, 'platform', {
    value: platform,
    configurable: true,
  });
}

beforeEach(() => {
  routes = {};
  routeCalls = [];
  vi.mocked(spawn).mockReset();
  vi.mocked(spawn).mockImplementation(((command: string, args: string[]) => {
    routeCalls.push({ command, args });
    const route = routes[command];
    if (Array.isArray(route)) {
      // Consume one spec per call; the last spec repeats for further calls.
      const [head, ...rest] = route;
      routes[command] = rest.length > 0 ? rest[0] : head;
      return makeChild(head);
    }
    return makeChild(route ?? {});
  }) as never);
  vi.mocked(getNativeClipboard).mockReset();
  vi.mocked(getNativeClipboard).mockReturnValue(undefined);
  setPlatform(originalPlatform);
});

afterEach(() => {
  Object.defineProperty(process, 'platform', {
    value: originalPlatform,
    configurable: true,
  });
});

describe('copyToClipboard', () => {
  it('uses the native clipboard when available', async () => {
    const setText = vi.fn(() => Promise.resolve());
    vi.mocked(getNativeClipboard).mockReturnValue({ setText } as never);
    await expect(copyToClipboard('hello')).resolves.toBe(true);
    expect(setText).toHaveBeenCalledWith('hello');
    expect(spawn).not.toHaveBeenCalled();
  });

  it('returns false when the native clipboard rejects', async () => {
    vi.mocked(getNativeClipboard).mockReturnValue({
      setText: vi.fn(() => Promise.reject(new Error('nope'))),
    } as never);
    await expect(copyToClipboard('hello')).resolves.toBe(false);
  });

  it('copies via pbcopy on darwin', async () => {
    setPlatform('darwin');
    routes.pbcopy = { exitCode: 0 };
    await expect(copyToClipboard('hi')).resolves.toBe(true);
    expect(routeCalls[0]).toMatchObject({ command: 'pbcopy', args: [] });
  });

  it('reports failure when the darwin copy fails', async () => {
    setPlatform('darwin');
    routes.pbcopy = { exitCode: 1 };
    await expect(copyToClipboard('hi')).resolves.toBe(false);
  });

  it('copies via clip on win32', async () => {
    setPlatform('win32');
    routes.clip = { exitCode: 0 };
    await expect(copyToClipboard('hi')).resolves.toBe(true);
    expect(routeCalls[0]).toMatchObject({ command: 'clip' });
  });

  it('prefers wl-copy and falls back to xclip on linux', async () => {
    setPlatform('linux');
    routes['wl-copy'] = { exitCode: 1 };
    routes.xclip = { exitCode: 0 };
    await expect(copyToClipboard('hi')).resolves.toBe(true);
    expect(routeCalls.map((call) => call.command)).toEqual(['wl-copy', 'xclip']);
    expect(routeCalls[1]?.args).toEqual(['-selection', 'clipboard']);
  });
});

describe('readClipboardText', () => {
  it('reads the native clipboard', async () => {
    vi.mocked(getNativeClipboard).mockReturnValue({
      getText: vi.fn(() => Promise.resolve('native text')),
    } as never);
    await expect(readClipboardText()).resolves.toBe('native text');
  });

  it('maps a null native result and native errors to null', async () => {
    vi.mocked(getNativeClipboard).mockReturnValue({
      getText: vi.fn(() => Promise.resolve(undefined)),
    } as never);
    await expect(readClipboardText()).resolves.toBeNull();

    vi.mocked(getNativeClipboard).mockReturnValue({
      getText: vi.fn(() => Promise.reject(new Error('nope'))),
    } as never);
    await expect(readClipboardText()).resolves.toBeNull();
  });

  it('reads pbpaste on darwin', async () => {
    setPlatform('darwin');
    routes.pbpaste = { stdout: 'copied text' };
    await expect(readClipboardText()).resolves.toBe('copied text');
  });

  it('reads via wl-paste then xclip on linux', async () => {
    setPlatform('linux');
    // run('wl-paste') probes exit status first; the read spawns again.
    routes['wl-paste'] = [
      { exitCode: 0, stdout: '' },
      { exitCode: 0, stdout: 'wayland text' },
    ];
    await expect(readClipboardText()).resolves.toBe('wayland text');
    expect(routeCalls.map((call) => call.command)).toEqual(['wl-paste', 'wl-paste']);
  });

  it('falls back to xclip when wl-paste is unavailable', async () => {
    setPlatform('linux');
    routes['wl-paste'] = { exitCode: 1 };
    routes.xclip = { stdout: 'x11 text' };
    await expect(readClipboardText()).resolves.toBe('x11 text');
    expect(routeCalls.map((call) => call.command)).toEqual(['wl-paste', 'xclip']);
  });

  it('maps spawn errors to null', async () => {
    setPlatform('darwin');
    routes.pbpaste = { error: new Error('missing binary') };
    await expect(readClipboardText()).resolves.toBeNull();
  });

  it('reads Get-Clipboard via powershell on win32', async () => {
    setPlatform('win32');
    routes.powershell = { stdout: 'windows text' };
    await expect(readClipboardText()).resolves.toBe('windows text');
    expect(routeCalls[0]).toMatchObject({
      command: 'powershell',
      args: ['-command', 'Get-Clipboard'],
    });
  });
});

describe('readClipboardImage', () => {
  it('converts the native image to base64', async () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    vi.mocked(getNativeClipboard).mockReturnValue({
      getImage: vi.fn(() => Promise.resolve(bytes)),
    } as never);
    const result = await readClipboardImage();
    expect(result).toEqual({
      data: Buffer.from(bytes).toString('base64'),
      mimeType: 'image/png',
    });
  });

  it('maps native image errors and empty results to null', async () => {
    vi.mocked(getNativeClipboard).mockReturnValue({
      getImage: vi.fn(() => Promise.reject(new Error('nope'))),
    } as never);
    await expect(readClipboardImage()).resolves.toBeNull();

    setPlatform('linux');
    vi.mocked(getNativeClipboard).mockReturnValue({
      getImage: vi.fn(() => Promise.resolve(undefined)),
    } as never);
    await expect(readClipboardImage()).resolves.toBeNull();
  });

  it('reads an osascript PNG on darwin', async () => {
    setPlatform('darwin');
    routes.osascript = { stdout: 'QUJDREVG' };
    await expect(readClipboardImage()).resolves.toEqual({
      data: 'QUJDREVG',
      mimeType: 'image/png',
    });
    expect(routeCalls[0]).toMatchObject({ command: 'osascript' });
  });

  it('maps an empty clipboard and spawn errors to null on darwin', async () => {
    setPlatform('darwin');
    routes.osascript = { stdout: '   ' };
    await expect(readClipboardImage()).resolves.toBeNull();

    routes.osascript = { error: new Error('no osascript') };
    await expect(readClipboardImage()).resolves.toBeNull();
  });

  it('returns null off darwin without a native clipboard', async () => {
    setPlatform('linux');
    await expect(readClipboardImage()).resolves.toBeNull();
    expect(spawn).not.toHaveBeenCalled();
  });
});

describe('readClipboardFilePaths', () => {
  it('reads the native file paths', async () => {
    vi.mocked(getNativeClipboard).mockReturnValue({
      getFilePaths: vi.fn(() => Promise.resolve(['/tmp/a.txt'])),
    } as never);
    await expect(readClipboardFilePaths()).resolves.toEqual(['/tmp/a.txt']);
  });

  it('maps native nulls and errors to null', async () => {
    vi.mocked(getNativeClipboard).mockReturnValue({
      getFilePaths: vi.fn(() => Promise.resolve(undefined)),
    } as never);
    await expect(readClipboardFilePaths()).resolves.toBeNull();

    vi.mocked(getNativeClipboard).mockReturnValue({
      getFilePaths: vi.fn(() => Promise.reject(new Error('nope'))),
    } as never);
    await expect(readClipboardFilePaths()).resolves.toBeNull();
  });

  it('splits comma-separated osascript paths on darwin', async () => {
    setPlatform('darwin');
    routes.osascript = { stdout: '/tmp/a.txt, /tmp/b.txt ,' };
    await expect(readClipboardFilePaths()).resolves.toEqual(['/tmp/a.txt', '/tmp/b.txt']);
  });

  it('maps an empty clipboard and spawn errors to null on darwin', async () => {
    setPlatform('darwin');
    routes.osascript = { stdout: '' };
    await expect(readClipboardFilePaths()).resolves.toBeNull();

    routes.osascript = { error: new Error('nope') };
    await expect(readClipboardFilePaths()).resolves.toBeNull();
  });

  it('returns null off darwin without a native clipboard', async () => {
    setPlatform('linux');
    await expect(readClipboardFilePaths()).resolves.toBeNull();
    expect(spawn).not.toHaveBeenCalled();
  });
});

function makeTarget(overrides: Partial<ClipboardPasteTarget> = {}): ClipboardPasteTarget & {
  inserted: string[];
  setTexts: string[];
} {
  const inserted: string[] = [];
  const setTexts: string[] = [];
  return {
    inserted,
    setTexts,
    getText: () => 'draft',
    setText: (text: string) => {
      setTexts.push(text);
    },
    insertTextAtCursor: (text: string) => {
      inserted.push(text);
    },
    ...overrides,
  };
}

describe('handleClipboardPaste', () => {
  it('inserts quoted file paths when the clipboard holds files', async () => {
    setPlatform('darwin');
    routes.osascript = { stdout: '/tmp/a.txt,/tmp/b.txt' };
    const target = makeTarget();
    const result = await handleClipboardPaste(target);
    expect(result).toBe('files');
    expect(target.inserted).toEqual(['"/tmp/a.txt" "/tmp/b.txt"']);
  });

  it('attaches a native image through the hook', async () => {
    const bytes = new Uint8Array([137, 80, 78, 71]);
    vi.mocked(getNativeClipboard).mockReturnValue({
      getImage: vi.fn(() => Promise.resolve(bytes)),
      getFilePaths: vi.fn(() => Promise.resolve(undefined)),
      getText: vi.fn(() => Promise.resolve('ignored')),
    } as never);
    const attachImage = vi.fn((_path: string) => Promise.resolve());
    const target = makeTarget();
    const result = await handleClipboardPaste(target, { attachImage });
    expect(result).toBe('image');
    expect(attachImage).toHaveBeenCalledOnce();
    const path = attachImage.mock.calls[0]?.[0] ?? '';
    expect(path).toContain('pasted-image-');
    expect(path.endsWith('.png')).toBe(true);
    expect(target.inserted).toEqual([]);
  });

  it('falls back to inserting the temp path when attach fails', async () => {
    vi.mocked(getNativeClipboard).mockReturnValue({
      getImage: vi.fn(() => Promise.resolve(new Uint8Array([1]))),
      getFilePaths: vi.fn(() => Promise.resolve(undefined)),
      getText: vi.fn(() => Promise.resolve(undefined)),
    } as never);
    const notify = vi.fn();
    const target = makeTarget();
    const result = await handleClipboardPaste(target, {
      attachImage: vi.fn(() => Promise.reject(new Error('attach failed'))),
      notify,
    });
    expect(result).toBe('image');
    expect(notify).toHaveBeenCalledWith(
      'Could not attach the image; inserting the temp file path instead'
    );
    expect(target.inserted).toHaveLength(1);
    expect(target.inserted[0]).toContain('pasted-image-');
  });

  it('names the temp file with the default png extension', async () => {
    vi.mocked(getNativeClipboard).mockReturnValue({
      getImage: vi.fn(() => Promise.resolve(new Uint8Array([1]))),
      getFilePaths: vi.fn(() => Promise.resolve(undefined)),
      getText: vi.fn(() => Promise.resolve(undefined)),
    } as never);
    const target = makeTarget();
    await handleClipboardPaste(target);
    // No hook: the path is inserted as text and ends with the default .png.
    expect(target.inserted[0]?.endsWith('.png"')).toBe(true);
  });

  it('inserts plain text at the cursor', async () => {
    setPlatform('linux');
    vi.mocked(getNativeClipboard).mockReturnValue({
      getFilePaths: vi.fn(() => Promise.resolve(undefined)),
      getText: vi.fn(() => Promise.resolve('pasted text')),
    } as never);
    const target = makeTarget();
    const result = await handleClipboardPaste(target);
    expect(result).toBe('text');
    expect(target.inserted).toEqual(['pasted text']);
  });

  it('appends to the draft when the editor lacks a cursor hook', async () => {
    setPlatform('linux');
    vi.mocked(getNativeClipboard).mockReturnValue({
      getFilePaths: vi.fn(() => Promise.resolve(undefined)),
      getText: vi.fn(() => Promise.resolve('pasted')),
    } as never);
    const target = makeTarget({ insertTextAtCursor: undefined });
    const result = await handleClipboardPaste(target);
    expect(result).toBe('text');
    expect(target.setTexts).toEqual(['draft pasted']);
  });

  it('appends without a separator on an empty draft', async () => {
    setPlatform('linux');
    vi.mocked(getNativeClipboard).mockReturnValue({
      getFilePaths: vi.fn(() => Promise.resolve(undefined)),
      getText: vi.fn(() => Promise.resolve('pasted')),
    } as never);
    const target = makeTarget({ getText: () => '', insertTextAtCursor: undefined });
    await handleClipboardPaste(target);
    expect(target.setTexts).toEqual(['pasted']);
  });

  it('reports empty for blank or missing clipboard content', async () => {
    setPlatform('linux');
    vi.mocked(getNativeClipboard).mockReturnValue({
      getFilePaths: vi.fn(() => Promise.resolve(undefined)),
      getText: vi.fn(() => Promise.resolve('   ')),
    } as never);
    const target = makeTarget();
    await expect(handleClipboardPaste(target)).resolves.toBe('empty');
    expect(target.inserted).toEqual([]);
  });

  it('treats an empty file-path list as no files', async () => {
    setPlatform('linux');
    vi.mocked(getNativeClipboard).mockReturnValue({
      getFilePaths: vi.fn(() => Promise.resolve([])),
      getText: vi.fn(() => Promise.resolve('fallback text')),
    } as never);
    const target = makeTarget();
    await expect(handleClipboardPaste(target)).resolves.toBe('text');
    expect(target.inserted).toEqual(['fallback text']);
  });

  it('right-click paste delegates with identical semantics', async () => {
    setPlatform('linux');
    vi.mocked(getNativeClipboard).mockReturnValue({
      getFilePaths: vi.fn(() => Promise.resolve(undefined)),
      getText: vi.fn(() => Promise.resolve('right click')),
    } as never);
    const target = makeTarget();
    await expect(handleRightClickPaste(target)).resolves.toBe('text');
    expect(target.inserted).toEqual(['right click']);
  });
});
