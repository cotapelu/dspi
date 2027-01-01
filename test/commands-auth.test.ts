import { describe, expect, it, vi } from 'vitest';
import { cmdAuth } from '../src/interactive-mode/commands-auth.ts';
import { HANDLED } from '../src/interactive-mode/commands-core.ts';
import type { UIContext } from '../src/interactive-mode/ui-types.ts';

function makeCtx(providers: { value: string }[] = [{ value: 'kilo' }, { value: 'openai-codex' }]) {
  const raw = {
    runtime: { authProviders: vi.fn().mockReturnValue(providers) },
    add: vi.fn(),
    signIn: vi.fn(),
    signOut: vi.fn(),
  };
  return { ctx: raw as unknown as UIContext, raw };
}

describe('cmdAuth', () => {
  it('ignores commands that are not /login or /logout', async () => {
    const { ctx } = makeCtx();
    expect(await cmdAuth(ctx, '/help')).toBeUndefined();
    expect(await cmdAuth(ctx, 'login kilo')).toBeUndefined();
  });

  it('/login without an argument signs in with no provider', async () => {
    const { ctx, raw } = makeCtx();
    const result = await cmdAuth(ctx, '/login');
    expect(result).toBe(HANDLED);
    expect(raw.signIn).toHaveBeenCalledWith(undefined);
    expect(raw.signOut).not.toHaveBeenCalled();
  });

  it('/logout without an argument signs out with no provider', async () => {
    const { ctx, raw } = makeCtx();
    const result = await cmdAuth(ctx, '/logout');
    expect(result).toBe(HANDLED);
    expect(raw.signOut).toHaveBeenCalledWith(undefined);
    expect(raw.signIn).not.toHaveBeenCalled();
  });

  it('treats trailing whitespace as no argument', async () => {
    const { ctx, raw } = makeCtx();
    await cmdAuth(ctx, '/login   ');
    expect(raw.signIn).toHaveBeenCalledWith(undefined);
  });

  it('signs in with the normalized provider alias', async () => {
    const { ctx, raw } = makeCtx();
    await cmdAuth(ctx, '/login codex');
    expect(raw.signIn).toHaveBeenCalledWith('openai-codex');
  });

  it('lists the available providers for an unknown provider', async () => {
    const { ctx, raw } = makeCtx();
    const result = await cmdAuth(ctx, '/login nope');
    expect(result).toBe(HANDLED);
    expect(raw.add).toHaveBeenCalledWith(
      'Error',
      'Unknown provider: nope. Choose from: kilo, openai-codex.'
    );
    expect(raw.signIn).not.toHaveBeenCalled();
  });

  it('refuses multi-word arguments with a usage error', async () => {
    const { ctx, raw } = makeCtx();
    const result = await cmdAuth(ctx, '/login a b');
    expect(result).toBe(HANDLED);
    expect(raw.add).toHaveBeenCalledWith('Error', 'Usage: /login [provider]');
    expect(raw.signIn).not.toHaveBeenCalled();
  });

  it('refuses multi-word logout arguments with a usage error', async () => {
    const { ctx, raw } = makeCtx();
    const result = await cmdAuth(ctx, '/logout a b');
    expect(result).toBe(HANDLED);
    expect(raw.add).toHaveBeenCalledWith('Error', 'Usage: /logout [provider]');
    expect(raw.signOut).not.toHaveBeenCalled();
  });
});
