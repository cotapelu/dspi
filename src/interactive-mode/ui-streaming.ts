import { AssistantMessageComponent } from './components/assistant-message.ts';
import type { ToolRow } from './tools.ts';
import type { BashExecutionComponent } from './bash-execution.ts';
import type { UIContext } from './ui-types.ts';
import type { Runtime } from '../runtime/runtime.ts';
import { eventText } from '../runtime-events.ts';
import { parseTodoSnapshot } from './todo-hud.ts';
import { refreshSubagents } from './subagent-hud.ts';
import {
  answerNeedsNotice,
  isSlashCommand,
  readFirstReadable,
  shouldQueueDuringTurn,
} from './ui-helpers.ts';
import { join } from 'node:path';
import { logger, metrics } from '../utils/index.js';

/** Idle delay before `/gndsp` fires the next continuation prompt. */
export const GNDSP_DELAY_MS = 45_000;

/** Cancel a pending auto-continue (user typed, pressed Escape/Ctrl+C, or exited). */
export function clearGndspTimer(ctx: UIContext): void {
  if (ctx.gndspTimer !== undefined) {
    clearTimeout(ctx.gndspTimer);
    ctx.gndspTimer = undefined;
  }
}

/**
 * Arm the auto-continue timer after a completed turn. The timer submits the
 * GNDSP file exactly like `/goaldsp` does: the content is read when the timer
 * fires (not at arm time), so editing the file takes effect on the next round.
 */
function armGndsp(ctx: UIContext): void {
  clearGndspTimer(ctx);
  ctx.gndspTimer = setTimeout(() => fireGndsp(ctx), GNDSP_DELAY_MS);
}

function fireGndsp(ctx: UIContext): void {
  ctx.gndspTimer = undefined;
  if (ctx.closing || ctx.stopping || ctx.running) return;
  const content = readFirstReadable([
    join(ctx.options.cwd, 'GNDSP.md'),
    join(ctx.options.cwd, 'AUTO-CONTINUE.md'),
  ]);
  if (content === undefined) {
    ctx.add(
      'Goal',
      'Auto-continue is on but GNDSP.md (or AUTO-CONTINUE.md) is missing — skipping this round.'
    );
    return;
  }
  if (content.startsWith('/')) {
    ctx.add('Goal', 'GNDSP file must not start with "/" — it would run as a slash command.');
    return;
  }
  void handleSubmit(ctx, content);
}

/**
 * Toggle `/gndsp`. Returns the new state. Enabling while the agent is idle
 * arms the timer immediately (nothing else will re-arm it otherwise);
 * enabling mid-turn arms once that turn completes (see the executeTurn tail).
 */
export function toggleGndsp(ctx: UIContext): boolean {
  ctx.gndspOn = !ctx.gndspOn;
  if (!ctx.gndspOn) {
    clearGndspTimer(ctx);
    return false;
  }
  if (!ctx.running) armGndsp(ctx);
  return true;
}

const SESSION_EVENT_RENDER_INTERVAL_MS = 16;
let sessionEventLastRenderTime = 0;

/**
 * Module-level render throttler for session events (outside executeTurn).
 * Batches renders at ~60fps (16ms) to avoid excessive re-renders.
 */
function maybeRenderSessionEvent(ctx: UIContext): void {
  const now = Date.now();
  const timeSinceLastRender = now - sessionEventLastRenderTime;

  if (timeSinceLastRender >= SESSION_EVENT_RENDER_INTERVAL_MS) {
    sessionEventLastRenderTime = now;
    ctx.tui.requestRender();
  }
}

/**
 * Render one session-log event onto the timeline and status container.
 *
 * Extracted from the submit path so the streaming loop above stays readable;
 * status transitions stay guarded by `ctx.running`, so an event that arrives
 * outside a submit-driven turn never steals the indicator from an in-flight
 * one.
 */
