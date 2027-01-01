import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderSessionEvent } from '../src/interactive-mode/ui-event-rows.ts';
import type { UIContext } from '../src/interactive-mode/ui-types.ts';

function makeCtx(overrides: { running?: boolean; sessionId?: string } = {}) {
  class ToolRow {}
  class CompactionSummaryMessageComponent {
    params: unknown;
    constructor(params: unknown) {
      this.params = params;
    }
  }
  class BranchSummaryMessageComponent {
    params: unknown;
    constructor(params: unknown) {
      this.params = params;
    }
  }
  const raw = {
    running: overrides.running ?? false,
    statusContainer: { show: vi.fn() },
    transcript: { addChild: vi.fn() },
    add: vi.fn(),
    tui: { requestRender: vi.fn() },
    runtime: {
      session: { id: overrides.sessionId ?? 'sess-1' },
      subagents: vi.fn().mockResolvedValue([]),
    },
    footerDataProvider: { setTodos: vi.fn(), setSubagents: vi.fn() },
    toolLog: { record: vi.fn() },
    ToolRow,
    CompactionSummaryMessageComponent,
    BranchSummaryMessageComponent,
  };
  return { ctx: raw as unknown as UIContext, raw };
}

function notification(
  event: { type: string; data?: Record<string, unknown> },
  sessionId = 'sess-1'
) {
  return { method: 'session.event', params: { sessionId, event } };
}

function summaryEvent(text: string | null) {
  const blocks = text === null ? [{ type: 'image' }] : [{ type: 'text', text }];
  return {
    type: 'compaction/summary',
    data: { summary: blocks, shadowedTokenCount: 500 },
  };
}

