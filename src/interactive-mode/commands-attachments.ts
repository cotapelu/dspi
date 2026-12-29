/**
 * Attachment and internal-path commands (`/file`, `/trust`, `/dsh`), split
 * out of ./ui-commands.ts.
 */

import type { UIContext } from './ui-types.ts';
import { HANDLED, type CommandResult } from './commands-core.ts';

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
  const [, action, ...cwdParts] = trimmed.split(' ');
  const trustCwd = cwdParts.join(' ');
  if (action === 'trust' || action === 'distrust') {
    try {
      const workspaceRegistry = ctx.runtime.ctx.get('workspaceRegistry') as
        | { set: (cwd: string, val: { trusted: boolean }) => void }
        | undefined;
      workspaceRegistry?.set(trustCwd, { trusted: action === 'trust' });
      ctx.add('Trust', `Project ${action === 'trust' ? 'trusted' : 'untrusted'}`);
    } catch (error) {
      ctx.add('Error', error instanceof Error ? error.message : String(error));
    }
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
