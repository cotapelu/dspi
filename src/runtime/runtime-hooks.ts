/**
 * Runtime Hooks — extracted from Runtime class.
 * Handles hook host and grant management.
 */

import type { Context } from '@deepseek-ai/cordis';
import type { HookGrant, HookManifest } from './hook-manifest.ts';
import { HookHost } from './hook-host.ts';
import { validateNonEmptyString } from './runtime-validation.ts';
import { traceDelegateOperation } from './operation-trace.ts';

export class RuntimeHooks {
  readonly hooks: HookHost;

  constructor(ctx: Context, hooks?: HookHost) {
    this.hooks = hooks ?? new HookHost(ctx);
  }

  /**
   * Grant one plugin's hook manifest and return its handle.
   *
   * This is the single door a custom plugin walks through: whatever the
   * manifest declares — events across all four dispatch modes, tools, prompt
   * sections, projections, providers, commands, cards, service registrations —
   * is wired here and revoked by `dispose()` on the returned handle, or by
   * {@link revokeHooks} when the runtime shuts down.
   */
  grantHooks(id: string, manifest: HookManifest): HookGrant {
    validateNonEmptyString(id, 'id');
    traceDelegateOperation('hooks', 'grantHooks');
    return this.hooks.grant(id, manifest);
  }

  /** Revoke one plugin's grant, undoing everything it registered. */
  revokeHooks(id: string): void {
    validateNonEmptyString(id, 'id');
    traceDelegateOperation('hooks', 'revokeHooks');
    this.hooks.revoke(id);
  }

  /** Audit trail of live grants, for `/debug` and `docs/HOOKS.md`. */
  hookAudit(): readonly {
    id: string;
    events: readonly string[];
    registrations: readonly string[];
    rawContext: boolean;
    at: number;
  }[] {
    return this.hooks.auditTrail();
  }

  /** Whether one plugin currently holds a live grant. */
  hasHookGrant(id: string): boolean {
    validateNonEmptyString(id, 'id');
    traceDelegateOperation('hooks', 'hasHookGrant');
    return this.hooks.has(id);
  }

  /** Revoke every grant. Called when the runtime closes. */
  dispose(): void {
    this.hooks.dispose();
  }

  /** Get the hook host instance for external access. */
  getHookHost(): import('./hook-host.ts').HookHost {
    return this.hooks;
  }
}