/** The status row for a session event, when it has one. */
function showEventStatus(
  ctx: UIContext,
  eventType: string,
  data: Record<string, unknown> | undefined
): void {
  if (eventType === 'llm/retry') {
    ctx.statusContainer.show('retry', {
      retryCount: typeof data?.retry === 'number' ? data.retry : 1,
      ...(typeof data?.maxRetries === 'number' ? { maxAttempts: data.maxRetries } : {}),
      ...(typeof data?.delayMs === 'number' ? { delayMs: data.delayMs } : {}),
    });
  } else if (eventType === 'llm/retry-started' || eventType === 'step/start') {
    if (ctx.running) ctx.statusContainer.show('working', { message: 'Working' });
  } else if (eventType === 'compaction/start') {
    ctx.statusContainer.show('compaction', { reason: 'overflow' });
  } else if (eventType === 'compaction/end') {
    if (ctx.running) ctx.statusContainer.show('working', { message: 'Working' });
  }
}

/** The transcript row a session event produces, when it produces one. */
/** A plugin notice row, when the event is one (see MessageSource.form). */
function showPluginNotice(ctx: UIContext, event: TranscriptRowEvent): boolean {
  const source = (
    event as { data?: { source?: { kind?: string; form?: string; summary?: string } } }
  ).data?.source;
  if (
    source?.kind === undefined ||
    source.kind === 'user' ||
    source.form !== 'notice' ||
    typeof source.summary !== 'string' ||
    source.summary.trim() === ''
  )
    return false;
  ctx.add(source.kind, source.summary);
  return true;
}

/** The event types addEventTranscriptRow turns into rows. */
type TranscriptRowEvent = { type: string; data?: Record<string, unknown> };
type TranscriptNotification = { method?: string; params: Record<string, unknown> };

function addEventTranscriptRow(
  ctx: UIContext,
  event: TranscriptRowEvent,
  notification: TranscriptNotification
): boolean {
  const data = event.data;
  if (event.type === 'compaction/summary') {
    const summaryBlocks = (data?.summary as Array<{ type?: string; text?: string }>) ?? [];
    const summaryText = summaryBlocks
      .filter((b) => b?.type === 'text' && typeof b.text === 'string')
      .map((b) => b.text as string)
      .join('\n');
    const tokensBefore = typeof data?.shadowedTokenCount === 'number' ? data.shadowedTokenCount : 0;
    if (summaryText.trim()) {
      ctx.transcript.addChild(
        new ctx.CompactionSummaryMessageComponent({ summary: summaryText, tokensBefore })
      );
      return true;
    }
    return false;
  }
  if (event.type === 'user/message') {
    // Plugin notices on the timeline. Only form 'notice' — a one-off account
    // of something that just happened — is transcript material: the harness's
    // own instructions / catalog / snapshot forms are context payloads the
    // model reads (AGENTS.md, skill catalog, runtime state), not rows the
    // user asked to see.
    return showPluginNotice(ctx, event);
  }
  if (event.type === 'branch_summary') {
    ctx.transcript.addChild(
      new ctx.BranchSummaryMessageComponent({
        summary:
          typeof data?.summary === 'string' ? data.summary : JSON.stringify(data?.summary ?? ''),
      })
    );
    return true;
  }
  return recordToolEventRow(ctx, event, notification);
}

/** A tool event's row: the call creates the card, the result settles it. */
function recordToolEventRow(
  ctx: UIContext,
  event: { type: string },
  notification: { method?: string; params: Record<string, unknown> }
): boolean {
  if (event.type !== 'tool/call' && event.type !== 'tool/result') return false;
  const output = eventText(notification as never);
  const settled =
    event.type === 'tool/result' && (output?.kind === 'result' || output?.kind === 'error');
  if (!output || (output.kind !== 'tool' && !settled)) return false;
  const row = ctx.toolLog.record(output, ctx.tui);
  if (!row) return false;
  // A settled tool row replaces its pending card; a fresh call adds one.
  if (event.type === 'tool/call') ctx.transcript.addChild(row);
  else if (row instanceof ctx.ToolRow) ctx.transcript.addChild(row);
  return true;
}

