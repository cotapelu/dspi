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

function run(command: string, args: string[], input?: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['pipe', 'ignore', 'ignore'] });
    if (input !== undefined && child.stdin !== null) {
      child.stdin.on('error', () => resolve(false));
      child.stdin.end(input);
    }
    child.on('error', () => resolve(false));
    child.on('close', (code) => resolve(code === 0));
  });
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
  return new Promise((resolve) => {
    const child = spawn(command, [], { stdio: ['ignore', 'pipe', 'ignore'] });
    const chunks: Buffer[] = [];
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.on('close', () => resolve(Buffer.concat(chunks).toString('utf8') || null));
    child.on('error', () => resolve(null));
  });
}

async function readClipboardWin32(): Promise<string | null> {
  return new Promise((resolve) => {
    const child = spawn('powershell', ['-command', 'Get-Clipboard'], {
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const chunks: Buffer[] = [];
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.on('close', () => resolve(Buffer.concat(chunks).toString('utf8') || null));
    child.on('error', () => resolve(null));
  });
}

async function readClipboardLinux(command: string, args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'ignore'] });
    const chunks: Buffer[] = [];
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.on('close', () => resolve(Buffer.concat(chunks).toString('utf8') || null));
    child.on('error', () => resolve(null));
  });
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
    return new Promise((resolve) => {
      const script = `
        set img to (the clipboard as «class PNGf»)
        if img is missing value then return ""
        set base64 to do shell script "echo " & (img as «class utf8») & " | base64"
        return base64
      `;
      const child = spawn('osascript', ['-e', script], { stdio: ['ignore', 'pipe', 'ignore'] });
      const chunks: Buffer[] = [];
      child.stdout.on('data', (chunk) => chunks.push(chunk));
      child.on('close', () => {
        const result = Buffer.concat(chunks).toString('utf8').trim();
        resolve(result ? { data: result, mimeType: 'image/png' } : null);
      });
      child.on('error', () => resolve(null));
    });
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
    return new Promise((resolve) => {
      const script = `
        set filePaths to {}
        try
          tell application "System Events" to set filePaths to (the clipboard as «class furl»)
        end try
        return filePaths
      `;
      const child = spawn('osascript', ['-e', script], { stdio: ['ignore', 'pipe', 'ignore'] });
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
    });
  }
  return null;
}

/** Handle clipboard paste - tries files, then image, then text. */
export async function handleClipboardPaste(
  editor: { setText: (text: string) => void; getText: () => string },
  _ui: { add: (label: string, text: string) => void },
): Promise<void> {
  // 1. Try file paths
  const paths = await readClipboardFilePaths();
  if (paths && paths.length > 0) {
    const text = paths.map((p) => `"${p}"`).join(' ');
    editor.setText(`${editor.getText()} ${text}`.trim());
    return;
  }

  // 2. Try image
  const image = await readClipboardImage();
  if (image) {
    // Save image to temp file and insert path
    const tmpDir = await mkdtemp(join(tmpdir(), 'lazydsh-paste-'));
    const ext = image.mimeType === 'image/png' ? 'png' : 'jpg';
    const filePath = join(tmpDir, `pasted-image-${Date.now()}.${ext}`);
    const buffer = Buffer.from(image.data, 'base64');
    await writeFile(filePath, buffer);
    editor.setText(`${editor.getText()} "${filePath}"`.trim());
    return;
  }

  // 3. Try text
  const text = await readClipboardText();
  if (text && text.trim()) {
    editor.setText(`${editor.getText()} ${text}`.trim());
    return;
  }
}

/** Handle right-click paste for focused component. */
export async function handleRightClickPaste(_ui: {
  editor: { setText: (text: string) => void; getText: () => string };
}): Promise<void> {
  // For now, just use a dummy UI object
  await handleClipboardPaste({ setText: () => {}, getText: () => '' }, { add: () => {} });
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
