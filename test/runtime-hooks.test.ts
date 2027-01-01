import { describe, expect, it, vi } from 'vitest';
import type { Context } from '@deepseek-ai/cordis';
import { HookHost } from '../src/runtime/hook-host.ts';
import type { HookGrant, HookManifest } from '../src/runtime/hook-manifest.ts';
import { RuntimeHooks } from '../src/runtime/runtime-hooks.ts';

function sentinel<T>(): T {
  return undefined as unknown as T;
}

function makeHost() {
  return {
    grant: vi.fn(),
    revoke: vi.fn(),
    auditTrail: vi.fn().mockReturnValue([]),
    has: vi.fn(),
    dispose: vi.fn(),
  };
}

describe('RuntimeHooks', () => {
  it('uses the injected hook host when provided', () => {
    const host = makeHost();
    const hooks = new RuntimeHooks({} as unknown as Context, host as unknown as HookHost);
    expect(hooks.getHookHost()).toBe(host);
  });

  it('creates a real HookHost when none is injected', () => {
    const hooks = new RuntimeHooks({} as unknown as Context);
    expect(hooks.hooks).toBeInstanceOf(HookHost);
    expect(hooks.getHookHost()).toBe(hooks.hooks);
  });

  it('grantHooks delegates to the host and returns its handle', () => {
    const host = makeHost();
    const grant = sentinel<HookGrant>();
    host.grant.mockReturnValue(grant);
    const manifest = sentinel<HookManifest>();
    const hooks = new RuntimeHooks({} as unknown as Context, host as unknown as HookHost);

    const result = hooks.grantHooks('plugin-a', manifest);

    expect(host.grant).toHaveBeenCalledWith('plugin-a', manifest);
    expect(result).toBe(grant);
  });

  it('revokeHooks delegates to the host', () => {
    const host = makeHost();
    const hooks = new RuntimeHooks({} as unknown as Context, host as unknown as HookHost);
    hooks.revokeHooks('plugin-a');
    expect(host.revoke).toHaveBeenCalledWith('plugin-a');
  });

  it('hookAudit delegates to the host audit trail', () => {
    const host = makeHost();
    const trail = [{ id: 'plugin-a', events: [], registrations: [], rawContext: false, at: 1 }];
    host.auditTrail.mockReturnValue(trail);
    const hooks = new RuntimeHooks({} as unknown as Context, host as unknown as HookHost);
    expect(hooks.hookAudit()).toBe(trail);
  });

  it('hasHookGrant delegates to the host has()', () => {
    const host = makeHost();
    host.has.mockReturnValue(true);
    const hooks = new RuntimeHooks({} as unknown as Context, host as unknown as HookHost);
    expect(hooks.hasHookGrant('plugin-a')).toBe(true);
    expect(host.has).toHaveBeenCalledWith('plugin-a');
  });

  it('dispose delegates to the host', () => {
    const host = makeHost();
    const hooks = new RuntimeHooks({} as unknown as Context, host as unknown as HookHost);
    hooks.dispose();
    expect(host.dispose).toHaveBeenCalled();
  });
});
