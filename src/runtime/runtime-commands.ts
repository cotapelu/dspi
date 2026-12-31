/**
 * Runtime Commands — extracted from Runtime class.
 * Handles command listing and file attachments.
 */

import type { Context } from '@deepseek-ai/cordis';
import type { AgentHandle } from '@deepseek-ai/dsh-agent';
import type { CommandDescriptor } from '@deepseek-ai/dsh-commands/types';
import type { AdmittedPromptContentPart } from '@deepseek-ai/dsh-attachment';
import { readFile, stat } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { MAX_FILE_SIZE } from '../utils/constants.ts';
import {
  ValidationError,
  validateNonEmptyString,
  detectPathTraversal,
} from './runtime-validation.ts';
import { imageMediaType } from './runtime-utils.ts';

export class RuntimeCommands {
  private readonly ctx: Context;
  private getHandle: () => AgentHandle | undefined;
  private getCwd: () => Promise<string>;

  constructor(
    ctx: Context,
    getHandle: () => AgentHandle | undefined,
    getCwd: () => Promise<string>
  ) {
    this.ctx = ctx;
    this.getHandle = getHandle;
    this.getCwd = getCwd;
  }

  private get agent() {
    const handle = this.getHandle();
    if (!handle) throw new Error('No model selected. Run /model.');
    return handle.agent;
  }

  async #validateAndResolvePath(path: string): Promise<string> {
    const validatedPath = validateNonEmptyString(path, 'path');
    if (detectPathTraversal(validatedPath)) {
      throw new ValidationError('Path traversal detected');
    }
    const cwd = await this.getCwd();
    return resolve(cwd, validatedPath);
  }

  async #readAndEncodeFile(resolvedPath: string): Promise<string> {
    const info = await stat(resolvedPath);
    if (!info.isFile() || info.size > MAX_FILE_SIZE) {
      throw new Error('Choose a regular file up to 20 MiB.');
    }
    return (await readFile(resolvedPath)).toString('base64');
  }

  async #admitImage(data: string, resolvedPath: string): Promise<AdmittedPromptContentPart> {
    const mime = imageMediaType(basename(resolvedPath));
    if (!mime) throw new Error('Not an image');
    const admitted = await this.ctx.attachments.admitPromptContent([
      { type: 'image', data, mediaType: mime, name: basename(resolvedPath) },
    ]);
    return admitted[0];
  }

  async #admitFile(data: string, resolvedPath: string): Promise<AdmittedPromptContentPart> {
    return {
      type: 'file',
      attachment: await this.ctx.attachments.admitEncodedFile({
        data,
        name: basename(resolvedPath),
      }),
    };
  }

  /** List all commands available to the current agent. */
  async commands(): Promise<CommandDescriptor[]> {
    return [...this.ctx.commands.list(this.agent)];
  }

  /** Attach a file by path, returning an admitted content part. */
  async attach(path: string): Promise<AdmittedPromptContentPart> {
    const resolvedPath = await this.#validateAndResolvePath(path);
    const data = await this.#readAndEncodeFile(resolvedPath);
    const mime = imageMediaType(basename(resolvedPath));
    return mime ? this.#admitImage(data, resolvedPath) : this.#admitFile(data, resolvedPath);
  }
}
