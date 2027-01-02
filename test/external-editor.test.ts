import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { editorCommand, editInExternalEditor } from '../src/interactive-mode/external-editor.ts';

const tempDirs: string[] = [];

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'dspi-ext-editor-test-'));
  tempDirs.push(dir);
  return dir;
}

async function makeScript(dir: string, name: string, body: string): Promise<string> {
  const path = join(dir, name);
  await writeFile(path, body, 'utf-8');
  return path;
}

describe('editorCommand', () => {
  it('prefers VISUAL over EDITOR and trims the value', () => {
    const previous = { visual: process.env['VISUAL'], editor: process.env['EDITOR'] };
    try {
      process.env['VISUAL'] = '  vim -u NONE  ';
      process.env['EDITOR'] = 'nano';
      expect(editorCommand()).toBe('vim -u NONE');
      process.env['VISUAL'] = '   ';
      expect(editorCommand()).toBeUndefined();
      delete process.env['VISUAL'];
      expect(editorCommand()).toBe('nano');
      delete process.env['EDITOR'];
      expect(editorCommand()).toBeUndefined();
    } finally {
      if (previous.visual === undefined) delete process.env['VISUAL'];
      else process.env['VISUAL'] = previous.visual;
      if (previous.editor === undefined) delete process.env['EDITOR'];
      else process.env['EDITOR'] = previous.editor;
    }
  });
});

describe('editInExternalEditor', () => {
  it('edits the draft in the configured command and returns stripped content', async () => {
    const dir = await tempDir();
    const script = await makeScript(
      dir,
      'write-editor.mjs',
      `import { writeFileSync } from 'node:fs';\nwriteFileSync(process.argv[2], '\\uFEFF\\u001b[31mhello\\u001b[0m world\\n');\n`
    );
    const result = await editInExternalEditor({
      content: 'original draft',
      command: `node ${script}`,
    });
    expect(result).toEqual({ status: 'complete', content: 'hello world' });
  });

  it('passes quoted and escaped arguments to the editor without a shell', async () => {
    const dir = await tempDir();
    const script = await makeScript(
      dir,
      'argv-editor.mjs',
      `import { writeFileSync } from 'node:fs';\nwriteFileSync(process.argv.at(-1), JSON.stringify(process.argv.slice(2, -1)));\n`
    );
    const result = await editInExternalEditor({
      content: 'draft',
      command: `node ${script} "one two" 'three four' five\\ six`,
    });
    expect(result).toEqual({
      status: 'complete',
      content: '["one two","three four","five six"]',
    });
  });

  it('refuses an invalid or empty editor command', async () => {
    expect(await editInExternalEditor({ content: 'x', command: '   ' })).toEqual({
      status: 'failed',
      message: 'Invalid editor command:    ',
    });
    expect(await editInExternalEditor({ content: 'x', command: "''" })).toEqual({
      status: 'failed',
      message: "Invalid editor command: ''",
    });
  });

  it('reports a failed launch when the editor binary cannot start', async () => {
    const dir = await tempDir();
    const result = await editInExternalEditor({
      content: 'x',
      command: join(dir, 'no-such-editor-binary'),
    });
    expect(result.status).toBe('failed');
    expect(result.message).toContain('Failed to launch external editor');
  });

  it('reports a non-zero exit code and keeps the prompt unchanged', async () => {
    const dir = await tempDir();
    const script = await makeScript(dir, 'exit.mjs', 'process.exit(3);\n');
    const result = await editInExternalEditor({
      content: 'x',
      command: `node ${script}`,
    });
    expect(result).toEqual({
      status: 'failed',
      message: 'External editor exited with code 3; prompt unchanged',
    });
  });

  it('reports a signal termination by signal name', async () => {
    const dir = await tempDir();
    const script = await makeScript(dir, 'signal.mjs', "process.kill(process.pid, 'SIGTERM');\n");
    const result = await editInExternalEditor({
      content: 'x',
      command: `node ${script}`,
    });
    expect(result).toEqual({
      status: 'failed',
      message: 'External editor exited with SIGTERM; prompt unchanged',
    });
  });
});
