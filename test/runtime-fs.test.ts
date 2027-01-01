import { describe, expect, it, vi } from 'vitest';
import type { Context } from '@deepseek-ai/cordis';
import type {
  FsTarget,
  FsEditRequest,
  FsWriteIntent,
  FsVersion,
  PatchHunk,
  SandboxExecutionPolicy,
} from '../src/runtime/contract.ts';
import { RuntimeFS } from '../src/runtime/runtime-fs.ts';

/**
 * Mock-boundary sentinel for opaque DSH fs argument types (FsEditRequest,
 * PatchHunk, FsWriteIntent, FsVersion, SandboxExecutionPolicy). The delegation
 * contract under test is argument pass-through, so the sentinel identity is
 * what matters, never its shape.
 */
function sentinel<T>(): T {
  return undefined as unknown as T;
}

const target = { targetKey: 'key-a', displayPath: '/a' } as FsTarget;
const child = { targetKey: 'key-b', displayPath: '/a/b' } as FsTarget;

function makeFs() {
  return {
    watch: vi.fn(),
    resolve: vi.fn(),
    processPath: vi.fn(),
    processPathFromHostPath: vi.fn(),
    fileUrl: vi.fn(),
    contains: vi.fn(),
    stat: vi.fn(),
    lstat: vi.fn(),
    readText: vi.fn(),
    streamText: vi.fn(),
    readBytes: vi.fn(),
    readByteRange: vi.fn(),
    listDir: vi.fn(),
    writeText: vi.fn(),
    editText: vi.fn(),
    patchText: vi.fn(),
    deleteFile: vi.fn(),
    moveFile: vi.fn(),
  };
}

function makeCtx(fs: unknown): Context {
  return {
    get: vi.fn((key: string) => (key === 'fs' ? fs : undefined)),
  } as unknown as Context;
}

