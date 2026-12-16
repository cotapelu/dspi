/**
 * Session connection — opening (or resuming) a session on a route, and the
 * light-weight model switch used by `/model`.
 *
 * Extracted from `ui.ts`. Both functions receive the shared `ctx` object; the
 * longer `connect` path owns history replay, transcript clearing, footer
 * refresh and the startup auth-failure retry, while `switchModel` is the light
 * path that keeps the live transcript when only the route changes.
 */

import type { Route } from '../runtime/contract.ts';
import { MAX_HISTORY_ROWS } from '../utils/constants.ts';
import type { Runtime } from '../runtime/runtime.ts';
import { commandMenu } from './commands.ts';
import { historyRows } from './history.ts';
import { latestTodos } from './todo-hud.ts';
import { refreshSubagents } from './subagent-hud.ts';
import { ToolRow } from './tools.ts';
import { isAuthFailure } from '../runtime-events.ts';
import { Text } from '@earendil-works/pi-tui';
import { dim } from './theme.ts';
import type { UIContext } from './ui-types.ts';

/** Options for {@link connect} — keeps the signature to a single route argument. */
export interface ConnectOptions {
  /** Resume an existing session instead of starting a new one. */
  sessionId?: string;
  /** Announce the model in the transcript after connecting. */
  notifyModel?: boolean;
  /** Connecting during startup — an auth failure defers the retry. */
  startup?: boolean;
  /** Directory to switch to when resuming. */
  directory?: string;
  /** Keep the current transcript instead of clearing it. */
  keepTranscript?: boolean;
}

/**
 * Resume into the requested directory when the route asked for one: the
 * caller's own `directory`, or the remembered startup resume directory. The
 * remembered entry is consumed once applied.
 */
async function applyResumeDirectory(
  ctx: UIContext,
  runtime: Runtime,
  sessionId: string | undefined,
  directory: string | undefined,
): Promise<string | undefined> {
  const requestedDirectory =
    directory ??
    (sessionId !== undefined && sessionId === ctx.initial.resume ? ctx.resumeDirectory : undefined);
  if (sessionId !== undefined && requestedDirectory !== undefined) {
    await runtime.cd(requestedDirectory);
    if (ctx.resumeDirectory === requestedDirectory) ctx.resumeDirectory = undefined;
  }
  return requestedDirectory;
}

/**
 * Seed the footer bar for the freshly opened session. The provider count
 * reads the runtime, which is only live after the deferred plugins attach;
 * seed it here rather than during first paint. The footer snapshots the
 * session (model/thinking/routed model) at creation time, so refresh it on
 * every (re)connect — otherwise a newly selected model never reaches the
 * footer bar. The footer is cosmetic; never block the session on it.
 */
function refreshFooterForSession(ctx: UIContext, runtime: Runtime): void {
  try {
    ctx.footerDataProvider.setAvailableProviderCount(runtime.authProviders().length);
    ctx.footerDataProvider.setCwd(ctx.options.cwd);
    const footer = ctx.ensureFooter();
    footer.setSession(ctx.footerSession());
    footer.invalidate();
  } catch {
    // The footer is cosmetic; never block the session on it.
  }
}

/** Wire the opened session into the orchestrator state and the transcript. */
async function applyConnectedSession(
  ctx: UIContext,
  runtime: Runtime,
  id: string,
  nextRoute: Route,
  state: {
    sessionId?: string;
    notifyModel: boolean;
    keepTranscript: boolean;
    requestedDirectory: string | undefined;
  },
): Promise<void> {
  ctx.commands = commandMenu(await runtime.commands());
  ctx.options.cwd = await runtime.cd();
  ctx.setAutocomplete();
  ctx.continuationId = id;
  ctx.pendingFiles = [];
  ctx.toolLog.entries.clear();
  ctx.clearQueue();
  if (!state.keepTranscript) ctx.transcript.clear();
  if (state.sessionId) await replayHistory(ctx, runtime, id);
  else {
    ctx.footerDataProvider.setTodos([]);
    ctx.footerDataProvider.setSubagents([]);
  }
  ctx.route = nextRoute;
  if (state.notifyModel) ctx.add('Model', `${nextRoute.provider} / ${nextRoute.model}`);
  ctx.stats = undefined;
  await ctx.refreshStats();
  ctx.resume = undefined;
  if (state.sessionId) ctx.add('Resumed', id);
  if (state.requestedDirectory !== undefined) ctx.add('Directory', state.requestedDirectory);
  void ctx.probeCredentialSource(nextRoute.provider);
}

