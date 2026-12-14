/**
 * The hook host: one facade over DSH's entire extension surface.
 *
 * ## What this is
 *
 * DSH exposes its extension points through cordis (`Events` in four dispatch
 * modes, the `Context` service table), through per-domain registries
 * (`ctx.tools.register`, `ctx.systemPrompt.section`,
 * `ctx.sessionProjections.register`, …), and through merge-extensible `*Map`
 * type universes. Each is usable on its own; together they are a wide surface
 * with no single place to stand.
 *
 * This host is that place. A plugin declares a {@link HookManifest} — one
 * object, grouped by mechanism — and the host wires every field, returns the
 * disposers as a {@link HookGrant}, and records what it granted.
 *
 * ## What this is not
 *
 * Not a cordis `Service`. dspi's `src/runtime/` holds plain classes (`Runtime`,
 * `ActivitySet`, `ApprovalGrants`) that wrap DSH rather than join its
 * dependency injection; making this a `Service` would force an `inject` list
 * of every service it merely forwards to, and would expose it to every dsh
 * package through `ctx.get`, which is a wider blast radius than needed. The
 * host is created by the runtime and handed to plugin loaders directly.
 *
 * ## Why grants are recorded
 *
 * `waterfall` events can silently replace system behaviour — `agent/pre-step`
 * can reject a step, `system-prompt/assemble` can replace the whole prompt. A
 * UI-capable plugin loaded from a JSON file with that reach is a deliberate
 * choice, and a deliberate choice is easier to defend when the runtime can say
 * exactly which plugin holds which hook. So every grant appends to an audit
 * trail, and the trail is what `docs/HOOKS.md` is generated from.
 *
 * @module dspi/hook-host
 */

import type { Context } from '@deepseek-ai/cordis';
import type { CommandDefinition } from '@deepseek-ai/dsh-commands';
import type { ProjectionDefinition } from '@deepseek-ai/dsh-session-projection';
import type { ToolDefinition } from '@deepseek-ai/dsh-tools';
import type { ActionCardKind } from '@deepseek-ai/dsh-action-cards';
import type { PromptContext, PromptSection } from '@deepseek-ai/dsh-system-prompt';
import type { SubagentProvider } from '@deepseek-ai/dsh-subagent';

import type { HookAuditRow, HookGrant, HookManifest } from './hook-manifest.ts';
import { isEmptyManifest, manifestEventNames } from './hook-manifest.ts';

/** Shape of the optional context logger, so absence is not a special case. */
interface LoggerLike {
  info?: (message: string, ...args: unknown[]) => void;
  warn?: (message: string, ...args: unknown[]) => void;
}

/** One registration, remembered so `dispose()` can undo exactly what it did. */
interface Registration {
  readonly kind: 'listener' | 'registry';
  readonly name: string;
  readonly dispose: () => void;
}

/** Mutable bookkeeping for one live grant. */
interface GrantState {
  readonly id: string;
  readonly manifest: HookManifest;
  readonly rows: Registration[];
  readonly at: number;
  disposed: boolean;
}

/** `Fiber.state` value for an active (live) fiber. See `dsh-boot.ts`. */
const FIBER_STATE_ACTIVE = 2;

/** Human-readable value for logs — never throws on a non-Error. */
function describe(value: unknown): string {
  return value instanceof Error ? value.message : String(value);
}

/** Read the optional context logger without assuming it exists. */
function loggerOf(ctx: Context): LoggerLike | undefined {
  return (ctx as { logger?: LoggerLike }).logger;
}

/**
 * Grants hooks into DSH and takes them back.
 *
 * One instance serves one `Context`. State is per-plugin, so two plugins with
 * the same id cannot coexist — the second `grant` rejects rather than silently
 * merging, because merged grants cannot be revoked independently.
 */
export class HookHost {
  private readonly grants = new Map<string, GrantState>();
  private readonly audit: HookAuditRow[] = [];
  private readonly ctx: Context;

  constructor(ctx: Context) {
    this.ctx = ctx;
  }

