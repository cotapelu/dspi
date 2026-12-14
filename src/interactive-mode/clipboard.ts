/**
 * Clipboard
 *
 * Copies text to the system clipboard. Uses pi-tui's native clipboard helper
 * when it exposes `setText`, and falls back to the platform CLI otherwise.
 * Also provides paste functionality for text, images, and file paths.
 * Ported from pi-coding-agent's `utils/clipboard.ts`.
 */

import { getNativeClipboard, type TuiAltScreen } from '@earendil-works/pi-tui';
import { spawn } from 'node:child_process';
import { writeFile, mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { withTimeout, withRetry } from '../utils/resilience.js';

function run(command: string, args: string[], input?: string): Promise<boolean> {
  return withTimeout(
    withRetry(
      () =>
        new Promise<boolean>((resolve) => {
          const child = spawn(command, args, { stdio: ['pipe', 'ignore', 'ignore'] });
          if (input !== undefined && child.stdin !== null) {
            child.stdin.on('error', () => resolve(false));
            child.stdin.end(input);
          }
          child.on('error', () => resolve(false));
          child.on('close', (code) => resolve(code === 0));
        }),
      { maxAttempts: 2, baseDelayMs: 100 },
    ),
    { timeoutMs: 5000, message: `Clipboard command '${command}' timed out` },
  );
}

/** Copy text. Resolves false when no clipboard mechanism is available. */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (text === '') return false;
  const native = getNativeClipboard();
  if (native?.setText !== undefined) {
    try {
      await native.setText(text);
      return true;
    } catch {
      return false;
    }
  }
  if (process.platform === 'darwin') return run('pbcopy', [], text);
  if (process.platform === 'win32') return run('clip', [], text);
  // Wayland, then X11.
  if (await run('wl-copy', [], text)) return true;
  return run('xclip', ['-selection', 'clipboard'], text);
}

/** Read text from clipboard. Returns null if unavailable. */
export async function readClipboardText(): Promise<string | null> {
  const native = getNativeClipboard();
  if (native?.getText !== undefined) {
    try {
      const result = await native.getText();
      return result ?? null;
    } catch {
      return null;
    }
  }
  if (process.platform === 'darwin') return readClipboardDarwin('pbpaste');
  if (process.platform === 'win32') return readClipboardWin32();
  // Wayland, then X11.
  if (await run('wl-paste', [])) return readClipboardLinux('wl-paste', []);
  return readClipboardLinux('xclip', ['-selection', 'clipboard', '-o']);
}

async function readClipboardDarwin(command: string): Promise<string | null> {
  return withTimeout(
    withRetry(
      () =>
        new Promise<string | null>((resolve) => {
          const child = spawn(command, [], { stdio: ['ignore', 'pipe', 'ignore'] });
          const chunks: Buffer[] = [];
          child.stdout.on('data', (chunk) => chunks.push(chunk));
          child.on('close', () => resolve(Buffer.concat(chunks).toString('utf8') || null));
          child.on('error', () => resolve(null));
        }),
      { maxAttempts: 2, baseDelayMs: 100 },
    ),
    { timeoutMs: 5000, message: `Clipboard read '${command}' timed out` },
  );
}

async function readClipboardWin32(): Promise<string | null> {
  return withTimeout(
    withRetry(
      () =>
        new Promise<string | null>((resolve) => {
          const child = spawn('powershell', ['-command', 'Get-Clipboard'], {
            stdio: ['ignore', 'pipe', 'ignore'],
          });
          const chunks: Buffer[] = [];
          child.stdout.on('data', (chunk) => chunks.push(chunk));
          child.on('close', () => resolve(Buffer.concat(chunks).toString('utf8') || null));
          child.on('error', () => resolve(null));
        }),
      { maxAttempts: 2, baseDelayMs: 100 },
    ),
    { timeoutMs: 5000, message: 'Clipboard read (powershell) timed out' },
  );
}

async function readClipboardLinux(command: string, args: string[]): Promise<string | null> {
  return withTimeout(
    withRetry(
      () =>
        new Promise<string | null>((resolve) => {
          const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'ignore'] });
          const chunks: Buffer[] = [];
          child.stdout.on('data', (chunk) => chunks.push(chunk));
          child.on('close', () => resolve(Buffer.concat(chunks).toString('utf8') || null));
          child.on('error', () => resolve(null));
        }),
      { maxAttempts: 2, baseDelayMs: 100 },
    ),
    { timeoutMs: 5000, message: `Clipboard read '${command}' timed out` },
  );
}

/** Read image from clipboard. Returns { data: base64, mimeType } or null. */
export async function readClipboardImage(): Promise<{ data: string; mimeType: string } | null> {
  const native = getNativeClipboard();
  if (native?.getImage !== undefined) {
    try {
      const result = await native.getImage();
      if (result) {
        // native.getImage() returns Uint8Array - convert to base64
        const base64 = Buffer.from(result).toString('base64');
        return { data: base64, mimeType: 'image/png' };
      }
    } catch {
      return null;
    }
  }
  if (process.platform === 'darwin') {
    // macOS: use osascript to get image as base64 PNG
    return withTimeout(
      withRetry(
        () =>
          new Promise<{ data: string; mimeType: string } | null>((resolve) => {
            const script = `
        set img to (the clipboard as «class PNGf»)
        if img is missing value then return ""
        set base64 to do shell script "echo " & (img as «class utf8») & " | base64"
        return base64
      `;
            const child = spawn('osascript', ['-e', script], {
              stdio: ['ignore', 'pipe', 'ignore'],
            });
            const chunks: Buffer[] = [];
            child.stdout.on('data', (chunk) => chunks.push(chunk));
            child.on('close', () => {
              const result = Buffer.concat(chunks).toString('utf8').trim();
              resolve(result ? { data: result, mimeType: 'image/png' } : null);
            });
            child.on('error', () => resolve(null));
          }),
        { maxAttempts: 2, baseDelayMs: 100 },
      ),
      { timeoutMs: 10000, message: 'Clipboard image read timed out' },
    );
  }
  return null;
}