/** The transient gates that can drop a submit before it starts. */
function submitGateBlocks(ctx: UIContext, text: string, fromQueue: boolean): boolean {
  if (
    ctx.startupFailed &&
    !/^\/(?:quit|model|login|logout|settings|status|session|bug)$/.test(text.trim())
  ) {
    // A failed boot keeps the editor live so the user can retry: the deferred
    // plugin activation is re-run and, once it succeeds, the prompt is sent.
    retryFailedBoot(ctx, text);
    return true;
  }
  // A transient operation holds the submit gate — a queued command is
  // applying, or the boot is still starting. The editor no longer locks
  // itself on this (that made Enter silently dead mid-stream), so report why
  // nothing was sent instead of dropping the submit without a trace.
  if (!fromQueue && (ctx.busyDepth > 0 || ctx.starting)) {
    ctx.add(
      'Busy',
      'Another operation is still applying — nothing was sent. Try again in a moment.'
    );
    return true;
  }
  // Mid-turn, the running turn owns the session, the agent, the route, the
  // working directory and the staged attachments. Everything submitted now —
  // plain prompt, bash mode, slash command, native dsh command — is deferred
  // to the queue so it lands on an idle agent at a clean turn boundary. Only
  // the read-only/overlay group of `shouldQueueDuringTurn`'s counterpart
  // (`canRunDuringTurn`) applies immediately.
  //
  // This replaces the old paths that let a plain prompt start a second,
  // event-stealing `runtime.run` and let mutating commands (`/cd`, `/file`,
  // `/model`, `/plan`, …) change the live agent underneath the stream.
  if (!fromQueue && ctx.running && shouldQueueDuringTurn(text)) {
    ctx.enqueue(text);
    if (isSlashCommand(text)) ctx.add('Queued', `${text.trim()} — will run after this response`);
    return true;
  }
  return false;
}

/** A failed boot: retry the deferred plugins, then resubmit or report. */
function retryFailedBoot(ctx: UIContext, text: string): void {
  // Retry the deferred plugin boot, then settle the prompt. The resubmit
  // used to run synchronously after `void runBusy(...)`: `busy` was already
  // true and `startupFailed` had not been re-evaluated yet, so the prompt
  // was dropped on EVERY failed boot — including the first retry. Wait for
  // the retry to settle instead: on success resubmit the draft, on a second
  // failure say so and leave the draft in the editor rather than eat it.
  void ctx
    .runBusy(async () => {
      await ctx.runAfterFirstPaint();
      if (!ctx.startupFailed && ctx.runtime.session === undefined) await ctx.openInitialSession();
    })
    .then(() => {
      if (ctx.closing) return;
      if (ctx.startupFailed) {
        ctx.add(
          'Error',
          'Startup is still failing — your prompt was not sent. Press Enter to retry, or /quit to exit.'
        );
        ctx.update();
        return;
      }
      ctx.editor.onSubmit?.(text);
    });
}

/** The credential gate for a plain prompt: false means the turn cannot start. */
async function credentialGate(
  ctx: UIContext,
  text: string,
  fromQueue: boolean,
  draft: string | undefined
): Promise<boolean> {
  if (ctx.checkingAuth) return false;
  const provider = ctx.runtime.selection()?.provider ?? ctx.route.provider;
  ctx.checkingAuth = true;
  let source: import('../runtime/contract.ts').CredentialSource = {
    kind: 'unknown',
    label: 'Provider-managed credentials',
  };
  try {
    source = await ctx.runtime.credentialSource(provider);
  } catch (error) {
    if (!ctx.closing) ctx.add('Error', error instanceof Error ? error.message : String(error));
  } finally {
    ctx.checkingAuth = false;
  }
  if (ctx.closing) return false;
  if (source.kind === 'none') {
    if (!fromQueue && ctx.editor.getText() === draft) {
      ctx.editor.addToHistory(text);
      ctx.editor.setText('');
      ctx.blockedPrompt = text;
    } else if (!fromQueue) ctx.blockedPrompt = undefined;
    ctx.add('Error', `Not logged in to ${provider}. Run /login ${provider}.`);
    ctx.update();
    return false;
  }
  ctx.announceCredentialSource(provider, source);
  ctx.blockedPrompt = undefined;
  return true;
}

/** Echo the prompt and consume the editor, unless the submit is silent. */
function recordSubmission(
  ctx: UIContext,
  text: string,
  options: { silent?: boolean },
  fromQueue: boolean,
  draft: string | undefined
): void {
  if (!fromQueue) {
    ctx.editor.addToHistory(text);
    if (ctx.editor.getText() === draft) ctx.editor.setText('');
  }
  if (!options.silent) ctx.add('You', text);
}

