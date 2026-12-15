import { AssistantMessageComponent } from './components/assistant-message.ts';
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
      'Auto-continue is on but GNDSP.md (or AUTO-CONTINUE.md) is missing — skipping this round.',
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
function renderSessionEvent(
  ctx: UIContext,
  notification: { method?: string; params: Record<string, unknown> },
): void {
  if (
    'sessionId' in notification.params &&
    notification.params.sessionId === ctx.runtime.session?.id &&
    notification.method === 'session.event'
  ) {
    const event = notification.params.event as {
      type: string;
      data?: Record<string, unknown>;
    };
    const eventType: string = event.type;
    const data = event.data;
    if (eventType === 'llm/retry') {
      ctx.statusContainer.show('retry', {
        retryCount: typeof data?.retry === 'number' ? data.retry : 1,
        ...(typeof data?.maxRetries === 'number' ? { maxAttempts: data.maxRetries } : {}),
        ...(typeof data?.delayMs === 'number' ? { delayMs: data.delayMs } : {}),
      });
    } else if (eventType === 'llm/retry-started' || eventType === 'step/start') {
      if (ctx.running) ctx.statusContainer.show('working', { message: 'Working' });
    } else if (eventType === 'todo/write') {
      // Session-owned checklist state: fold the newest snapshot into the
      // footer data provider (last write wins, so an emptied list clears
      // the line) and repaint. `todo/write` is log-only state — it never
      // lands on the transcript.
      const todos = parseTodoSnapshot(data?.todos);
      if (todos !== undefined) {
        ctx.footerDataProvider.setTodos(todos);
        maybeRenderSessionEvent(ctx);
      }
    } else if (eventType === 'subagent/descriptor') {
      // A child session was established — the catalog walk changed, so the
      // footer row re-walks without waiting for the turn to end.
      void refreshSubagents({
        runtime: ctx.runtime,
        provider: ctx.footerDataProvider,
        tui: ctx.tui,
      }).catch(() => {});
    } else if (eventType === 'compaction/start') {
      ctx.statusContainer.show('compaction', { reason: 'overflow' });
    } else if (eventType === 'compaction/end') {
      if (ctx.running) ctx.statusContainer.show('working', { message: 'Working' });
    } else if (eventType === 'compaction/summary') {
      const summaryBlocks = (data?.summary as Array<{ type?: string; text?: string }>) ?? [];
      const summaryText = summaryBlocks
        .filter((b) => b?.type === 'text' && typeof b.text === 'string')
        .map((b) => b.text as string)
        .join('\n');
      const tokensBefore =
        typeof data?.shadowedTokenCount === 'number' ? data.shadowedTokenCount : 0;
      if (summaryText.trim()) {
        ctx.transcript.addChild(
          new ctx.CompactionSummaryMessageComponent({
            summary: summaryText,
            tokensBefore,
          }),
        );
        maybeRenderSessionEvent(ctx);
      }
    } else if (eventType === 'user/message') {
      // Plugin notices on the timeline. `MessageSource.kind` answers
      // *who produced this*; `form` answers *what kind of thing it is*.
      // Only `form: 'notice'` — "a one-off account of something that
      // just happened" — is transcript material: the harness's own
      // `instructions` / `catalog` / `snapshot` forms are context
      // payloads the model reads (AGENTS.md, skill catalog, runtime
      // state), not rows the user asked to see. A notice carries a
      // one-line `summary` that renders without expanding the row.
      const source = (
        event as { data?: { source?: { kind?: string; form?: string; summary?: string } } }
      ).data?.source;
      if (
        source?.kind !== undefined &&
        source.kind !== 'user' &&
        source.form === 'notice' &&
        typeof source.summary === 'string' &&
        source.summary.trim() !== ''
      ) {
        ctx.add(source.kind, source.summary);
        maybeRenderSessionEvent(ctx);
      }
    } else if (eventType === 'branch_summary') {
      ctx.transcript.addChild(
        new ctx.BranchSummaryMessageComponent({
          summary:
            typeof data?.summary === 'string' ? data.summary : JSON.stringify(data?.summary ?? ''),
        }),
      );
      maybeRenderSessionEvent(ctx);
    } else if (eventType === 'tool/call') {
      const output = eventText(notification as never);
      if (output && output.kind === 'tool') {
        const row = ctx.toolLog.record(output, ctx.tui);
        if (row) ctx.transcript.addChild(row);
      }
    } else if (eventType === 'tool/result') {
      const output = eventText(notification as never);
      if (output && (output.kind === 'result' || output.kind === 'error')) {
        const row = ctx.toolLog.record(output, ctx.tui);
        if (row) {
          if (row instanceof ctx.ToolRow) {
            ctx.transcript.addChild(row);
          }
        }
      }
    }
  }
}

