/**
 * The hook manifest: everything an extension may declare about how it joins
 * DSH, derived from DSH's own types rather than a hand-written list.
 *
 * ## Why the manifest derives instead of listing
 *
 * DSH exposes its extension surface through three merge-extensible type
 * universes — cordis `Events`, the cordis `Context` service table, and a set
 * of merge-extensible `*Map` interfaces — plus a family of registries. A
 * hand-written inventory of those surfaces would be wrong the moment DSH
 * changes, and the failure would be silent: an omitted event simply cannot be
 * hooked, and nothing reports that it ever existed.
 *
 * So the manifest indexes the source of truth instead:
 *
 * ```ts
 * type HookListeners = { [K in keyof Events]?: Events[K] }
 * ```
 *
 * `keyof Events` grows with every package dspi loads, and each entry keeps the
 * exact signature that package declared — including whether the handler takes
 * a `next` callback (a `waterfall`) or not (`emit`, `serial`, `parallel`). A
 * DSH signature change therefore breaks dspi at build time, at the line that
 * declares the wrong handler, rather than at runtime inside a turn.
 *
 * ## Why the augmentation imports are load-bearing
 *
 * cordis declares `Events` and `Context` as *empty* interfaces that packages
 * fill via `declare module`. Without importing the dsh packages, `keyof Events`
 * is `never` and the manifest type silently accepts nothing. The type-only
 * imports below are what puts every `dsh-*` package's contribution into the
 * program; they are not decoration, and removing one narrows the manifest to
 * whatever that package no longer contributes.
 *
 * @module dspi/hook-manifest
 */

// The load-bearing augmentation imports: each one widens `Events`/`Context` by
// that package's declared surface. Order is irrelevant; presence is not.
import type {} from '@deepseek-ai/dsh-action-cards';
import type {} from '@deepseek-ai/dsh-agent';
import type {} from '@deepseek-ai/dsh-commands';
import type {} from '@deepseek-ai/dsh-compaction';
import type {} from '@deepseek-ai/dsh-llm';
import type {} from '@deepseek-ai/dsh-session-projection';
import type {} from '@deepseek-ai/dsh-session';
import type {} from '@deepseek-ai/dsh-subagent';
import type {} from '@deepseek-ai/dsh-system-prompt';
import type {} from '@deepseek-ai/dsh-tools';
import type {} from '@deepseek-ai/dsh-user-approval';
import type {} from '@deepseek-ai/dsh-user-questions';

import type { Context, Events } from '@deepseek-ai/cordis';
import type { CommandDefinition } from '@deepseek-ai/dsh-commands';
import type { PluginRecordMap } from '@deepseek-ai/dsh-session';
import type { ProjectionDefinition } from '@deepseek-ai/dsh-session-projection';
import type { ToolDefinition } from '@deepseek-ai/dsh-tools';
import type { AssembleContext, PromptContext, PromptSection } from '@deepseek-ai/dsh-system-prompt';
import type { SubagentProvider } from '@deepseek-ai/dsh-subagent';
import type { ActionCardKind } from '@deepseek-ai/dsh-action-cards';

/** `Fiber.state` value for an active (live) fiber. */
export const FIBER_STATE_ACTIVE = 2;

/**
 * Every event DSH's loaded packages declare, as one optional-listener map.
 *
 * The value type is the package's own handler signature, so the mode is not
 * restated here — a `waterfall` event's handler already ends in `next`, and an
 * `emit` event's handler does not. Granting a handler for an event the runtime
 * never dispatches is a compile error, not a silent no-op.
 */
export type HookListeners = {
  [K in keyof Events]?: Events[K];
};

/**
 * Every service on the cordis `Context` table, as an optional override map.
 *
 * `provide`-style registrations write here; a plugin declaring a service makes
 * it visible to later plugins through `ctx.get`, exactly as DSH's own services
 * become visible.
 */
export type HookServices = {
  [K in keyof Context]?: unknown;
};

/**
 * One system-prompt variable resolver.
 *
 * The name must match DSH's variable grammar or `systemPrompt.variable()`
 * throws; the resolver runs per assembly and returns `undefined` to omit the
 * substitution this turn.
 */
export interface HookVariable {
  readonly name: string;
  readonly resolve: (context: AssembleContext) => string | undefined;
}