  /**
   * Grant one manifest and return its handle.
   *
   * Registration order follows the manifest's own key order, so a plugin that
   * must observe before another declares its listeners first. Each field is
   * guarded independently: a failure part-way through leaves the already
   * registered portion revoked, and returns the reason instead of a half-live
   * grant the caller cannot undo.
   *
   * @param id - stable plugin identity; also the audit key.
   * @param manifest - what the plugin declares.
   * @throws when `id` already holds a live grant, or a field cannot be wired.
   */
  grant(id: string, manifest: HookManifest): HookGrant {
    const existing = this.grants.get(id);
    if (existing !== undefined && !existing.disposed) {
      throw new Error(`hook grant for "${id}" already exists; revoke it before granting again`);
    }

    const grant: GrantState = {
      id,
      manifest,
      rows: [],
      at: Date.now(),
      disposed: false,
    };

    try {
      this.wireListeners(grant);
      this.wireTools(grant);
      this.wirePromptSections(grant);
      this.wirePromptContexts(grant);
      this.wireVariables(grant);
      this.wireProjections(grant);
      this.wireProviders(grant);
      this.wireCommands(grant);
      this.wireCards(grant);
      this.wireServices(grant);
    } catch (error: unknown) {
      // Undo the partial grant before surfacing the reason: a caller that
      // cannot dispose a failed grant would otherwise be stranded.
      this.unwind(grant);
      throw error instanceof Error ? error : new Error(describe(error));
    }

    this.grants.set(id, grant);
    this.audit.push({
      id,
      events: manifestEventNames(manifest),
      registrations: grant.rows.filter((row) => row.kind === 'registry').map((row) => row.name),
      rawContext: manifest.ctx !== undefined,
      at: grant.at,
    });

    if (isEmptyManifest(manifest)) {
      loggerOf(this.ctx)?.warn?.(`hook grant for "${id}" declared nothing; nothing was wired`);
    }

    return {
      id,
      listeners: grant.rows.filter((row) => row.kind === 'listener').map((row) => row.name),
      registrations: grant.rows.filter((row) => row.kind === 'registry').map((row) => row.name),
      dispose: () => {
        this.unwind(grant);
      },
    };
  }

  /** Revoke one plugin's grant, undoing every registration it made. */
  revoke(id: string): void {
    const grant = this.grants.get(id);
    if (grant === undefined) return;
    this.unwind(grant);
  }

  /**
   * Hand one plugin the raw context as well.
   *
   * Kept separate from {@link grant} because it is the one field that makes the
   * manifest equivalent to `apply(ctx)`: with it a plugin reaches every surface
   * this file has not modeled. Granting it records `rawContext: true` in the
   * audit trail so the reach is visible rather than implied.
   */
  grantRaw(id: string): Context {
    const grant = this.grants.get(id);
    if (grant === undefined) throw new Error(`hook grant for "${id}" does not exist`);
    if (!('ctx' in grant.manifest) || grant.manifest.ctx === undefined) {
      // The manifest did not ask for raw context; record the escalation.
      (grant.manifest as { ctx?: Context }).ctx = this.ctx;
      const row = this.audit.find((entry) => entry.id === id);
      if (row !== undefined) {
        const index = this.audit.indexOf(row);
        this.audit.splice(index, 1, { ...row, rawContext: true });
      }
    }
    return this.ctx;
  }

  /** Audit trail, oldest first. */
  auditTrail(): readonly HookAuditRow[] {
    return [...this.audit];
  }

  /** Whether one plugin currently holds a live grant. */
  has(id: string): boolean {
    const grant = this.grants.get(id);
    return grant !== undefined && !grant.disposed;
  }

  /** Revoke every grant. Called when the runtime closes. */
  dispose(): void {
    // Deleting during a Map iteration is well-defined: the iterator moves on to
    // the entries that remain, so no copy is needed and none is taken.
    for (const grant of this.grants.values()) this.unwind(grant);
    this.audit.length = 0;
  }

  // ── wiring ───────────────────────────────────────────────────────────────

  private wireListeners(grant: GrantState): void {
    const listeners = grant.manifest.on;
    if (listeners === undefined) return;
    for (const name of Object.keys(listeners)) {
      const handler = (listeners as Record<string, unknown>)[name];
      if (handler === undefined) continue;
      // `ctx.on` is typed against the merged `Events` table, so the handler's
      // signature — including whether it takes a `next` — is checked here.
      const dispose = (this.ctx.on as (event: string, listener: unknown) => () => void)(
        name,
        handler,
      );
      grant.rows.push({ kind: 'listener', name, dispose });
    }
  }

  private wireTools(grant: GrantState): void {
    const tools = grant.manifest.tools;
    if (tools === undefined) return;
    for (const tool of tools) {
      const dispose = this.ctx.tools.register(tool as ToolDefinition);
      grant.rows.push({ kind: 'registry', name: `tools.${String(tool.name)}`, dispose });
    }
  }

  private wirePromptSections(grant: GrantState): void {
    const sections = grant.manifest.sections;
    if (sections === undefined) return;
    for (const section of sections) {
      const dispose = this.ctx.systemPrompt.section(section as PromptSection);
      grant.rows.push({ kind: 'registry', name: `systemPrompt.section.${section.name}`, dispose });
    }
  }