describe('renderSessionEvent', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('ignores notifications for other sessions or other methods', () => {
    const { ctx, raw } = makeCtx();
    renderSessionEvent(ctx, notification({ type: 'llm/retry', data: { retry: 1 } }, 'other'));
    renderSessionEvent(ctx, {
      method: 'session/update',
      params: { sessionId: 'sess-1', event: { type: 'llm/retry', data: { retry: 1 } } },
    });
    expect(raw.statusContainer.show).not.toHaveBeenCalled();
    expect(raw.transcript.addChild).not.toHaveBeenCalled();
  });

  it('shows the retry status with every provided field', () => {
    const { ctx, raw } = makeCtx();
    renderSessionEvent(
      ctx,
      notification({ type: 'llm/retry', data: { retry: 3, maxRetries: 5, delayMs: 100 } })
    );
    expect(raw.statusContainer.show).toHaveBeenCalledWith('retry', {
      retryCount: 3,
      maxAttempts: 5,
      delayMs: 100,
    });
  });

  it('defaults the retry count to 1 when the event carries no data', () => {
    const { ctx, raw } = makeCtx();
    renderSessionEvent(ctx, notification({ type: 'llm/retry' }));
    expect(raw.statusContainer.show).toHaveBeenCalledWith('retry', { retryCount: 1 });
  });

  it('shows working for retry-started and step/start only while running', () => {
    const idle = makeCtx();
    renderSessionEvent(idle.ctx, notification({ type: 'llm/retry-started' }));
    renderSessionEvent(idle.ctx, notification({ type: 'step/start' }));
    expect(idle.raw.statusContainer.show).not.toHaveBeenCalled();

    const busy = makeCtx({ running: true });
    renderSessionEvent(busy.ctx, notification({ type: 'llm/retry-started' }));
    renderSessionEvent(busy.ctx, notification({ type: 'step/start' }));
    expect(busy.raw.statusContainer.show).toHaveBeenCalledTimes(2);
    expect(busy.raw.statusContainer.show).toHaveBeenCalledWith('working', { message: 'Working' });
  });

  it('shows compaction status transitions', () => {
    const { ctx, raw } = makeCtx({ running: true });
    renderSessionEvent(ctx, notification({ type: 'compaction/start' }));
    expect(raw.statusContainer.show).toHaveBeenCalledWith('compaction', { reason: 'overflow' });
    renderSessionEvent(ctx, notification({ type: 'compaction/end' }));
    expect(raw.statusContainer.show).toHaveBeenCalledWith('working', { message: 'Working' });
  });

  it('folds a todo/write snapshot into the footer provider', () => {
    const { ctx, raw } = makeCtx();
    renderSessionEvent(
      ctx,
      notification({
        type: 'todo/write',
        data: { todos: [{ content: 'task', status: 'in_progress' }] },
      })
    );
    expect(raw.footerDataProvider.setTodos).toHaveBeenCalledWith([
      { content: 'task', status: 'in_progress' },
    ]);
    expect(raw.transcript.addChild).not.toHaveBeenCalled();
  });

  it('leaves the footer untouched when todo/write is not a snapshot', () => {
    const { ctx, raw } = makeCtx();
    renderSessionEvent(ctx, notification({ type: 'todo/write', data: { todos: 'nope' } }));
    expect(raw.footerDataProvider.setTodos).not.toHaveBeenCalled();
  });

  it('re-walks the subagent catalog on a descriptor event', async () => {
    const { ctx, raw } = makeCtx();
    renderSessionEvent(ctx, notification({ type: 'subagent/descriptor' }));
    await vi.waitFor(() => {
      expect(raw.runtime.subagents).toHaveBeenCalled();
      expect(raw.footerDataProvider.setSubagents).toHaveBeenCalledWith([]);
    });
    expect(raw.tui.requestRender).toHaveBeenCalled();
  });

  it('joins text blocks of a compaction summary and records the shadowed tokens', () => {
    const { ctx, raw } = makeCtx();
    renderSessionEvent(
      ctx,
      notification({
        type: 'compaction/summary',
        data: {
          summary: [
            { type: 'text', text: 'first' },
            { type: 'image' },
            { type: 'text', text: 'second' },
          ],
          shadowedTokenCount: 500,
        },
      })
    );
    expect(raw.transcript.addChild).toHaveBeenCalledTimes(1);
    const child = (raw.transcript.addChild.mock.calls[0] as [{ params: unknown }])[0];
    expect(child.params).toEqual({ summary: 'first\nsecond', tokensBefore: 500 });
  });

  it('adds nothing for a compaction summary without text blocks', () => {
    const { ctx, raw } = makeCtx();
    renderSessionEvent(ctx, notification(summaryEvent(null)));
    expect(raw.transcript.addChild).not.toHaveBeenCalled();
  });

  it('defaults shadowedTokenCount to 0 when absent', () => {
    const { ctx, raw } = makeCtx();
    renderSessionEvent(
      ctx,
      notification({ type: 'compaction/summary', data: { summary: [{ type: 'text', text: 'x' }] } })
    );
    const child = (raw.transcript.addChild.mock.calls[0] as [{ params: unknown }])[0];
    expect(child.params).toEqual({ summary: 'x', tokensBefore: 0 });
  });

  it('adds plugin notice rows and ignores every other user/message source', () => {
    const { ctx, raw } = makeCtx();
    renderSessionEvent(
      ctx,
      notification({
        type: 'user/message',
        data: { source: { kind: 'plugin-x', form: 'notice', summary: 'did a thing' } },
      })
    );
    expect(raw.add).toHaveBeenCalledWith('plugin-x', 'did a thing');

    const ignored = makeCtx();
    for (const source of [
      { kind: 'user', form: 'notice', summary: 'mine' },
      { kind: 'plugin-x', form: 'instructions', summary: 'context payload' },
      { kind: 'plugin-x', form: 'notice', summary: '   ' },
      { kind: 'plugin-x', form: 'notice' },
    ]) {
      renderSessionEvent(ignored.ctx, notification({ type: 'user/message', data: { source } }));
    }
    expect(ignored.raw.add).not.toHaveBeenCalled();
  });

  it('stringifies non-string branch summaries and keeps strings as-is', () => {
    const { ctx, raw } = makeCtx();
    renderSessionEvent(ctx, notification({ type: 'branch_summary', data: { summary: 'plain' } }));
    let child = (raw.transcript.addChild.mock.calls[0] as [{ params: unknown }])[0];
    expect(child.params).toEqual({ summary: 'plain' });

    const objectCtx = makeCtx();
    renderSessionEvent(
      objectCtx.ctx,
      notification({ type: 'branch_summary', data: { summary: { points: 2 } } })
    );
    child = (objectCtx.raw.transcript.addChild.mock.calls[0] as [{ params: unknown }])[0];
    expect(child.params).toEqual({ summary: '{"points":2}' });
  });

  it('records and adds a tool call card', () => {
    const { ctx, raw } = makeCtx();
    const row = new raw.ToolRow();
    raw.toolLog.record.mockReturnValue(row);
    renderSessionEvent(
      ctx,
      notification({
        type: 'tool/call',
        data: { callId: 'c1', name: 'bash', arguments: '{"cmd":"ls"}' },
      })
    );
    expect(raw.toolLog.record).toHaveBeenCalledWith(
      { kind: 'tool', sessionId: 'sess-1', callId: 'c1', name: 'bash', text: '{"cmd":"ls"}' },
      raw.tui
    );
    expect(raw.transcript.addChild).toHaveBeenCalledWith(row);
  });

  it('settles tool results only when the row is a ToolRow', () => {
    const { ctx, raw } = makeCtx();
    const row = new raw.ToolRow();
    raw.toolLog.record.mockReturnValue(row);
    renderSessionEvent(
      ctx,
      notification({
        type: 'tool/result',
        data: {
          message: { isError: false, toolCallId: 'c1', content: [{ type: 'text', text: 'done' }] },
        },
      })
    );
    expect(raw.toolLog.record).toHaveBeenCalledWith(
      {
        kind: 'result',
        sessionId: 'sess-1',
        callId: 'c1',
        text: 'done',
        reason: undefined,
        meta: undefined,
      },
      raw.tui
    );
    expect(raw.transcript.addChild).toHaveBeenCalledWith(row);

    const plainCtx = makeCtx();
    plainCtx.raw.toolLog.record.mockReturnValue({ plain: true });
    renderSessionEvent(
      plainCtx.ctx,
      notification({
        type: 'tool/result',
        data: { message: { isError: true, toolCallId: 'c2', content: [] } },
      })
    );
    expect(plainCtx.raw.transcript.addChild).not.toHaveBeenCalled();
  });

  it('skips the transcript when toolLog.record declines the row', () => {
    const { ctx, raw } = makeCtx();
    raw.toolLog.record.mockReturnValue(undefined);
    renderSessionEvent(
      ctx,
      notification({ type: 'tool/call', data: { callId: 'c1', name: 'bash', arguments: '{}' } })
    );
    expect(raw.transcript.addChild).not.toHaveBeenCalled();
  });

  it('throttles transcript renders to the 16ms session-event window', () => {
    vi.useFakeTimers();
    // Open the throttle window regardless of stamps left by earlier tests.
    vi.setSystemTime(Date.now() + 100_000);
    const { ctx, raw } = makeCtx();
    renderSessionEvent(ctx, notification(summaryEvent('a')));
    expect(raw.tui.requestRender).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 10);
    renderSessionEvent(ctx, notification(summaryEvent('b')));
    expect(raw.tui.requestRender).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 16);
    renderSessionEvent(ctx, notification(summaryEvent('c')));
    expect(raw.tui.requestRender).toHaveBeenCalledTimes(2);
  });
});
