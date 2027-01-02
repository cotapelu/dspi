import { describe, expect, it, vi } from 'vitest';
import type { Context } from '@deepseek-ai/cordis';
import { RuntimePluginManager } from '../src/runtime/runtime-plugin-manager.ts';
import type { PluginEntryId, PluginInstallRequestId } from '../src/runtime/contract.ts';

const installRequestId = 'req' as PluginInstallRequestId;
const pluginEntryId = 'p' as PluginEntryId;

function makeCtx(service: unknown) {
  return {
    get: vi.fn((key: string) => (key === 'pluginManager' ? service : undefined)),
  } as unknown as Context;
}

describe('RuntimePluginManager', () => {
  it('exposes the mounted plugin manager', () => {
    const service = { tag: 'pluginManager' };
    const mgr = new RuntimePluginManager(makeCtx(service));
    expect(mgr.getManager()).toBe(service);
  });

  it('delegates the management operations', async () => {
    const service = {
      readBundleDetail: vi.fn().mockResolvedValue({ name: 'b' }),
      listVersionExemptions: vi.fn().mockReturnValue({ exemptions: {}, warnings: [] }),
      setVersionExemption: vi.fn().mockResolvedValue({ ok: true }),
      listPlugins: vi.fn().mockResolvedValue([{ id: 'p1' }]),
      listBundles: vi.fn().mockResolvedValue([{ id: 'b1' }]),
      inspect: vi.fn().mockResolvedValue({ spec: 'x' }),
      listVersions: vi.fn().mockResolvedValue([]),
      updateBundle: vi.fn().mockResolvedValue({ ok: true }),
      installBundle: vi.fn().mockResolvedValue({ ok: true }),
      waitForInstall: vi.fn().mockResolvedValue(null),
      cancelInstall: vi.fn().mockResolvedValue(undefined),
      removeBundle: vi.fn().mockResolvedValue({ ok: true }),
      setPluginEnabled: vi.fn().mockResolvedValue({ ok: true }),
      setBundleEnabled: vi.fn().mockResolvedValue({ ok: true }),
    };
    const mgr = new RuntimePluginManager(makeCtx(service));
    expect(await mgr.readBundleDetail('b', 'ts')).toEqual({ name: 'b' });
    expect(mgr.listVersionExemptions()).toEqual({ exemptions: {}, warnings: [] });
    expect(await mgr.setVersionExemption('v1', '1', true)).toEqual({ ok: true });
    expect(await mgr.listPlugins()).toEqual([{ id: 'p1' }]);
    expect(await mgr.listBundles()).toEqual([{ id: 'b1' }]);
    expect(await mgr.inspectPlugin('spec')).toEqual({ spec: 'x' });
    expect(await mgr.listPluginVersions('p')).toEqual([]);
    expect(await mgr.updateBundle('b', '1')).toEqual({ ok: true });
    expect(await mgr.installBundle('spec')).toEqual({ ok: true });
    expect(await mgr.waitForInstall(installRequestId)).toBeNull();
    expect(await mgr.cancelInstall(installRequestId)).toBeUndefined();
    expect(await mgr.removeBundle('b')).toEqual({ ok: true });
    expect(await mgr.setPluginEnabled(pluginEntryId, true)).toEqual({ ok: true });
    expect(await mgr.setBundleEnabled('b', false)).toEqual({ ok: true });
    expect(service.readBundleDetail).toHaveBeenCalled();
  });

  it('throws a clear error when the plugin manager is absent', () => {
    const mgr = new RuntimePluginManager(makeCtx(undefined));
    expect(() => mgr.getManager()).toThrow('Plugin manager unavailable');
  });
});