/**
 * The editor's submit handler: routes a prompt to bash mode, a slash command,
 * or a plain model turn.
 *
 * `silent` submits the text without echoing it as a `You` row. An
 * auto-continue hook uses it so the model receives its instruction while the
 * transcript only shows the hook's own notice — the user's rows stay theirs.
 */
export async function handleSubmit(
  ctx: UIContext,
  text: string,
  options: { silent?: boolean } = {}
): Promise<void> {
  const fromQueue = ctx.submittingQueued;
  if (ctx.closing) return;
  clearGndspTimer(ctx);
  if (ctx.decision) {
    ctx.decision(text);
    return;
  }
  if (!text.trim()) return;
  // The transient gates: a failed boot retries, a busy/queued turn defers, and
  // mid-turn submits queue. Each explains itself or defers; none drop silently.
  if (submitGateBlocks(ctx, text, fromQueue)) return;
  // Slash commands (and bash mode) are handled by the command module.
  const command = await ctx.handleSlashCommand(text);
  if (command.handled) return;
  // A plain prompt requires an active session.
  if (!ctx.runtime.session) {
    ctx.add('Error', 'No model selected. Run /model.');
    return;
  }
  // Check credentials, then stream the turn.
  const draft = fromQueue ? undefined : ctx.editor.getText();
  if (
    !/^\s*\//.test(text) &&
    ctx.runtime.session &&
    !(await credentialGate(ctx, text, fromQueue, draft))
  )
    return;
  recordSubmission(ctx, text, options, fromQueue, draft);
  await executeTurn(ctx, text, fromQueue, draft);
} /**
 * Run one submitted prompt: mark the turn busy, stream it through the live
 * handler, then settle. The turn body is `void`ed so a rejected submit (auth,
 * validation) never blocks the caller on the stream.
 */
/** The side effects that never touch the transcript: todos and subagents. */
function handleEventSideEffects(
  ctx: UIContext,
  eventType: string,
  data: Record<string, unknown> | undefined
): void {
  if (eventType === 'todo/write') {
    // Session-owned checklist state: fold the newest snapshot into the
    // footer data provider (last write wins, so an emptied list clears
    // the line) and repaint. todo/write is log-only state — it never
    // lands on the transcript.
    const todos = parseTodoSnapshot(data?.todos);
    if (todos !== undefined) ctx.footerDataProvider.setTodos(todos);
    return;
  }
  if (eventType === 'subagent/descriptor') {
    // A child session was established — the catalog walk changed, so the
    // footer row re-walks without waiting for the turn to end.
    void refreshSubagents({
      runtime: ctx.runtime,
      provider: ctx.footerDataProvider,
      tui: ctx.tui,
    }).catch(() => {});
  }
}

/**
 * Render one session-log event onto the timeline and status container.
 *
 * Extracted from the submit path so the streaming loop above stays readable;
 * status transitions stay guarded by ctx.running, so an event that arrives
 * outside a submit-driven turn never steals the indicator from an in-flight
 * one.
 */
function renderSessionEvent(
  ctx: UIContext,
  notification: { method?: string; params: Record<string, unknown> }
): void {
  if (
    !('sessionId' in notification.params) ||
    notification.params.sessionId !== ctx.runtime.session?.id ||
    notification.method !== 'session.event'
  )
    return;
  const event = notification.params.event as { type: string; data?: Record<string, unknown> };
  showEventStatus(ctx, event.type, event.data);
  handleEventSideEffects(ctx, event.type, event.data);
  if (addEventTranscriptRow(ctx, event, notification)) maybeRenderSessionEvent(ctx);
}

/** The live-stream state one turn's event handler and finalizer share. */
interface TurnStreamState {
  liveAssistant: AssistantMessageComponent | undefined;
  liveText: string;
  liveReasoning: string;
  thinkingOnly: boolean;
  streamedAnswer: boolean;
  currentAttemptId: string | undefined;
}

