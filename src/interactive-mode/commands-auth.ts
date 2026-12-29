/**
 * The auth command (`/login`, `/logout`), split out of ./ui-commands.ts.
 */

import type { UIContext } from './ui-types.ts';
import { HANDLED, type CommandResult } from './commands-core.ts';
import { normalizeProvider } from '../runtime/provider.ts';

// ===== Auth =====

/** The provider must be in the runtime's list, or the user gets the list. */
function authProviderAvailable(ctx: UIContext, provider: string): boolean {
  const available = ctx.runtime.authProviders();
  if (
    available.some((item: import('../runtime/contract.ts').AuthProvider) => item.value === provider)
  )
    return true;
  ctx.add(
    'Error',
    `Unknown provider: ${provider}. Choose from: ${available
      .map((item: import('../runtime/contract.ts').AuthProvider) => item.value)
      .join(', ')}.`
  );
  return false;
}

export async function cmdAuth(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  const authCommand = /^\/(login|logout)(?:\s+(.*))?$/.exec(trimmed);
  if (!authCommand) return undefined;
  const action = authCommand[1] as 'login' | 'logout';
  const argument = authCommand[2]?.trim();
  if (argument && /\s/.test(argument)) {
    ctx.add('Error', `Usage: /${action} [provider]`);
    return HANDLED;
  }
  const provider = argument ? normalizeProvider(argument) : undefined;
  if (provider !== undefined && !authProviderAvailable(ctx, provider)) return HANDLED;
  if (action === 'login') void ctx.signIn(provider);
  else void ctx.signOut(provider);
  return HANDLED;
}
