/**
 * Attachment and internal-path commands (`/file`, `/trust`, `/dsh`), split
 * out of ./ui-commands.ts.
 */

import type { UIContext } from './ui-types.ts';
import { HANDLED, type CommandResult } from './commands-core.ts';
import {
  ValidationError,
  validateNonEmptyString,
  detectPathTraversal,
} from '../runtime/runtime-validation.ts';

export { ValidationError };

/** Shape of the workspace registry's trust mutation surface. */
interface WorkspaceRegistry {
  set: (cwd: string, val: { trusted: boolean }) => void;
}

/** True when the registry carries a real `set` mutation surface. */
export function isWorkspaceRegistry(value: unknown): value is WorkspaceRegistry {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as WorkspaceRegistry).set === 'function'
  );
}

/** Valid trust actions accepted by /trust-apply. */
export type TrustAction = 'trust' | 'distrust';

/** Validate and normalize one trust action. */
export function validateTrustAction(action: unknown): TrustAction {
  if (action !== 'trust' && action !== 'distrust') {
    throw new ValidationError(
      `Hành động không hợp lệ: ${String(action)}. Dùng 'trust' hoặc 'distrust'.`
    );
  }
  return action;
}

/** Validate the directory path for a trust decision. */
export function validateTrustCwd(cwd: unknown): string {
  const validated = validateNonEmptyString(cwd, 'cwd');
  if (detectPathTraversal(validated)) {
    throw new ValidationError('Cwd không được chứa path traversal (..).');
  }
  return validated;
}

// ===== Attachments & internal paths =====

export async function cmdFile(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (!/^\/file(?:\s|$)/.test(trimmed)) return undefined;
  const path = trimmed.slice(5).trim();
  if (!path) {
    ctx.add('File', 'Usage: /file <path> · /file clear');
    return HANDLED;
  }
  if (path === 'clear') {
    ctx.pendingFiles = [];
    ctx.add('File', 'Attachments cleared.');
    return HANDLED;
  }
  void ctx.runBusy(async () => {
    ctx.pendingFiles.push(await ctx.runtime.attach(path));
    ctx.add('Attached', path);
  }, 'Error');
  return HANDLED;
}

/** Internal deferred trust application (from the /trust picker). */
export async function cmdTrustApply(
  ctx: UIContext,
  trimmed: string
): Promise<CommandResult | undefined> {
  if (!trimmed.startsWith('/trust-apply ')) return undefined;
  const [, actionRaw, ...cwdParts] = trimmed.split(' ');
  const trustCwdRaw = cwdParts.join(' ');
  try {
    const action = validateTrustAction(actionRaw);
    const trustCwd = validateTrustCwd(trustCwdRaw);
    const workspaceRegistry = ctx.runtime.ctx.get('workspaceRegistry');
    if (!isWorkspaceRegistry(workspaceRegistry)) {
      ctx.add(
        'Error',
        'Dịch vụ workspace registry chưa sẵn sàng — không thể ghi quyết định trust.'
      );
      return HANDLED;
    }
    workspaceRegistry.set(trustCwd, { trusted: action === 'trust' });
    ctx.add('Trust', `Dự án ${action === 'trust' ? 'được tin tưởng' : 'bỏ tin tưởng'}`);
  } catch (error) {
    ctx.add('Error', error instanceof ValidationError ? error.message : String(error));
  }
  return HANDLED;
}

/**
 * `/dsh <command>` re-dispatches into the native DSH command path. The bare
 * `/dsh` prints usage.
 */
export async function cmdDsh(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed === '/dsh') {
    ctx.add('dsh', 'Usage: /dsh <command> [arguments]');
    return HANDLED;
  }
  if (!trimmed.startsWith('/dsh ')) return undefined;
  const newText = '/' + trimmed.slice(5).trimStart().replace(/^\//, '');
  return ctx.handleSlashCommand(newText);
}