/** The one-line failure the transcript shows, with the actionable next step. */
function connectionErrorMessage(error: unknown, nextRoute: Route): string {
  const detail = error instanceof Error ? error.message : String(error);
  const hint = isAuthFailure(error)
    ? `Run /login ${nextRoute.provider}, then resend.`
    : 'Run /model to choose another model.';
  return `${detail}\n${hint}`;
}

/**
 * Hold the startup connection for a retry, auto-cleared after 5 minutes so a
 * failed boot cannot leave an orphaned pending connection behind.
 */
function deferStartupRetry(ctx: UIContext, nextRoute: Route, sessionId: string | undefined): void {
  ctx.pendingStartupConnection = { route: nextRoute, sessionId };
  setTimeout(
    () => {
      if (ctx.pendingStartupConnection?.route === nextRoute)
        ctx.pendingStartupConnection = undefined;
    },
    5 * 60 * 1000,
  );
}

/**
 * Surface a failed open: close the runtime, then either defer (startup auth)
 * or report the error with its next step.
 */
async function reportConnectionFailure(
  ctx: UIContext,
  runtime: Runtime,
  nextRoute: Route,
  error: unknown,
  sessionId: string | undefined,
  startup: boolean,
): Promise<void> {
  ctx.decision?.(null);
  try {
    await runtime.close();
  } catch (closeError) {
    ctx.add(
      'Error',
      `Failed to close runtime: ${closeError instanceof Error ? closeError.message : String(closeError)}`,
    );
  }
  if (startup && isAuthFailure(error)) deferStartupRetry(ctx, nextRoute, sessionId);
  else if (!ctx.closing) ctx.add('Error', connectionErrorMessage(error, nextRoute));
}

/**
 * Release one unit of the submit gate and repaint unless the app is closing.
 * Shared by both connection paths so the gate cannot leak asymmetrically.
 */
function releaseGate(ctx: UIContext): void {
  ctx.busyDepth = Math.max(0, ctx.busyDepth - 1);
  if (!ctx.closing) ctx.update();
}

/**
 * Open (or resume) a session on `nextRoute`.
 *
 * A pending `!cmd` output belongs to the session that produced it, so opening
 * a different session clears it rather than prepending it to the first prompt
 * of the new one. Failures during startup with an auth cause defer the retry
 * through `pendingStartupConnection`.
 */
export async function connect(
  ctx: UIContext,
  nextRoute: Route,
  connection: ConnectOptions = {},
): Promise<void> {
  const { runtime } = ctx;
  const {
    sessionId,
    notifyModel = false,
    startup = false,
    directory,
    keepTranscript = false,
  } = connection;
  ctx.pendingStartupConnection = undefined;
  ctx.bashContext = '';
  ctx.busyDepth += 1;
  ctx.update();
  try {
    const id = await runtime.open(nextRoute, {
      ...ctx.callbacks,
      resume: sessionId,
    });
    if (ctx.closing) return;
    const requestedDirectory = await applyResumeDirectory(ctx, runtime, sessionId, directory);
    await ctx.persistSelection();
    refreshFooterForSession(ctx, runtime);
    await applyConnectedSession(ctx, runtime, id, nextRoute, {
      sessionId,
      notifyModel,
      keepTranscript,
      requestedDirectory,
    });
  } catch (error) {
    await reportConnectionFailure(ctx, runtime, nextRoute, error, sessionId, startup);
  } finally {
    releaseGate(ctx);
  }
}

