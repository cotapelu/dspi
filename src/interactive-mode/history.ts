import { formatDuration, formatTokens } from '../utils/format.ts';
import { accent, dim } from './theme.ts';
import type { SessionEvent } from '../runtime/contract.ts';
import { eventText, reasoningText } from '../runtime-events.ts';
import { latestRequestStats } from '../utils/stats.ts';
import { ToolLog, ToolRow } from './tools.ts';

type HistoryRow =
  | {
      kind: 'user' | 'assistant' | 'metrics' | 'notice';
      text: string;
      label?: string;
      /** Reasoning folded into the assistant row, rendered like pi's chat. */
      reasoning?: string;
    }
  /** Tool rows stay component instances so their expandable details survive. */
  | ToolRow;

export function historyRows(events: readonly SessionEvent[], sessionId: string): HistoryRow[] {
  const rows: HistoryRow[] = [];
  const tools = new ToolLog();
  /** Reasoning of the current attempt, folded into its assistant row. */
  let pendingReasoning: string | undefined;
  let started: number | undefined;
  let input = 0;
  let output = 0;
  let known = false;
  let turnStartRow = 0;
  for (const event of events) {
    if (event.type === 'turn/start') {
      started = undefined;
      input = output = 0;
      known = false;
      pendingReasoning = undefined;
      turnStartRow = rows.length;
    }
    if (event.type === 'step/start') started ??= event.time;
    if (event.type === 'assistant/message' || event.type === 'assistant/attempt') {
      const usage = latestRequestStats([event]).latest;
      if (usage) {
        known = true;
        input += usage.inputTokens + (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0);
        output += usage.outputTokens;
      }
    }
    if (event.type === 'user/message' && event.data.source?.kind === 'user') {
      const text = event.data.content
        .map((block) =>
          block.type === 'text'
            ? block.text
            : block.type === 'image'
              ? '[image]'
              : block.type === 'file'
                ? '[file]'
                : ''
        )
        .filter(Boolean)
        .join('\n');
      if (text) rows.push({ kind: 'user', text });
    }
    if (event.type === 'command/run')
      rows.push({ kind: 'user', text: '/' + event.data.name + (event.data.args ?? '') });
    if (event.type === 'command/done' && event.data.text)
      rows.push({
        kind: 'notice',
        label: event.data.kind === 'error' ? 'Error' : 'dsh',
        text: event.data.text,
      });
    if (event.type === 'assistant/message') {
      const reasoning = reasoningText(event.data.message.content);
      // Reasoning rides along with the answer as one assistant row, the way
      // pi's transcript folds thinking blocks into the message: capture it
      // before the row is pushed so it lands on its own message, not the next.
      if (reasoning.trim()) pendingReasoning = reasoning;
      const item = eventText({ method: 'session.event', params: { sessionId, event } });
      if (item?.kind === 'assistant') {
        if (item.text)
          rows.push({
            kind: 'assistant',
            text: item.text,
            ...(pendingReasoning === undefined ? {} : { reasoning: pendingReasoning }),
          });
        pendingReasoning = undefined;
      } else if (item) {
        const row = tools.record(item);
        if (row instanceof ToolRow) rows.push(row);
      }
    }
    // Tool call/result events can arrive as standalone session events
    // (not wrapped in assistant/message). Handle them directly so history
    // rows include ToolRow entries for standalone tool events too.
    if (event.type === 'tool/call') {
      const item = eventText({ method: 'session.event', params: { sessionId, event } });
      if (item?.kind === 'tool') {
        const row = tools.record(item);
        if (row instanceof ToolRow) rows.push(row);
      }
    }
    if (event.type === 'tool/result') {
      const item = eventText({ method: 'session.event', params: { sessionId, event } });
      if (item && item.kind !== 'assistant') {
        const row = tools.record(item);
        if (row instanceof ToolRow) rows.push(row);
      }
    }
    if (event.type === 'turn/end' && started !== undefined && rows.length > turnStartRow)
      rows.push({
        kind: 'metrics',
        text: `${formatDuration((event.time - started) / 1000)}${known ? ` (↑${formatTokens(input)} ↓${formatTokens(output)})` : ''}`,
      });
  }
  return rows;
}

/**
 * Project a DSH session log onto the flat `TreeEntry` shape the
 * `TreeSelectorComponent` consumes. One row per event: user prompts,
 * assistant answers, tool calls/results, compaction, branch summaries and
 * model/effort changes. Order is the log order; ids are `evt-<seq>` so a
 * selection maps back to the event it came from.
 */
/** Text for a `TreeEntry` field: primitives as-is, objects as JSON, everything else empty. */
function fieldText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === undefined || value === null) return '';
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint')
    return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return '';
  }
}

