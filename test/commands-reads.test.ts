import { describe, expect, it, vi } from 'vitest';
import {
  cmdAuthFailedGuard,
  cmdSession,
  cmdStatus,
} from '../src/interactive-mode/commands-reads.ts';
import { HANDLED } from '../src/interactive-mode/commands-core.ts';
import type { UIContext } from '../src/interactive-mode/ui-types.ts';

function makeCtx(
  overrides: {
    authFailed?: boolean;
    session?: { id: string } | null;
    running?: boolean;
    closing?: boolean;
    statsResult?: unknown;
    statsError?: unknown;
  } = {}
) {
  const raw = {
    runtime: {
      authFailed: overrides.authFailed ?? false,
      session: overrides.session === undefined ? { id: 'sess-1' } : overrides.session,
      stats: vi
        .fn()
        .mockImplementation(() =>
          overrides.statsError !== undefined
            ? Promise.reject(overrides.statsError)
            : Promise.resolve(overrides.statsResult ?? {})
        ),
    },
    add: vi.fn(),
    update: vi.fn(),
    closing: overrides.closing ?? false,
    running: overrides.running ?? false,
    stats: undefined as unknown,
    transcript: { addChild: vi.fn(), removeChild: vi.fn() },
    tui: { requestRender: vi.fn() },
  };
  return { ctx: raw as unknown as UIContext, raw };
}

describe('cmdAuthFailedGuard', () => {
  it('stays out of the way when auth is healthy', async () => {
    const { ctx, raw } = makeCtx();
    expect(await cmdAuthFailedGuard(ctx, '/logout')).toBeUndefined();
    expect(raw.add).not.toHaveBeenCalled();
  });

  it('stays out of the way for plain prompts', async () => {
    const { ctx, raw } = makeCtx({ authFailed: true });
    expect(await cmdAuthFailedGuard(ctx, 'keep going')).toBeUndefined();
    expect(raw.add).not.toHaveBeenCalled();
  });

  it('exempts /status from the lockout', async () => {
    const { ctx, raw } = makeCtx({ authFailed: true });
    expect(await cmdAuthFailedGuard(ctx, '/status')).toBeUndefined();
    expect(raw.add).not.toHaveBeenCalled();
  });

  it('blocks every other command after an auth failure', async () => {
    const { ctx, raw } = makeCtx({ authFailed: true });
    const result = await cmdAuthFailedGuard(ctx, '/logout');
    expect(result).toBe(HANDLED);
    expect(raw.add).toHaveBeenCalledWith('Error', 'Login failed. Run /login.');
  });
});

describe('cmdSession', () => {
  it('prints the active session id', async () => {
    const { ctx, raw } = makeCtx();
    const result = await cmdSession(ctx, '/session');
    expect(result).toBe(HANDLED);
    expect(raw.add).toHaveBeenCalledWith('Session', 'sess-1');
  });

  it('falls back when no session is active', async () => {
    const { ctx, raw } = makeCtx({ session: null });
    await cmdSession(ctx, '/session');
    expect(raw.add).toHaveBeenCalledWith('Session', 'No active session.');
  });

  it('ignores other commands', async () => {
    const { ctx } = makeCtx();
    expect(await cmdSession(ctx, '/sessions')).toBeUndefined();
  });
});

describe('cmdStatus', () => {
  it('ignores other commands', async () => {
    const { ctx, raw } = makeCtx();
    expect(await cmdStatus(ctx, '/statusx')).toBeUndefined();
    expect(raw.update).not.toHaveBeenCalled();
  });

  it('reads stats and shows the status panel', async () => {
    const { ctx, raw } = makeCtx({ statsResult: { model: { provider: 'p' } } });
    const result = await cmdStatus(ctx, '/status');
    expect(result).toBe(HANDLED);
    expect(raw.update).toHaveBeenCalled();
    await vi.waitFor(() => {
      expect(raw.transcript.addChild).toHaveBeenCalledTimes(1);
      expect(raw.tui.requestRender).toHaveBeenCalled();
    });
    expect(ctx.stats).toEqual({ model: { provider: 'p' } });
    expect(raw.runtime.stats).toHaveBeenCalledWith(true, expect.any(Function));
  });

  it('does not paint while the UI is closing', async () => {
    const { ctx, raw } = makeCtx({ closing: true, statsResult: {} });
    await cmdStatus(ctx, '/status');
    await vi.waitFor(() => expect(raw.runtime.stats).toHaveBeenCalled());
    await new Promise((resolve) => setImmediate(resolve));
    expect(raw.transcript.addChild).not.toHaveBeenCalled();
    expect(ctx.stats).toBeUndefined();
  });

  it('reports stats failures and clears the snapshot', async () => {
    const { ctx, raw } = makeCtx({ statsError: new Error('stats boom') });
    await cmdStatus(ctx, '/status');
    await vi.waitFor(() => {
      expect(raw.add).toHaveBeenCalledWith('Error', 'stats boom');
    });
    expect(ctx.stats).toBeUndefined();
    expect(raw.transcript.removeChild).not.toHaveBeenCalled();
  });
});
