/**
 * The narrow TUI surface dspi's components and loaders consume — the
 * picker/catalog/job/auth shapes split out of ./contract.ts. Pure types.
 */

import type { Route } from './contract.ts';

/** The narrow TUI surface dspi's components and loaders actually consume. */
export interface TuiHost {
  requestRender(force?: boolean): void;
}

/** One row in the model catalog the interactive selector consumes. */
export interface CatalogModel {
  provider: string;
  id: string;
  name: string;
  [key: string]: unknown;
}

/**
 * The model-catalog surface the interactive selector was ported against.
 * `refresh` and `getError` are optional: a static catalog needs neither.
 *
 * The optional hooks are declared `this: void` — they never read instance
 * state — so callers may reference them unbound (e.g. to test presence).
 */
export interface ModelRuntime {
  getAvailableSnapshot(): CatalogModel[];
  getModel(provider: string, id: string): CatalogModel | undefined;
  getError?(this: void): string | undefined;
  refresh?(this: void, options: { signal: AbortSignal }): Promise<unknown>;
}

/** Opaque id type used by the session layer. */
export type SessionIdLike = string;

/** Current model selection with optional effort. */
export interface SelectionInfo extends Route {
  effort?: string;
}

/** Available reasoning efforts for the current model. */
export interface EffortsInfo {
  current: string;
  defaultEffort?: string;
  options: readonly string[];
}

/** One saved session shown in the session picker. */
export interface SessionSummary {
  id: string;
  title: string;
  directory?: string;
  archived: boolean;
  pinned: boolean;
  modified: number;
  messageCount: number;
}

/** A fork point (completed turn) for session forking. */
export interface ForkPoint {
  value: string;
  label: string;
  description: string;
}

/** Background job summary. */
export interface JobInfo {
  id: string;
  label: string;
  status: string;
  owner: string;
  progress?: string;
}

/**
 * One discovered subagent child (DSH's recursive catalog walk).
 * `activity` observes a resident Session right now — it is deliberately not
 * a durable outcome and never a continuation guarantee.
 */
export interface SubagentInfo {
  id: string;
  /** Durable creation label when the child carries one. */
  label: string;
  /** Slash-separated names from the requested root, when the child is named. */
  path?: string;
  /** Edge distance from the root; direct children are `1`. */
  depth: number;
  activity: 'running' | 'inactive';
  hasChildren: boolean;
}

/** Job output for detail view. */
export interface JobOutput {
  text: string;
  lossy?: boolean;
  chunks?: readonly unknown[];
}

/** Auth provider entry for login selector. */
export interface AuthProvider {
  value: string;
  label: string;
  description: string;
}

/** Authorization flow detail. */
export interface AuthorizationFlow {
  key: string;
  label: string;
  methods: readonly { id: string; label: string }[];
}

/** Generic choice set for pickers (sessions, directories, mode, permissions). */
export interface ChoiceSet {
  current?: string;
  options: { value: string; label: string; description?: string }[];
}

/** Model connection test result. */
export type ModelConnectionTestResult = { ok: true } | { ok: false; error: string };

/** Tool definition shape (minimal). */
export interface ToolDefinition {
  name: string;
  description?: string;
  parameters?: Record<string, unknown>;
  [key: string]: unknown;
}