/**
 * The editor's submit handler: routes a prompt to bash mode, a slash command,
 * or a plain model turn.
 *
 * A failed boot keeps the editor live so the user can retry, a plain prompt
 * checks credentials before streaming, and everything else is delegated to
 * the command and turn modules.
 *
 * `silent` submits the text without echoing it as a `You` row. An
 * auto-continue hook uses it so the model receives its instruction while the
 * transcript only shows the hook's own notice — the user's rows stay theirs.
 */
export async function handleSubmit(
  ctx: UIContext,
  text: string,
  options: { silent?: boolean } = {},
): Promise<void> {
  const fromQueue = ctx.submittingQueued;
  if (ctx.closing) return;
  clearGndspTimer(ctx);
  if (ctx.decision) {
    ctx.decision(text);
    return;
  }
  if (!text.trim()) return;
  // A failed boot keeps the editor live so the user can retry: the deferred
  // plugin activation is re-run and, once it succeeds, the prompt is sent.
  if (
    ctx.startupFailed &&
    !/^\/(?:quit|model|login|logout|settings|status|session|bug)$/.test(text.trim())
  ) {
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
            'Startup is still failing — your prompt was not sent. Press Enter to retry, or /quit to exit.',
          );
          ctx.update();
          return;
        }
        ctx.editor.onSubmit?.(text);
      });
    return;
  }
  // A transient operation holds the submit gate — a queued command is
  // applying, or the boot is still starting. The editor no longer locks
  // itself on this (that made Enter silently dead mid-stream), so report why
  // nothing was sent instead of dropping the submit without a trace.
  if (!fromQueue && (ctx.busyDepth > 0 || ctx.starting)) {
    ctx.add(
      'Busy',
      'Another operation is still applying — nothing was sent. Try again in a moment.',
    );
    return;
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
    return;
  }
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
  if (!/^\s*\//.test(text) && ctx.runtime.session) {
    if (ctx.checkingAuth) return;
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
    if (ctx.closing) return;
    if (source.kind === 'none') {
      if (!fromQueue && ctx.editor.getText() === draft) {
        ctx.editor.addToHistory(text);
        ctx.editor.setText('');
        ctx.blockedPrompt = text;
      } else if (!fromQueue) ctx.blockedPrompt = undefined;
      ctx.add('Error', `Not logged in to ${provider}. Run /login ${provider}.`);
      ctx.update();
      return;
    }
    ctx.announceCredentialSource(provider, source);
    ctx.blockedPrompt = undefined;
  }
  if (!fromQueue) {
    ctx.editor.addToHistory(text);
    if (ctx.editor.getText() === draft) ctx.editor.setText('');
  }
  if (!options.silent) ctx.add('You', text);
  await executeTurn(ctx, text, fromQueue, draft);
}

/**
 * Turn execution & streaming loop - extracted from editor.onSubmit in ui.ts.
 * This is the core streaming logic that handles:
 * - assistant reasoning deltas
 * - assistant text deltas
 * - tool execution updates (streaming args/results)
 * - session events (retry, compaction, branch summary, tool calls/results)
 *
 * Every turn is the owner. `handleSubmit` defers anything submitted while a
 * turn runs to the queue, so `ctx.running` is false on entry — the old
 * non-owner branch (a second `runtime.run` started mid-stream) rendered the
 * owner's deltas into a second assistant bubble and replaced the running
 * request's abort controller.
 */
