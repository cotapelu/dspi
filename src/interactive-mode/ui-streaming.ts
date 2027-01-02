import { AssistantMessageComponent } from './components/assistant-message.ts';
import type { ToolRow } from './tools.ts';
import type { BashExecutionComponent } from './bash-execution.ts';
import type { UIContext } from './ui-types.ts';
import type { Runtime } from '../runtime/runtime.ts';
import { refreshSubagents } from './subagent-hud.ts';
import { answerNeedsNotice } from './ui-helpers.ts';
import { logger, metrics } from '../utils/index.js';
import { withTimeout } from '../utils/resilience.js';
import { armGndsp, clearGndspTimer, GNDSP_DELAY_MS, toggleGndsp } from './ui-gndsp.ts';
import { renderSessionEvent } from './ui-event-rows.ts';
import { submitGateBlocks, credentialGate, recordSubmission } from './ui-submission.ts';

export { GNDSP_DELAY_MS, clearGndspTimer, toggleGndsp };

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

/** Ceiling for the session-history read at the turn tail; a hung read must not hang the turn. */
const TURN_HISTORY_TIMEOUT_MS = 10_000;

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
    events = await withTimeout(ctx.runtime.history(), {
      timeoutMs: TURN_HISTORY_TIMEOUT_MS,
    });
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