/** A render batched to ~60fps; a final (stop-reason) render is always immediate. */
function createRenderThrottle(
  ctx: UIContext
): (stopReason?: 'aborted' | 'length' | 'error') => void {
  const RENDER_INTERVAL_MS = 16; // ~60fps
  let renderScheduled = false;
  let lastRenderTime = 0;
  return (stopReason?: 'aborted' | 'length' | 'error') => {
    const now = Date.now();
    const timeSinceLastRender = now - lastRenderTime;
    const doRender = () => {
      lastRenderTime = Date.now();
      renderScheduled = false;
      ctx.tui.requestRender();
    };
    // Render immediately if enough time passed or it is the final render.
    if (timeSinceLastRender >= RENDER_INTERVAL_MS || stopReason !== undefined) doRender();
    else if (!renderScheduled) {
      renderScheduled = true;
      setTimeout(doRender, RENDER_INTERVAL_MS - timeSinceLastRender);
    }
  };
}

/** The assistant message the stream is building, reusing a detached one. */
function ensureLiveAssistant(ctx: UIContext, state: TurnStreamState): AssistantMessageComponent {
  if (state.liveAssistant === undefined || !ctx.transcript.children.includes(state.liveAssistant)) {
    state.liveAssistant = new ctx.AssistantMessageComponent(
      undefined,
      ctx.hideThinkingBlock,
      ctx.markdownTheme,
      '✻ Thought',
      1,
      [ctx.mermaidTransformer]
    );
    ctx.transcript.addChild(state.liveAssistant);
  }
  return state.liveAssistant;
}

/** Paint the accumulated reasoning/answer into the live message. */
function renderLive(
  ctx: UIContext,
  state: TurnStreamState,
  streaming: boolean,
  stopReason?: 'aborted' | 'length' | 'error'
): void {
  ensureLiveAssistant(ctx, state).updateContent(
    {
      content: [
        ...(state.liveReasoning.trim()
          ? [{ type: 'thinking' as const, thinking: state.liveReasoning }]
          : []),
        ...(state.liveText.trim() ? [{ type: 'text' as const, text: state.liveText }] : []),
      ],
      ...(stopReason === undefined ? {} : { stopReason }),
    },
    streaming
  );
}

/** A new attempt starts a fresh live message: attempt changes reset the buffers. */
function resetForNewAttempt(state: TurnStreamState, attemptId: string | undefined): void {
  state.liveAssistant = undefined;
  state.liveText = '';
  state.liveReasoning = '';
  state.streamedAnswer = false;
  state.currentAttemptId = attemptId;
}

/** The model's own text, reasoning or answer, appended to the live message. */
function streamAssistantText(
  ctx: UIContext,
  state: TurnStreamState,
  notification: { params: { attemptId: string; text: string } },
  reasoning: boolean,
  scheduleRender: (stopReason?: 'aborted' | 'length' | 'error') => void
): void {
  if (notification.params.attemptId !== state.currentAttemptId)
    resetForNewAttempt(state, notification.params.attemptId);
  if (reasoning) {
    state.liveReasoning += notification.params.text;
    if (state.thinkingOnly) ctx.statusContainer.show('working', { message: 'Reasoning' });
  } else {
    state.liveText += notification.params.text;
    if (state.thinkingOnly) ctx.statusContainer.show('working', { message: 'Working' });
    state.thinkingOnly = false;
    state.streamedAnswer = true;
  }
  renderLive(ctx, state, true);
  scheduleRender();
}

/** One tool row updated in place (args or partial content). */
function updateToolRow(
  ctx: UIContext,
  row: ToolRow | BashExecutionComponent,
  partialResult: { args?: Record<string, unknown>; content?: unknown }
): void {
  if (partialResult.args) row.updateArgs(partialResult.args);
  else if (partialResult.content) {
    const text =
      typeof partialResult.content === 'string'
        ? partialResult.content
        : JSON.stringify(partialResult.content);
    if (row instanceof ctx.ToolRow) row.updateResult(text);
    else row.appendOutput(text);
  }
}