export async function executeTurn(
  ctx: UIContext,
  text: string,
  _fromQueue: boolean,
  _draft: string | undefined,
): Promise<void> {
  const turnId = `turn-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const turnStart = Date.now();

  logger.info('Turn started', { turnId, textLength: text.length, fromQueue: _fromQueue });
  metrics.increment('turns_started_total');

  ctx.running = true;
  ctx.statusContainer.show('working', { message: 'Working' });
  ctx.programStatus.working();
  ctx.update();

  void (async () => {
    let turnReason: string | undefined;
    let lastAssistant: string | undefined = ctx.lastAssistant;
    let liveAssistant: AssistantMessageComponent | undefined = undefined;
    let liveText = '';
    let liveReasoning = '';
    let thinkingOnly = true;
    let streamedAnswer = false;
    let currentAttemptId: string | undefined;

    // Throttled render: batch renders at ~60fps (16ms) to avoid excessive re-renders
    let renderScheduled = false;
    let lastRenderTime = 0;
    const RENDER_INTERVAL_MS = 16; // ~60fps

    const scheduleRender = (streaming: boolean, stopReason?: 'aborted' | 'length' | 'error') => {
      const now = Date.now();
      const timeSinceLastRender = now - lastRenderTime;

      const doRender = () => {
        lastRenderTime = Date.now();
        renderScheduled = false;
        ctx.tui.requestRender();
      };

      if (timeSinceLastRender >= RENDER_INTERVAL_MS || stopReason !== undefined) {
        // Render immediately if enough time passed or final render
        doRender();
      } else if (!renderScheduled) {
        // Schedule render for next frame
        renderScheduled = true;
        setTimeout(doRender, RENDER_INTERVAL_MS - timeSinceLastRender);
      }
    };

    const ensureLiveAssistant = () => {
      if (liveAssistant === undefined || !ctx.transcript.children.includes(liveAssistant)) {
        liveAssistant = new ctx.AssistantMessageComponent(
          undefined,
          ctx.hideThinkingBlock,
          ctx.markdownTheme,
          '✻ Thought',
          1,
          [ctx.mermaidTransformer],
        );
        ctx.transcript.addChild(liveAssistant);
      }
      return liveAssistant;
    };

    // Legacy renderLive kept for final render compatibility
    const renderLive = (streaming: boolean, stopReason?: 'aborted' | 'length' | 'error') =>
      ensureLiveAssistant().updateContent(
        {
          content: [
            ...(liveReasoning.trim()
              ? [{ type: 'thinking' as const, thinking: liveReasoning }]
              : []),
            ...(liveText.trim() ? [{ type: 'text' as const, text: liveText }] : []),
          ],
          ...(stopReason === undefined ? {} : { stopReason }),
        },
        streaming,
      );

    try {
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
      const result = await ctx.runtime.run(
        prompt,
        (notification: import('../runtime-events.ts').RuntimeEvent) => {
          if (
            notification.method === 'assistant.reasoning' &&
            notification.params.sessionId === ctx.runtime.session?.id
          ) {
            if (notification.params.attemptId !== currentAttemptId) {
              liveAssistant = undefined;
              liveText = '';
              liveReasoning = '';
              streamedAnswer = false;
              currentAttemptId = notification.params.attemptId;
            }
            liveReasoning += notification.params.text;
            if (thinkingOnly) ctx.statusContainer.show('working', { message: 'Thinking' });
            renderLive(true);
            scheduleRender(true);
            return;
          }
          if (
            notification.method === 'assistant.delta' &&
            notification.params.sessionId === ctx.runtime.session?.id
          ) {
            if (notification.params.attemptId !== currentAttemptId) {
              liveAssistant = undefined;
              liveText = '';
              liveReasoning = '';
              streamedAnswer = false;
              currentAttemptId = notification.params.attemptId;
            }
            liveText += notification.params.text;
            if (thinkingOnly) ctx.statusContainer.show('working', { message: 'Working' });
            thinkingOnly = false;
            streamedAnswer = true;
            renderLive(true);
            scheduleRender(true);
            return;
          }
          if (notification.method === 'tool_execution_update') {
            const { toolCallId, partialResult } = notification.params;
            const row = ctx.toolLog.findAny(toolCallId);
            if (!row) {
              scheduleRender(true);
              return;
            }
            if (partialResult?.args) {
              if (row instanceof ctx.ToolRow) {
                row.updateArgs(partialResult.args);
              } else if (row instanceof ctx.BashExecutionComponent) {
                row.updateArgs(partialResult.args);
              }
            } else if (partialResult?.content) {
              if (row instanceof ctx.ToolRow) {
                row.updateResult(
                  typeof partialResult.content === 'string'
                    ? partialResult.content
                    : JSON.stringify(partialResult.content),
                );
              } else if (row instanceof ctx.BashExecutionComponent) {
                row.appendOutput(
                  typeof partialResult.content === 'string'
                    ? partialResult.content
                    : JSON.stringify(partialResult.content),
                );
              }
            }
            if (liveAssistant !== undefined) renderLive(true);
            scheduleRender(true);
            return;
          }
          if (notification.method === 'tool_execution_start') {
            liveText = '';
            liveReasoning = '';
            streamedAnswer = false;
            const row = ctx.toolLog.findAny(notification.params.toolCallId);
            if (row instanceof ctx.ToolRow) {
              row.setRunning();
            }
            if (liveAssistant !== undefined) renderLive(true);
            scheduleRender(true);
            return;
          }
          if (notification.method === 'tool_execution_end') {
            if (liveAssistant !== undefined) renderLive(true);
            scheduleRender(false);
            return;
          }
          if (notification.method === 'session.event') {
            if (
              (notification.params.event as { type?: string }).type === 'assistant/attempt' &&
              liveAssistant
            ) {
              ctx.transcript.removeChild(liveAssistant);
              liveAssistant = undefined;
              liveText = '';
              liveReasoning = '';
              streamedAnswer = false;
              currentAttemptId = undefined;
            }
            renderSessionEvent(ctx, notification);
          }
        },
        ctx.pendingFiles,
      );

      turnReason = result.finishReason;
      if (result.finishReason === 'completed') {
        if (/^\/effort\s+\S/.test(text.trim())) await ctx.persistSelection();
      } else if (attachments.length > 0) {
        // The run never consumed them (rejected before admission, aborted):
        // restore ahead of anything staged in the meantime so a retry keeps them.
        ctx.pendingFiles = [...attachments, ...ctx.pendingFiles];
      }
      if (
        answerNeedsNotice({
          streamed: streamedAnswer,
          finalResponse: result.finalResponse,
          lastAssistant,
        })
      )
        ctx.add(result.finishReason === 'error' ? 'Error' : 'dsh', result.finalResponse);
      else if (result.finishReason === 'error') ctx.add('Error', 'dsh reported an error.');

      if (liveAssistant !== undefined) {
        let events: Awaited<ReturnType<Runtime['history']>> = [];
        try {
          events = await ctx.runtime.history();
        } catch (error) {
          ctx.add(
            'Error',
            `Could not read session history: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
        const final = events.findLast((item) => item.type === 'assistant/message');
        const stop =
          final?.type === 'assistant/message' && final.data.interrupted === true
            ? 'aborted'
            : result.finishReason === 'error'
              ? 'error'
              : undefined;
        renderLive(false, stop);
        ctx.lastAssistant = liveText;
        liveAssistant = undefined;
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      if (!ctx.closing) ctx.add('Error', errorMessage);
      logger.error('Turn error', { turnId, error: errorMessage });
      metrics.increment('turns_error_total', {
        errorType: error instanceof Error ? error.name : 'unknown',
      });
    } finally {
      const turnDuration = Date.now() - turnStart;
      liveAssistant = undefined;
      ctx.running = false;
      ctx.statusContainer.show('idle', { message: 'Ready' });
      ctx.programStatus.done();
      ctx.tui.requestRender();
      if (ctx.gndspOn && !ctx.closing && turnReason === 'completed') armGndsp(ctx);
      if (!ctx.closing) ctx.drainQueue();
      if (!ctx.closing) await ctx.refreshStats();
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
  })();
}