/**
 * Replay a resumed session's log into the transcript.
 *
 * Long histories are virtualized: rendering every row up front can freeze or
 * exhaust memory on huge sessions, so only a recent window is kept and a
 * marker names the omitted older rows.
 */
async function replayHistory(ctx: UIContext, runtime: Runtime, id: string): Promise<void> {
  let events: Awaited<ReturnType<Runtime['history']>> = [];
  try {
    events = await runtime.history();
  } catch (error) {
    ctx.add(
      'Error',
      `Could not read session history: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const rows = historyRows(events, id);
  const omitted = Math.max(0, rows.length - MAX_HISTORY_ROWS);
  if (omitted > 0) ctx.add('History', `${omitted} older rows omitted (history virtualized).`);
  for (const row of rows.slice(-MAX_HISTORY_ROWS)) {
    if (row instanceof ToolRow) ctx.transcript.addChild(row);
    else if (row.kind === 'metrics') ctx.transcript.addChild(new Text(dim(row.text), 2, 1));
    else if (row.kind === 'assistant') ctx.add('assistant', row.text, undefined, row.reasoning);
    else ctx.add(row.kind === 'user' ? 'You' : (row.label ?? 'dsh'), row.text);
  }
  ctx.scroll.scrollToEnd();
  // Seed the todo footer/panel from the replayed log: `todo/write` is
  // session-owned state whose latest write is the whole list, so the last
  // snapshot in history is the current list (same fold the live path uses).
  ctx.footerDataProvider.setTodos(latestTodos(events));
  // The subagent footer row is a live catalog walk, not folded history —
  // seed it from the walk itself. A missing `subagents` service leaves the
  // row empty; the footer is cosmetic and must never break replay.
  void refreshSubagents({
    runtime,
    provider: ctx.footerDataProvider,
    tui: ctx.tui,
  }).catch(() => {});
}

/** Open the new route on the live session and wire it through (light path). */
async function applySwitchedModel(
  ctx: UIContext,
  runtime: Runtime,
  nextRoute: Route,
  targetSession: string,
  notifyModel: boolean,
): Promise<void> {
  await runtime.open(nextRoute, { resume: targetSession });
  if (ctx.closing) return;
  await ctx.persistSelection();
  refreshFooterForSession(ctx, runtime);
  ctx.route = nextRoute;
  if (notifyModel) ctx.add('Model', `${nextRoute.provider} / ${nextRoute.model}`);
  ctx.stats = undefined;
  await ctx.refreshStats();
}

/** Run the light path under the submit gate: one unit, released exactly once. */
async function runLightSwitch(
  ctx: UIContext,
  runtime: Runtime,
  nextRoute: Route,
  targetSession: string,
  notifyModel: boolean,
): Promise<void> {
  ctx.busyDepth += 1;
  ctx.update();
  try {
    await applySwitchedModel(ctx, runtime, nextRoute, targetSession, notifyModel);
  } catch (error) {
    if (!ctx.closing) ctx.add('Error', error instanceof Error ? error.message : String(error));
  } finally {
    releaseGate(ctx);
  }
}

/**
 * Switch model/provider without rebuilding the transcript or dropping queued
 * prompts/attachments. Used by `/model` so a model change applies at the next
 * LLM step instead of wiping the live turn. Falls back to a full connect when
 * the session actually changes.
 */
export async function switchModel(
  ctx: UIContext,
  nextRoute: Route,
  connection: ConnectOptions = {},
): Promise<void> {
  const { runtime } = ctx;
  const { sessionId, notifyModel = false } = connection;
  const targetSession = sessionId ?? runtime.session?.id;
  // Only the light path is safe when a session already exists. Startup/no-session
  // switches keep the full connect flow (pending startup connection, history, …).
  if (targetSession === undefined || targetSession !== runtime.session?.id) {
    await connect(ctx, nextRoute, connection);
    return;
  }
  await runLightSwitch(ctx, runtime, nextRoute, targetSession, notifyModel);
}