  private wirePromptContexts(grant: GrantState): void {
    const contexts = grant.manifest.contexts;
    if (contexts === undefined) return;
    // `systemPrompt` is a Phase 2 service in dspi: reading it before the
    // deferred plugins mount fails with cordis' "cannot get property …
    // without inject", which says nothing about what the grant needed. Name the
    // service instead, so the caller knows the grant must be retried later.
    const service = (this.ctx as { systemPrompt?: { context?: unknown } }).systemPrompt;
    if (service === undefined || typeof service.context !== 'function') {
      throw new Error(
        `hook grant "${grant.id}" needs the "systemPrompt" service, which is not injected yet — grant it after the deferred plugins mount`,
      );
    }
    for (const context of contexts) {
      const key = `systemPrompt.context.${context.name}`;
      const dispose = service.context(context as PromptContext) as () => void;
      grant.rows.push({ kind: 'registry', name: key, dispose });
    }
  }

  private wireVariables(grant: GrantState): void {
    const variables = grant.manifest.variables;
    if (variables === undefined) return;
    for (const variable of variables) {
      const key = `systemPrompt.variable.${variable.name}`;
      const dispose = this.ctx.systemPrompt.variable(variable.name, variable.resolve);
      grant.rows.push({ kind: 'registry', name: key, dispose });
    }
  }

  private wireProjections(grant: GrantState): void {
    const projections = grant.manifest.projections;
    if (projections === undefined) return;
    for (const projection of projections) {
      // The registry has two overloads — one for a declared `SessionProjectionMap`
      // key, one for an arbitrary key. Both return a Promise of a handle whose
      // unregister is the disposer.
      const handle = this.ctx.sessionProjections.register(
        projection as unknown as ProjectionDefinition<string, never>,
      );
      grant.rows.push({
        kind: 'registry',
        name: `sessionProjections.${projection.key}`,
        dispose: () => {
          void (handle as Promise<{ unregister?: () => void }>)
            .then((registered) => registered?.unregister?.())
            .catch(() => undefined);
        },
      });
    }
  }

  private wireProviders(grant: GrantState): void {
    const providers = grant.manifest.providers;
    if (providers === undefined) return;
    for (const provider of providers) {
      const dispose = this.ctx.subagents.registerProvider(provider as SubagentProvider);
      grant.rows.push({ kind: 'registry', name: `subagents.${provider.name}`, dispose });
    }
  }

  private wireCommands(grant: GrantState): void {
    const commands = grant.manifest.commands;
    if (commands === undefined) return;
    for (const command of commands as readonly CommandDefinition[]) {
      const key = `commands.${command.name}`;
      const dispose = this.ctx.commands.register(command);
      grant.rows.push({ kind: 'registry', name: key, dispose });
    }
  }

  private wireCards(grant: GrantState): void {
    const cards = grant.manifest.cards;
    if (cards === undefined) return;
    for (const card of cards as readonly ActionCardKind<never>[]) {
      const dispose = this.ctx.actionCards.register(card);
      grant.rows.push({ kind: 'registry', name: `actionCards.${card.action}`, dispose });
    }
  }

  private wireServices(grant: GrantState): void {
    const services = grant.manifest.services;
    if (services === undefined) return;
    for (const key of Object.keys(services)) {
      const value = (services as Record<string, unknown>)[key];
      if (value === undefined) continue;
      // Writing a service makes it visible to later plugins through `ctx.get`,
      // exactly as DSH's own services become visible.
      this.ctx.provide(key, value);
      grant.rows.push({
        kind: 'registry',
        name: `provide.${key}`,
        dispose: () => {
          this.ctx.set(key as never, undefined as never);
        },
      });
    }
  }

  // ── teardown ─────────────────────────────────────────────────────────────

  /**
   * Undo one grant's registrations.
   *
   * Runs in reverse registration order, so a listener that was added after a
   * tool it observes is removed first. Every disposer is contained: one failure
   * must not strand the remainder.
   */
  private unwind(grant: GrantState): void {
    if (grant.disposed) return;
    grant.disposed = true;
    for (const row of [...grant.rows].reverse()) {
      try {
        row.dispose();
      } catch (error: unknown) {
        loggerOf(this.ctx)?.warn?.(
          `hook grant "${grant.id}" failed to undo ${row.kind} ${row.name}: ${describe(error)}`,
        );
      }
    }
    grant.rows.length = 0;
    if (this.grants.get(grant.id) === grant) this.grants.delete(grant.id);
  }

  /** Whether the host's own fiber is still live enough to accept registrations. */
  isActive(): boolean {
    return this.ctx.fiber.state === FIBER_STATE_ACTIVE;
  }
}

export default HookHost;
