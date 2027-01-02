/**
 * Runtime Filesystem — extracted from Runtime class.
 * Handles file operations.
 */

import type { Context } from '@deepseek-ai/cordis';
import { validatePositiveNumber, validateRange, validateString } from './runtime-validation.ts';
import { traceDelegateOperation } from './operation-trace.ts';

export class RuntimeFS {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get fs(): import('./contract.ts').FileSystem {
    const svc = this.ctx.get('fs');
    if (!svc) throw new Error('Filesystem service unavailable; deferred plugins not attached yet');
    return svc;
  }

  /** Expose the raw filesystem for getters that need it. */
  getFs(): import('./contract.ts').FileSystem {
    return this.fs;
  }

  /** Watch a file or directory. */
  async watchFs(
    target: import('./contract.ts').FsTarget,
    changed: (error?: Error) => void,
    signal: AbortSignal
  ): Promise<() => Promise<void>> {
    traceDelegateOperation('fs', 'watchFs');
    return this.fs.watch(target, changed, signal);
  }

  /** Resolve a path to FsTarget. */
  async resolveFsPath(
    path: string,
    opts?: { cwd?: string; signal?: AbortSignal }
  ): Promise<import('./contract.ts').FsTarget> {
    validateString(path, 'path');
    traceDelegateOperation('fs', 'resolveFsPath');
    return this.fs.resolve(path, opts);
  }

  /** Get process path for a target. */
  processFsPath(target: import('./contract.ts').FsTarget): string {
    traceDelegateOperation('fs', 'processFsPath');
    return this.fs.processPath(target);
  }

  /** Get process path from host path. */
  processFsPathFromHostPath(hostPath: string): string | undefined {
    validateString(hostPath, 'hostPath');
    traceDelegateOperation('fs', 'processFsPathFromHostPath');
    return this.fs.processPathFromHostPath(hostPath);
  }

  /** Get file URL for a target. */
  fileUrl(target: import('./contract.ts').FsTarget): string {
    traceDelegateOperation('fs', 'fileUrl');
    return this.fs.fileUrl(target);
  }

  /** Check if parent contains child. */
  containsFs(
    parent: import('./contract.ts').FsTarget,
    child: import('./contract.ts').FsTarget
  ): boolean {
    traceDelegateOperation('fs', 'containsFs');
    return this.fs.contains(parent, child);
  }

  /** Stat a target. */
  async statFs(
    target: import('./contract.ts').FsTarget,
    signal?: AbortSignal
  ): Promise<import('./contract.ts').FsInfo | undefined> {
    traceDelegateOperation('fs', 'statFs');
    return this.fs.stat(target, signal);
  }

  /** Lstat a path. */
  async lstatFs(
    path: string,
    opts?: { cwd?: string },
    signal?: AbortSignal
  ): Promise<import('./contract.ts').FsPathInfo | undefined> {
    validateString(path, 'path');
    traceDelegateOperation('fs', 'lstatFs');
    return this.fs.lstat(path, opts, signal);
  }

  /** Read text file. */
  async readTextFs(
    target: import('./contract.ts').FsTarget,
    signal?: AbortSignal
  ): Promise<string> {
    traceDelegateOperation('fs', 'readTextFs');
    return this.fs.readText(target, signal);
  }

  /** Stream text file. */
  async streamTextFs(
    target: import('./contract.ts').FsTarget,
    signal?: AbortSignal
  ): Promise<AsyncIterable<string>> {
    traceDelegateOperation('fs', 'streamTextFs');
    return this.fs.streamText(target, signal);
  }

  /** Read bytes with max cap. */
  async readBytesFs(
    target: import('./contract.ts').FsTarget,
    signal: AbortSignal | undefined,
    maxBytes: number
  ): Promise<Uint8Array> {
    validatePositiveNumber(maxBytes, 'maxBytes');
    traceDelegateOperation('fs', 'readBytesFs');
    return this.fs.readBytes(target, signal, maxBytes);
  }

  /** Read byte range. */
  async readByteRangeFs(
    target: import('./contract.ts').FsTarget,
    range: { offset: number; length: number },
    signal?: AbortSignal
  ): Promise<Uint8Array> {
    validateRange(range, 'range');
    traceDelegateOperation('fs', 'readByteRangeFs');
    return this.fs.readByteRange(target, range, signal);
  }

  /** List directory. */
  async listDirFs(
    target: import('./contract.ts').FsTarget,
    signal?: AbortSignal
  ): Promise<import('./contract.ts').FsDirEntry[]> {
    traceDelegateOperation('fs', 'listDirFs');
    return this.fs.listDir(target, signal);
  }

  /** Write text file. */
  async writeTextFs(
    target: import('./contract.ts').FsTarget,
    content: string,
    expected?: import('./contract.ts').FsWriteIntent,
    signal?: AbortSignal,
    sandboxPolicy?: import('./contract.ts').SandboxExecutionPolicy
  ): Promise<import('./contract.ts').FsWriteOutcome> {
    traceDelegateOperation('fs', 'writeTextFs');
    return this.fs.writeText(target, content, expected, signal, sandboxPolicy);
  }

  /** Edit text file. */
  async editTextFs(
    target: import('./contract.ts').FsTarget,
    edit: import('./contract.ts').FsEditRequest,
    expected?: { version: import('./contract.ts').FsVersion },
    signal?: AbortSignal,
    sandboxPolicy?: import('./contract.ts').SandboxExecutionPolicy
  ): Promise<import('./contract.ts').FsEditOutcome> {
    traceDelegateOperation('fs', 'editTextFs');
    return this.fs.editText(target, edit, expected, signal, sandboxPolicy);
  }

  /** Patch text file. */
  async patchTextFs(
    target: import('./contract.ts').FsTarget,
    hunks: readonly import('./contract.ts').PatchHunk[],
    expected?: { version: import('./contract.ts').FsVersion },
    signal?: AbortSignal,
    sandboxPolicy?: import('./contract.ts').SandboxExecutionPolicy
  ): Promise<import('./contract.ts').FsEditOutcome> {
    traceDelegateOperation('fs', 'patchTextFs');
    return this.fs.patchText(target, hunks, expected, signal, sandboxPolicy);
  }

  /** Delete file. */
  async deleteFileFs(
    target: import('./contract.ts').FsTarget,
    expected?: { version: import('./contract.ts').FsVersion },
    signal?: AbortSignal,
    sandboxPolicy?: import('./contract.ts').SandboxExecutionPolicy
  ): Promise<import('./contract.ts').FsDeleteOutcome> {
    traceDelegateOperation('fs', 'deleteFileFs');
    return this.fs.deleteFile(target, expected, signal, sandboxPolicy);
  }

  /** Move file. */
  async moveFileFs(
    source: import('./contract.ts').FsTarget,
    destination: import('./contract.ts').FsTarget,
    options: {
      hunks?: readonly import('./contract.ts').PatchHunk[];
      expectedSource?: { version: import('./contract.ts').FsVersion };
      expectedDestination?: import('./contract.ts').FsWriteIntent;
    },
    signal?: AbortSignal,
    sandboxPolicy?: import('./contract.ts').SandboxExecutionPolicy
  ): Promise<import('./contract.ts').FsMoveOutcome> {
    traceDelegateOperation('fs', 'moveFileFs');
    return this.fs.moveFile(source, destination, options, signal, sandboxPolicy);
  }
}
