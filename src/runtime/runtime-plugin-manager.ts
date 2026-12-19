/**
 * Runtime Plugin Manager — extracted from Runtime class.
 * Handles profile composition and plugin management.
 */

import type { Context } from '@deepseek-ai/cordis';

export class RuntimePluginManager {
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  private get pluginManager(): import('./contract.ts').PluginManager {
    const svc = this.ctx.get('pluginManager');
    if (!svc) throw new Error('Plugin manager unavailable; deferred plugins not attached yet');
    return svc as import('./contract.ts').PluginManager;
  }

  /** Expose the raw plugin manager for getters that need it. */
  getManager(): import('./contract.ts').PluginManager {
    return this.pluginManager;
  }

  /** Read bundle detail. */
  async readBundleDetail(
    name: string,
    language: string,
    options?: { npmFileSources?: import('@deepseek-ai/dsh-plugin-detail/types').NpmFileSource[] },
  ): Promise<import('./contract.ts').BundleDetail> {
    return this.pluginManager.readBundleDetail(name, language, options);
  }

  /** List version exemptions. */
  listVersionExemptions(): { exemptions: Record<string, string[]>; warnings: string[] } {
    return this.pluginManager.listVersionExemptions();
  }

  /** Set version exemption. */
  async setVersionExemption(
    packageVersion: string,
    runtimeVersion: string,
    enabled: boolean,
    acceptRisk?: boolean,
  ): Promise<import('./contract.ts').ChangeResult> {
    return this.pluginManager.setVersionExemption(
      packageVersion,
      runtimeVersion,
      enabled,
      acceptRisk,
    );
  }

  /** List plugins. */
  async listPlugins(): Promise<import('./contract.ts').PluginInfo[]> {
    return this.pluginManager.listPlugins();
  }

  /** List bundles. */
  async listBundles(): Promise<import('./contract.ts').BundleInfo[]> {
    return this.pluginManager.listBundles();
  }

  /** Inspect a plugin spec. */
  async inspectPlugin(
    spec: string,
    options?: import('./contract.ts').InspectOptions,
    signal?: AbortSignal,
  ): Promise<import('./contract.ts').PluginSpecInspection> {
    return this.pluginManager.inspect(spec, options, signal);
  }

  /** List plugin versions. */
  async listPluginVersions(
    name: string,
    options?: import('./contract.ts').ListVersionsOptions,
    signal?: AbortSignal,
  ): Promise<import('./contract.ts').PluginVersionList> {
    return this.pluginManager.listVersions(name, options, signal);
  }

  /** Update a bundle. */
  async updateBundle(
    name: string,
    version: string,
    options?: import('./contract.ts').UpdateBundleOptions,
  ): Promise<import('./contract.ts').PluginUpdateResult> {
    return this.pluginManager.updateBundle(name, version, options);
  }

  /** Install a bundle. */
  async installBundle(
    spec: string,
    options?: import('./contract.ts').InstallBundleOptions,
  ): Promise<import('./contract.ts').ChangeResult> {
    return this.pluginManager.installBundle(spec, options);
  }

  /** Wait for installation. */
  async waitForInstall(
    requestId: import('./contract.ts').PluginInstallRequestId,
  ): Promise<import('./contract.ts').ChangeResult | null> {
    return this.pluginManager.waitForInstall(requestId);
  }

  /** Cancel installation. */
  async cancelInstall(
    requestId: import('./contract.ts').PluginInstallRequestId,
  ): Promise<import('./contract.ts').PluginInstallCancellation> {
    return this.pluginManager.cancelInstall(requestId);
  }

  /** Remove a bundle. */
  async removeBundle(name: string): Promise<import('./contract.ts').ChangeResult> {
    return this.pluginManager.removeBundle(name);
  }

  /** Set plugin enabled. */
  async setPluginEnabled(
    id: import('./contract.ts').PluginEntryId,
    enabled: boolean,
  ): Promise<import('./contract.ts').ChangeResult> {
    return this.pluginManager.setPluginEnabled(id, enabled);
  }

  /** Set bundle enabled. */
  async setBundleEnabled(
    name: string,
    enabled: boolean,
  ): Promise<import('./contract.ts').ChangeResult> {
    return this.pluginManager.setBundleEnabled(name, enabled);
  }
}