describe('RuntimeFS', () => {
  it('throws when the fs service is not attached yet', async () => {
    const rfs = new RuntimeFS(makeCtx(undefined));
    expect(() => rfs.getFs()).toThrow(
      'Filesystem service unavailable; deferred plugins not attached yet'
    );
    await expect(rfs.statFs(target)).rejects.toThrow('Filesystem service unavailable');
  });

  it('getFs returns the attached service', () => {
    const fs = makeFs();
    expect(new RuntimeFS(makeCtx(fs)).getFs()).toBe(fs);
  });

  it('watchFs forwards target, callback and signal', async () => {
    const fs = makeFs();
    const unwatch = vi.fn();
    fs.watch.mockResolvedValue(unwatch);
    const changed = vi.fn();
    const signal = new AbortController().signal;
    const result = await new RuntimeFS(makeCtx(fs)).watchFs(target, changed, signal);
    expect(fs.watch).toHaveBeenCalledWith(target, changed, signal);
    expect(result).toBe(unwatch);
  });

  it('resolveFsPath forwards path and options', async () => {
    const fs = makeFs();
    const opts = { cwd: '/cwd' };
    fs.resolve.mockResolvedValue(target);
    const result = await new RuntimeFS(makeCtx(fs)).resolveFsPath('/a', opts);
    expect(fs.resolve).toHaveBeenCalledWith('/a', opts);
    expect(result).toBe(target);
  });

  it('processFsPath forwards the target', () => {
    const fs = makeFs();
    fs.processPath.mockReturnValue('/proc/a');
    const result = new RuntimeFS(makeCtx(fs)).processFsPath(target);
    expect(fs.processPath).toHaveBeenCalledWith(target);
    expect(result).toBe('/proc/a');
  });

  it('processFsPathFromHostPath forwards the host path', () => {
    const fs = makeFs();
    fs.processPathFromHostPath.mockReturnValue('/proc/a');
    const result = new RuntimeFS(makeCtx(fs)).processFsPathFromHostPath('/host/a');
    expect(fs.processPathFromHostPath).toHaveBeenCalledWith('/host/a');
    expect(result).toBe('/proc/a');
  });

  it('fileUrl forwards the target', () => {
    const fs = makeFs();
    fs.fileUrl.mockReturnValue('file:///proc/a');
    const result = new RuntimeFS(makeCtx(fs)).fileUrl(target);
    expect(fs.fileUrl).toHaveBeenCalledWith(target);
    expect(result).toBe('file:///proc/a');
  });

  it('containsFs forwards parent and child', () => {
    const fs = makeFs();
    fs.contains.mockReturnValue(true);
    const result = new RuntimeFS(makeCtx(fs)).containsFs(target, child);
    expect(fs.contains).toHaveBeenCalledWith(target, child);
    expect(result).toBe(true);
  });

  it('statFs forwards target and signal', async () => {
    const fs = makeFs();
    const info = { size: 10 };
    fs.stat.mockResolvedValue(info);
    const signal = new AbortController().signal;
    const result = await new RuntimeFS(makeCtx(fs)).statFs(target, signal);
    expect(fs.stat).toHaveBeenCalledWith(target, signal);
    expect(result).toBe(info);
  });

  it('lstatFs forwards path, options and signal', async () => {
    const fs = makeFs();
    const opts = { cwd: '/cwd' };
    const info = { symlink: false };
    fs.lstat.mockResolvedValue(info);
    const signal = new AbortController().signal;
    const result = await new RuntimeFS(makeCtx(fs)).lstatFs('/a', opts, signal);
    expect(fs.lstat).toHaveBeenCalledWith('/a', opts, signal);
    expect(result).toBe(info);
  });

  it('readTextFs forwards target and signal', async () => {
    const fs = makeFs();
    fs.readText.mockResolvedValue('hello');
    const signal = new AbortController().signal;
    const result = await new RuntimeFS(makeCtx(fs)).readTextFs(target, signal);
    expect(fs.readText).toHaveBeenCalledWith(target, signal);
    expect(result).toBe('hello');
  });

  it('streamTextFs forwards target and signal', async () => {
    const fs = makeFs();
    async function* chunks(): AsyncGenerator<string> {
      yield 'chunk';
    }
    const stream = chunks();
    fs.streamText.mockResolvedValue(stream);
    const signal = new AbortController().signal;
    const result = await new RuntimeFS(makeCtx(fs)).streamTextFs(target, signal);
    expect(fs.streamText).toHaveBeenCalledWith(target, signal);
    expect(result).toBe(stream);
  });

  it('readBytesFs forwards target, signal, then maxBytes (positional order)', async () => {
    const fs = makeFs();
    const bytes = new Uint8Array([7]);
    fs.readBytes.mockResolvedValue(bytes);
    const signal = new AbortController().signal;
    const result = await new RuntimeFS(makeCtx(fs)).readBytesFs(target, signal, 1024);
    expect(fs.readBytes).toHaveBeenCalledWith(target, signal, 1024);
    expect(result).toBe(bytes);
  });

  it('readByteRangeFs forwards target, range and signal', async () => {
    const fs = makeFs();
    const range = { offset: 1, length: 2 };
    const bytes = new Uint8Array([8]);
    fs.readByteRange.mockResolvedValue(bytes);
    const signal = new AbortController().signal;
    const result = await new RuntimeFS(makeCtx(fs)).readByteRangeFs(target, range, signal);
    expect(fs.readByteRange).toHaveBeenCalledWith(target, range, signal);
    expect(result).toBe(bytes);
  });

  it('listDirFs forwards target and signal', async () => {
    const fs = makeFs();
    const entries = [{ name: 'a' }];
    fs.listDir.mockResolvedValue(entries);
    const signal = new AbortController().signal;
    const result = await new RuntimeFS(makeCtx(fs)).listDirFs(target, signal);
    expect(fs.listDir).toHaveBeenCalledWith(target, signal);
    expect(result).toBe(entries);
  });

  it('writeTextFs forwards all five positional arguments', async () => {
    const fs = makeFs();
    const outcome = { written: true };
    fs.writeText.mockResolvedValue(outcome);
    const expected = sentinel<FsWriteIntent>();
    const signal = new AbortController().signal;
    const policy = sentinel<SandboxExecutionPolicy>();
    const result = await new RuntimeFS(makeCtx(fs)).writeTextFs(
      target,
      'hello',
      expected,
      signal,
      policy
    );
    expect(fs.writeText).toHaveBeenCalledWith(target, 'hello', expected, signal, policy);
    expect(result).toBe(outcome);
  });

  it('editTextFs forwards all five positional arguments', async () => {
    const fs = makeFs();
    const edit = sentinel<FsEditRequest>();
    const expected = sentinel<{ version: FsVersion }>();
    const signal = new AbortController().signal;
    const policy = sentinel<SandboxExecutionPolicy>();
    const outcome = { edited: true };
    fs.editText.mockResolvedValue(outcome);
    const result = await new RuntimeFS(makeCtx(fs)).editTextFs(
      target,
      edit,
      expected,
      signal,
      policy
    );
    expect(fs.editText).toHaveBeenCalledWith(target, edit, expected, signal, policy);
    expect(result).toBe(outcome);
  });

  it('patchTextFs forwards all five positional arguments', async () => {
    const fs = makeFs();
    const hunks = [sentinel<PatchHunk>()];
    const expected = sentinel<{ version: FsVersion }>();
    const signal = new AbortController().signal;
    const policy = sentinel<SandboxExecutionPolicy>();
    const outcome = { patched: true };
    fs.patchText.mockResolvedValue(outcome);
    const result = await new RuntimeFS(makeCtx(fs)).patchTextFs(
      target,
      hunks,
      expected,
      signal,
      policy
    );
    expect(fs.patchText).toHaveBeenCalledWith(target, hunks, expected, signal, policy);
    expect(result).toBe(outcome);
  });

  it('deleteFileFs forwards all four positional arguments', async () => {
    const fs = makeFs();
    const expected = sentinel<{ version: FsVersion }>();
    const signal = new AbortController().signal;
    const policy = sentinel<SandboxExecutionPolicy>();
    const outcome = { deleted: true };
    fs.deleteFile.mockResolvedValue(outcome);
    const result = await new RuntimeFS(makeCtx(fs)).deleteFileFs(target, expected, signal, policy);
    expect(fs.deleteFile).toHaveBeenCalledWith(target, expected, signal, policy);
    expect(result).toBe(outcome);
  });

  it('moveFileFs forwards source, destination, options, signal and policy', async () => {
    const fs = makeFs();
    const options = { hunks: [] };
    const signal = new AbortController().signal;
    const policy = sentinel<SandboxExecutionPolicy>();
    const outcome = { moved: true };
    fs.moveFile.mockResolvedValue(outcome);
    const result = await new RuntimeFS(makeCtx(fs)).moveFileFs(
      target,
      child,
      options,
      signal,
      policy
    );
    expect(fs.moveFile).toHaveBeenCalledWith(target, child, options, signal, policy);
    expect(result).toBe(outcome);
  });
});