/** The tool progress notifications: streaming args, running, and settled. */
function handleToolNotification(
  ctx: UIContext,
  state: TurnStreamState,
  method: string,
  params: Record<string, unknown>,
  scheduleRender: (stopReason?: 'aborted' | 'length' | 'error') => void
): void {
  if (method === 'tool_execution_update') {
    const { toolCallId, partialResult } = params as {
      toolCallId: string;
      partialResult?: { args?: Record<string, unknown>; content?: unknown };
    };
    const row = ctx.toolLog.findAny(toolCallId);
    if (!row) {
      scheduleRender();
      return;
    }
    if (partialResult) updateToolRow(ctx, row, partialResult);
    if (state.liveAssistant !== undefined) renderLive(ctx, state, true);
    scheduleRender();
    return;
  }
  if (method === 'tool_execution_start') {
    state.liveText = '';
    state.liveReasoning = '';
    state.streamedAnswer = false;
    const row = ctx.toolLog.findAny((params as { toolCallId: string }).toolCallId);
    if (row instanceof ctx.ToolRow) row.setRunning();
    if (state.liveAssistant !== undefined) renderLive(ctx, state, true);
    scheduleRender();
    return;
  }
  // tool_execution_end
  if (state.liveAssistant !== undefined) renderLive(ctx, state, true);
  scheduleRender();
}

/** The streaming notification handler: reasoning, answer, tool progress, session events. */
function createTurnEventHandler(
  ctx: UIContext,
  state: TurnStreamState,
  scheduleRender: (stopReason?: 'aborted' | 'length' | 'error') => void
): (notification: import('../runtime-events.ts').RuntimeEvent) => void {
  return (notification) => {
    // The model's own text, reasoning or answer, only for the live session.
    if (
      (notification.method === 'assistant.reasoning' ||
        notification.method === 'assistant.delta') &&
      notification.params.sessionId === ctx.runtime.session?.id
    ) {
      streamAssistantText(
        ctx,
        state,
        notification,
        notification.method === 'assistant.reasoning',
        scheduleRender
      );
      return;
    }
    if (notification.method.startsWith('tool_execution')) {
      handleToolNotification(
        ctx,
        state,
        notification.method,
        notification.params as Record<string, unknown>,
        scheduleRender
      );
      return;
    }
    if (notification.method === 'session.event') {
      if (
        (notification.params.event as { type?: string }).type === 'assistant/attempt' &&
        state.liveAssistant
      ) {
        ctx.transcript.removeChild(state.liveAssistant);
        state.liveAssistant = undefined;
        state.liveText = '';
        state.liveReasoning = '';
        state.streamedAnswer = false;
        state.currentAttemptId = undefined;
      }
      renderSessionEvent(ctx, notification);
    }
  };
}