/** Read file paths from clipboard. Returns array of paths or null. */
export async function readClipboardFilePaths(): Promise<string[] | null> {
  const native = getNativeClipboard();
  if (native?.getFilePaths !== undefined) {
    try {
      const result = await native.getFilePaths();
      return result ?? null;
    } catch {
      return null;
    }
  }
  if (process.platform === 'darwin') {
    // macOS: use osascript to get file paths
    return withTimeout(
      withRetry(
        () =>
          new Promise<string[] | null>((resolve) => {
            const script = `
        set filePaths to {}
        try
          tell application "System Events" to set filePaths to (the clipboard as «class furl»)
        end try
        return filePaths
      `;
            const child = spawn('osascript', ['-e', script], {
              stdio: ['ignore', 'pipe', 'ignore'],
            });
            const chunks: Buffer[] = [];
            child.stdout.on('data', (chunk) => chunks.push(chunk));
            child.on('close', () => {
              const result = Buffer.concat(chunks).toString('utf8').trim();
              if (result) {
                resolve(
                  result
                    .split(',')
                    .map((p) => p.trim())
                    .filter((p) => p),
                );
              } else {
                resolve(null);
              }
            });
            child.on('error', () => resolve(null));
          }),
        { maxAttempts: 2, baseDelayMs: 100 },
      ),
      { timeoutMs: 10000, message: 'Clipboard file paths read timed out' },
    );
  }
  return null;
}

/** Minimal editor surface the paste handler needs. */
export interface ClipboardPasteTarget {
  getText(): string;
  setText(text: string): void;
  /** Preferred insertion point; falls back to appending to the full text. */
  insertTextAtCursor?(text: string): void;
}

export interface ClipboardPasteHooks {
  /**
   * Attach an image as a first-class prompt attachment (same path as
   * `/file <image>`). Without it the temp file path is inserted as text.
   */
  attachImage?: (path: string) => Promise<void>;
  /** User-facing note, e.g. when the clipboard holds nothing usable. */
  notify?: (message: string) => void;
}

export type ClipboardPasteResult = 'files' | 'image' | 'text' | 'empty';

function insertText(target: ClipboardPasteTarget, text: string): void {
  if (target.insertTextAtCursor) {
    target.insertTextAtCursor(text);
    return;
  }
  const current = target.getText();
  target.setText(current ? `${current} ${text}` : text);
}

const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

/**
 * Paste from the clipboard into the editor.
 *
 * Order: copied file paths → clipboard image (saved to a temp file and
 * attached via `hooks.attachImage` when provided, otherwise inserted as a
 * quoted path) → plain text inserted at the cursor.
 */
export async function handleClipboardPaste(
  target: ClipboardPasteTarget,
  hooks: ClipboardPasteHooks = {},
): Promise<ClipboardPasteResult> {
  // 1. File paths (e.g. files copied in a file manager)
  const paths = await readClipboardFilePaths();
  if (paths && paths.length > 0) {
    insertText(target, paths.map((p) => `"${p}"`).join(' '));
    return 'files';
  }

  // 2. Image
  const image = await readClipboardImage();
  if (image) {
    const dir = await mkdtemp(join(tmpdir(), 'dspi-paste-'));
    const ext = IMAGE_EXTENSIONS[image.mimeType] ?? 'png';
    const filePath = join(dir, `pasted-image-${Date.now()}.${ext}`);
    await writeFile(filePath, Buffer.from(image.data, 'base64'));
    if (hooks.attachImage) {
      try {
        await hooks.attachImage(filePath);
        return 'image';
      } catch {
        hooks.notify?.('Could not attach the image; inserting the temp file path instead');
      }
    }
    insertText(target, `"${filePath}"`);
    return 'image';
  }

  // 3. Text
  const text = await readClipboardText();
  if (text && text.trim()) {
    insertText(target, text);
    return 'text';
  }
  return 'empty';
}

/**
 * Right-click paste: identical semantics to Ctrl+V paste. Takes the real
 * editor target — the previous stub discarded it and pasted into nowhere.
 */
export async function handleRightClickPaste(
  target: ClipboardPasteTarget,
  hooks: ClipboardPasteHooks = {},
): Promise<ClipboardPasteResult> {
  return handleClipboardPaste(target, hooks);
}

/** Enhanced copy command with selection support. */
export async function copySelection(tui: TuiAltScreen): Promise<boolean> {
  // Try pi-tui's native copyActiveSelectionToClipboard first (on TuiAltScreen)
  if (tui.copyActiveSelectionToClipboard) {
    try {
      return await tui.copyActiveSelectionToClipboard();
    } catch {
      // Fall through to fallback
    }
  }
  return false;
}
