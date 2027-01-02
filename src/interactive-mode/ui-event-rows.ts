/**
 * Session-event rendering — status rows, plugin notices, transcript rows,
 * and the render throttler — split out of ./ui-streaming.ts.
 */

import type { UIContext } from './ui-types.ts';
import { eventText } from '../runtime-events.ts';
import { parseTodoSnapshot } from './todo-hud.ts';
import { refreshSubagents } from './subagent-hud.ts';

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
      retryCount: typeof data?.['retry'] === 'number' ? data['retry'] : 1,
      ...(typeof data?.['maxRetries'] === 'number' ? { maxAttempts: data['maxRetries'] } : {}),
      ...(typeof data?.['delayMs'] === 'number' ? { delayMs: data['delayMs'] } : {}),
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
    const summaryBlocks = (data?.['summary'] as Array<{ type?: string; text?: string }>) ?? [];
    const summaryText = summaryBlocks
      .filter((b) => b?.type === 'text' && typeof b.text === 'string')
      .map((b) => b.text as string)
      .join('\n');
    const tokensBefore =
      typeof data?.['shadowedTokenCount'] === 'number' ? data['shadowedTokenCount'] : 0;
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
          typeof data?.['summary'] === 'string'
            ? data['summary']
            : JSON.stringify(data?.['summary'] ?? ''),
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
    const todos = parseTodoSnapshot(data?.['todos']);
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
export function renderSessionEvent(
  ctx: UIContext,
  notification: { method?: string; params: Record<string, unknown> }
): void {
  if (
    !('sessionId' in notification.params) ||
    notification.params['sessionId'] !== ctx.runtime.session?.id ||
    notification.method !== 'session.event'
  )
    return;
  const event = notification.params['event'] as { type: string; data?: Record<string, unknown> };
  showEventStatus(ctx, event.type, event.data);
  handleEventSideEffects(ctx, event.type, event.data);
  if (addEventTranscriptRow(ctx, event, notification)) maybeRenderSessionEvent(ctx);
}