/** The turn's closed state: notice the answer when needed, settle the live message. */
async function finalizeTurnStream(
  ctx: UIContext,
  state: TurnStreamState,
  result: { finishReason: string; finalResponse: string },
  lastAssistant: string | undefined
): Promise<void> {
  if (
    answerNeedsNotice({
      streamed: state.streamedAnswer,
      finalResponse: result.finalResponse,
      lastAssistant,
    })
  )
    ctx.add(result.finishReason === 'error' ? 'Error' : 'dsh', result.finalResponse);
  else if (result.finishReason === 'error') ctx.add('Error', 'dsh reported an error.');

  if (state.liveAssistant === undefined) return;
  let events: Awaited<ReturnType<Runtime['history']>> = [];
  try {
    events = await ctx.runtime.history();
  } catch (error) {
    ctx.add(
      'Error',
      `Could not read session history: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  const final = events.findLast((item) => item.type === 'assistant/message');
  const stop =
    final?.type === 'assistant/message' && final.data.interrupted === true
      ? 'aborted'
      : result.finishReason === 'error'
        ? 'error'
        : undefined;
  renderLive(ctx, state, false, stop);
  ctx.lastAssistant = state.liveText;
  state.liveAssistant = undefined;
}

/** The turn's tail: idle the UI, then the queue, stats, and subagent refresh. */
function finishTurn(
  ctx: UIContext,
  turnId: string,
  turnStart: number,
  turnReason: string | undefined
): void {
  const turnDuration = Date.now() - turnStart;
  ctx.running = false;
  ctx.statusContainer.show('idle', { message: 'Ready' });
  ctx.programStatus.done();
  ctx.tui.requestRender();
  // Re-arm auto-continue after any turn that ends on its own — completion,
  // transient errors (e.g. 429 rate limit after internal retries exhausted),
  // or an unexpected exception — so overnight runs keep going. Only a user
  // abort ('aborted') leaves it off.
  if (ctx.gndspOn && !ctx.closing && turnReason !== 'aborted') armGndsp(ctx);
  if (!ctx.closing) ctx.drainQueue();
  if (!ctx.closing) void ctx.refreshStats();
  // Delegated work changes the subagent catalog, so re-walk at the turn
  // boundary: the footer row and the next `/agents` open see the truth.
  if (!ctx.closing) {
    void refreshSubagents({
      runtime: ctx.runtime,
      provider: ctx.footerDataProvider,
      tui: ctx.tui,
    }).catch(() => {});
  }
  logger.info('Turn completed', {
    turnId,
    durationMs: turnDuration,
    turnReason: turnReason ?? 'unknown',
    hasError: turnReason === 'error' || turnReason === 'aborted',
  });
  metrics.increment('turns_completed_total', { reason: turnReason ?? 'unknown' });
  metrics.histogram('turn_duration_ms', turnDuration);
}

/** The whole streaming turn: run the prompt through the live event handler. */
/** The prompt as the run receives it: bash context prepended, attachments staged. */
function prepareTurnInput(
  ctx: UIContext,
  text: string
): { prompt: string; attachments: import('../runtime/contract.ts').AdmittedPromptContentPart[] } {
  const prompt = ctx.bashContext === '' ? text : `${ctx.bashContext}\n\n${text}`;
  ctx.bashContext = '';
  // Attachments are consumed by the run that receives them, so hand the
  // staged list over once and clear it up front. The old code cleared
  // `ctx.pendingFiles` only after a *completed* run — a concurrent native
  // command (which returns before its work is awaited) cleared the list the
  // next turn was about to send, and file attachments made it throw
  // "Attachments can only be sent with a message".
  const attachments = ctx.pendingFiles;
  ctx.pendingFiles = [];
  return { prompt, attachments };
}
async function streamTurn(
  ctx: UIContext,
  text: string,
  turnId: string,
  turnStart: number
): Promise<void> {
  const state: TurnStreamState = {
    liveAssistant: undefined,
    liveText: '',
    liveReasoning: '',
    thinkingOnly: true,
    streamedAnswer: false,
    currentAttemptId: undefined,
  };
  const scheduleRender = createRenderThrottle(ctx);
  const lastAssistant = ctx.lastAssistant;
  let turnReason: string | undefined;
  try {
    const { prompt, attachments } = prepareTurnInput(ctx, text);
    const result = await ctx.runtime.run(
      prompt,
      createTurnEventHandler(ctx, state, scheduleRender),
      attachments
    );

    turnReason = result.finishReason;
    if (result.finishReason === 'completed') {
      if (/^\/effort\s+\S/.test(text.trim())) await ctx.persistSelection();
    } else if (attachments.length > 0) {
      // The run never consumed them (rejected before admission, aborted):
      // restore ahead of anything staged in the meantime so a retry keeps them.
      ctx.pendingFiles = [...attachments, ...ctx.pendingFiles];
    }
    await finalizeTurnStream(ctx, state, result, lastAssistant);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    if (!ctx.closing) ctx.add('Error', errorMessage);
    logger.error('Turn error', { turnId, error: errorMessage });
    metrics.increment('turns_error_total', {
      errorType: error instanceof Error ? error.name : 'unknown',
    });
  } finally {
    state.liveAssistant = undefined;
    finishTurn(ctx, turnId, turnStart, turnReason);
  }
}
export async function executeTurn(
  ctx: UIContext,
  text: string,
  _fromQueue: boolean,
  _draft: string | undefined
): Promise<void> {
  const turnId = `turn-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const turnStart = Date.now();

  logger.info('Turn started', { turnId, textLength: text.length, fromQueue: _fromQueue });
  metrics.increment('turns_started_total');

  ctx.running = true;
  ctx.statusContainer.show('working', { message: 'Working' });
  ctx.programStatus.working();
  ctx.update();

  void streamTurn(ctx, text, turnId, turnStart);
}