/**
 * Plugin record payload shapes, keyed by their declared `plugin:` type.
 *
 * Typed against `PluginRecordMap` rather than `Record<string, unknown>` so a
 * payload shape must be declared where DSH reads it. A plugin declares its
 * record by augmenting the map:
 *
 * ```ts
 * declare module '@deepseek-ai/dsh-session' {
 *   interface PluginRecordMap {
 *     'plugin:myorg/my-plugin': { readonly revision: number };
 *   }
 * }
 * ```
 *
 * dspi's own `plugin:dspi/loop-mode` is declared that way in
 * `hooks/loop-mode.ts`, so it appears here and nowhere else.
 */
export type HookRecords = {
  [K in keyof PluginRecordMap]?: PluginRecordMap[K];
};

/**
 * Everything one extension declares.
 *
 * Every field is optional: a plugin that only listens to `agent/status` writes
 * one key and nothing else. Fields are grouped by *mechanism* rather than by
 * domain so the list stays stable as DSH grows — a new registry arrives by
 * landing in an existing group, or by adding a group here.
 */
export interface HookManifest {
  /** Event listeners across all four dispatch modes. */
  readonly on?: HookListeners;
  /** Tools the model may call, registered on `ctx.tools`. */
  readonly tools?: readonly ToolDefinition[];
  /** Ordered system-prompt sections, registered on `ctx.systemPrompt`. */
  readonly sections?: readonly PromptSection[];
  /** System-prompt context providers, registered on `ctx.systemPrompt`. */
  readonly contexts?: readonly PromptContext[];
  /** `{{variable}}` resolvers, registered on `ctx.systemPrompt`. */
  readonly variables?: readonly HookVariable[];
  /** State machines published to clients through `ctx.sessionProjections`. */
  readonly projections?: readonly ProjectionDefinition<string, never>[];
  /** Subagent providers registered on `ctx.subagents`. */
  readonly providers?: readonly SubagentProvider[];
  /**
   * Slash commands registered on `ctx.commands`.
   *
   * A `CommandDefinition`, not a `CommandDescriptor`: the descriptor is the
   * discovery-UI projection and carries no `handler`, so declaring one here
   * would register a command that can never run.
   */
  readonly commands?: readonly CommandDefinition[];
  /** Action-card kinds registered on `ctx.actionCards`. */
  readonly cards?: readonly ActionCardKind<never>[];
  /** Plugin record payload shapes, keyed by their declared `plugin:` type. */
  readonly records?: HookRecords;
  /** Service registrations written onto the context table. */
  readonly services?: HookServices;
  /**
   * The raw cordis context, for the surface this manifest has not modeled.
   *
   * This is the "full" escape hatch: with it a plugin can reach anything DSH
   * exposes without waiting for this file to grow a field. It is also the field
   * that makes the manifest equivalent to handing over `apply(ctx)` — so the
   * grant audit records it explicitly rather than burying it.
   */
  readonly ctx?: Context;
}

/** What a granted extension receives back, so it can clean up after itself. */
export interface HookGrant {
  /** Stable identity the grant was issued to, as recorded in the audit log. */
  readonly id: string;
  /** Every event listener this grant registered, in registration order. */
  readonly listeners: readonly string[];
  /** Every registry entry this grant contributed, as `registry.name`. */
  readonly registrations: readonly string[];
  /**
   * Undo the grant. Idempotent: a second call is a no-op, so a plugin may call
   * it from both its own teardown and the host's.
   */
  dispose(): void;
}

/** One row of the grant audit trail, for `docs/HOOKS.md` and runtime logs. */
export interface HookAuditRow {
  readonly id: string;
  readonly events: readonly string[];
  readonly registrations: readonly string[];
  readonly rawContext: boolean;
  readonly at: number;
}

/**
 * Whether one manifest asks for anything at all.
 *
 * A manifest with no keys is a valid no-op grant, but it is far more likely to
 * be a typo'd or truncated declaration — so the host reports it instead of
 * quietly granting nothing.
 */
export function isEmptyManifest(manifest: HookManifest): boolean {
  if (manifest.ctx !== undefined) return false;
  const groups: readonly (readonly unknown[] | Record<string, unknown> | undefined)[] = [
    manifest.on,
    manifest.tools,
    manifest.sections,
    manifest.contexts,
    manifest.variables,
    manifest.projections,
    manifest.providers,
    manifest.commands,
    manifest.cards,
    manifest.records,
    manifest.services,
  ];
  return groups.every((group) => group === undefined || Object.keys(group).length === 0);
}

/**
 * The event names one manifest asks to listen to, in declaration order.
 *
 * Declaration order matters because DSH dispatches `serial` and `waterfall`
 * events in listener order; a plugin that needs to run after another declares
 * itself later.
 */
export function manifestEventNames(manifest: HookManifest): string[] {
  if (manifest.on === undefined) return [];
  return Object.keys(manifest.on);
}