export function treeEntries(
  events: readonly SessionEvent[],
  prefix = 'evt'
): {
  id: string;
  type: TreeEntryShape['type'];
  message?: TreeEntryShape['message'];
  summary?: string;
  name?: string;
  modelId?: string;
  thinkingLevel?: string;
  tokensBefore?: number;
}[] {
  const rows: ReturnType<typeof treeEntries> = [];
  for (const [index, event] of events.entries()) {
    const id = `${prefix}-${index}`;
    const data = (event as { data?: Record<string, unknown> }).data ?? {};
    // Read the discriminator through a `string` local so TypeScript cannot
    // narrow the event union below: several of these types are siblings in
    // `SessionEventMap`, and comparing them after a narrowing branch reports
    // "no overlap" even though the value is a plain runtime string.
    const type: string = event.type;
    if (type === 'user/message') {
      const sourceKind = (data.source as { kind?: string } | undefined)?.kind;
      if (sourceKind !== undefined && sourceKind !== 'user') continue;
      rows.push({
        id,
        type: 'message',
        message: { role: 'user', content: data.content },
      });
      continue;
    }
    if (type === 'assistant/message') {
      const message = data.message as { content?: unknown; errorMessage?: string } | undefined;
      rows.push({
        id,
        type: 'message',
        message: {
          role: 'assistant',
          content: message?.content,
          errorMessage: message?.errorMessage,
        },
      });
      continue;
    }
    if (type === 'tool/call') {
      rows.push({
        id,
        type: 'message',
        message: {
          role: 'toolResult',
          toolCallId: fieldText(data.callId),
          toolName: fieldText(data.name),
          content: data.arguments,
        },
      });
      continue;
    }
    if (type === 'tool/result') {
      const message = data.message as { toolCallId?: unknown } | undefined;
      rows.push({
        id,
        type: 'message',
        message: { role: 'toolResult', toolCallId: fieldText(message?.toolCallId) },
      });
      continue;
    }
    if (type === 'compaction/summary') {
      rows.push({
        id,
        type: 'compaction',
        summary: fieldText(data.summary),
        // The tree renders the count the live transcript shows
        // (`shadowedTokenCount`); the projection used to drop it, so every
        // compaction row read `[compaction: 0k tokens]`.
        tokensBefore: typeof data.shadowedTokenCount === 'number' ? data.shadowedTokenCount : 0,
      });
      continue;
    }
    if (type === 'model/selection') {
      rows.push({ id, type: 'model_change', modelId: fieldText(data.modelId ?? data.model) });
      continue;
    }
    if (type === 'goal/change') {
      rows.push({
        id,
        type: 'session_info',
        name: 'goal: ' + fieldText(data.objective ?? data.goal) || 'changed',
      });
      continue;
    }
    if (type === 'session/title') {
      rows.push({ id, type: 'session_info', name: 'title: ' + fieldText(data.title) });
      continue;
    }
    if (type === 'todo/write') {
      rows.push({ id, type: 'session_info', name: 'todos updated' });
      continue;
    }
    if (type === 'command/run') {
      rows.push({
        id,
        type: 'session_info',
        name: '/' + fieldText(data.name),
      });
      continue;
    }
    // Every other event kind (turn boundaries, retries, usage) is session
    // bookkeeping rather than transcript content, so it is folded into the
    // row count rather than dropped into the tree.
    rows.push({ id, type: 'session_info', name: type });
  }
  return rows;
}

/** Minimal structural view of `TreeEntry` — duplicated so this module stays
 * free of pi-tui component imports (layering: history.ts is UI-layer data). */
type TreeEntryShape = {
  type:
    | 'message'
    | 'custom_message'
    | 'compaction'
    | 'branch_summary'
    | 'session_info'
    | 'model_change'
    | 'thinking_level_change'
    | 'custom'
    | 'context_edit'
    | 'label'
    | 'usage';
  message?: {
    role: 'user' | 'assistant' | 'toolResult' | 'bashExecution';
    content?: unknown;
    stopReason?: string;
    errorMessage?: string;
    toolCallId?: string;
    toolName?: string;
    command?: string;
  };
  tokensBefore?: number;
};

export function continuationCommand(sessionId: string, args: string[] = []) {
  const quote = (value: string) =>
    /^[a-zA-Z0-9_./:=+-]+$/.test(value) ? value : "'" + value.replaceAll("'", "'\\''") + "'";
  const command = ['dspi', 'resume', accent(quote(sessionId)), ...args.map(quote)].join(' ');
  return `${dim('Continue session with:')}\n  ${command}`;
}
