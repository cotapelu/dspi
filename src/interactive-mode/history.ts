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

interface HistoryScan {
  rows: HistoryRow[];
  tools: ToolLog;
  /** Reasoning of the current attempt, folded into its assistant row. */
  pendingReasoning: string | undefined;
  started: number | undefined;
  input: number;
  output: number;
  known: boolean;
  turnStartRow: number;
}

export function historyRows(events: readonly SessionEvent[], sessionId: string): HistoryRow[] {
  const scan: HistoryScan = {
    rows: [],
    tools: new ToolLog(),
    pendingReasoning: undefined,
    started: undefined,
    input: 0,
    output: 0,
    known: false,
    turnStartRow: 0,
  };
  for (const event of events) {
    if (event.type === 'turn/start') resetTurn(scan);
    if (event.type === 'step/start') scan.started ??= event.time;
    accumulateUsage(scan, event);
    scanTranscriptEvent(scan, event, sessionId);
    scanToolEvents(scan, event, sessionId);
    appendTurnMetrics(scan, event);
  }
  return scan.rows;
}

function resetTurn(scan: HistoryScan): void {
  scan.started = undefined;
  scan.input = 0;
  scan.output = 0;
  scan.known = false;
  scan.pendingReasoning = undefined;
  scan.turnStartRow = scan.rows.length;
}

interface ContentBlockLike {
  type: string;
  text?: string;
}

/** The session-event union loses per-type narrowing across helper
 * boundaries, so the helpers read `event.data` through this structural view. */
type EventData = Record<string, unknown>;

function eventData(event: SessionEvent): EventData {
  return (event as { data?: EventData }).data ?? {};
}

function accumulateUsage(scan: HistoryScan, event: SessionEvent): void {
  if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') return;
  const usage = latestRequestStats([event]).latest;
  if (!usage) return;
  scan.known = true;
  scan.input += usage.inputTokens + (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0);
  scan.output += usage.outputTokens;
}

function userMessageText(event: SessionEvent): string {
  const content = eventData(event)['content'] as ContentBlockLike[] | undefined;
  if (!Array.isArray(content)) return '';
  return content
    .map((block) =>
      block.type === 'text'
        ? (block.text ?? '')
        : block.type === 'image'
          ? '[image]'
          : block.type === 'file'
            ? '[file]'
            : ''
    )
    .filter(Boolean)
    .join('\n');
}

function scanTranscriptEvent(scan: HistoryScan, event: SessionEvent, sessionId: string): void {
  const type: string = event.type;
  if (type === 'user/message') pushUserRow(scan, event);
  else if (type === 'command/run') pushCommandRow(scan, event);
  else if (type === 'command/done') pushNoticeRow(scan, event);
  else if (type === 'assistant/message') pushAssistantRow(scan, event, sessionId);
}

function pushUserRow(scan: HistoryScan, event: SessionEvent): void {
  const source = (eventData(event)['source'] as { kind?: string } | undefined)?.kind;
  if (source !== 'user') return;
  const text = userMessageText(event);
  if (text) scan.rows.push({ kind: 'user', text });
}

function pushCommandRow(scan: HistoryScan, event: SessionEvent): void {
  const data = eventData(event);
  scan.rows.push({ kind: 'user', text: '/' + fieldText(data['name']) + fieldText(data['args']) });
}

function pushNoticeRow(scan: HistoryScan, event: SessionEvent): void {
  const data = eventData(event);
  if (typeof data['text'] !== 'string') return;
  scan.rows.push({
    kind: 'notice',
    label: data['kind'] === 'error' ? 'Error' : 'dsh',
    text: data['text'],
  });
}

function pushAssistantRow(scan: HistoryScan, event: SessionEvent, sessionId: string): void {
  const content = (
    eventData(event)['message'] as { content?: Parameters<typeof reasoningText>[0] } | undefined
  )?.content;
  const reasoning = reasoningText(content ?? []);
  // Reasoning rides along with the answer as one assistant row, the way
  // pi's transcript folds thinking blocks into the message: capture it
  // before the row is pushed so it lands on its own message, not the next.
  if (reasoning.trim()) scan.pendingReasoning = reasoning;
  const item = eventText({ method: 'session.event', params: { sessionId, event } });
  if (item?.kind === 'assistant') {
    if (item.text)
      scan.rows.push({
        kind: 'assistant',
        text: item.text,
        ...(scan.pendingReasoning === undefined ? {} : { reasoning: scan.pendingReasoning }),
      });
    scan.pendingReasoning = undefined;
  } else if (item) {
    const row = scan.tools.record(item);
    if (row instanceof ToolRow) scan.rows.push(row);
  }
}

/** Tool call/result events can arrive as standalone session events
 * (not wrapped in assistant/message). Handle them directly so history
 * rows include ToolRow entries for standalone tool events too. */
function scanToolEvents(scan: HistoryScan, event: SessionEvent, sessionId: string): void {
  const type: string = event.type;
  if (type !== 'tool/call' && type !== 'tool/result') return;
  const item = eventText({ method: 'session.event', params: { sessionId, event } });
  if (!item) return;
  if (type === 'tool/call') {
    if (item.kind !== 'tool') return;
  } else if (item.kind === 'assistant') {
    return;
  }
  const row = scan.tools.record(item);
  if (row instanceof ToolRow) scan.rows.push(row);
}

function appendTurnMetrics(scan: HistoryScan, event: SessionEvent): void {
  if (event.type !== 'turn/end' || scan.started === undefined) return;
  if (scan.rows.length <= scan.turnStartRow) return;
  scan.rows.push({
    kind: 'metrics',
    text: `${formatDuration((event.time - scan.started) / 1000)}${scan.known ? ` (↑${formatTokens(scan.input)} ↓${formatTokens(scan.output)})` : ''}`,
  });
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

interface TreeRow {
  id: string;
  type: TreeEntryShape['type'];
  message?: TreeEntryShape['message'];
  summary?: string;
  name?: string;
  modelId?: string;
  thinkingLevel?: string;
  tokensBefore?: number;
}

export function treeEntries(events: readonly SessionEvent[], prefix = 'evt'): TreeRow[] {
  const rows: TreeRow[] = [];
  for (const [index, event] of events.entries()) {
    const id = `${prefix}-${index}`;
    const data = (event as { data?: Record<string, unknown> }).data ?? {};
    // Read the discriminator through a `string` local so TypeScript cannot
    // narrow the event union below: several of these types are siblings in
    // `SessionEventMap`, and comparing them after a narrowing branch reports
    // "no overlap" even though the value is a plain runtime string.
    const type: string = event.type;
    const row = treeRowFor(type, id, data);
    if (row !== undefined) rows.push(row);
  }
  return rows;
}

/** Map one event to its tree row, or undefined when it is not transcript content. */
function treeRowFor(type: string, id: string, data: Record<string, unknown>): TreeRow | undefined {
  // Internal user-role messages (tool plumbing) are skipped entirely, not
  // folded into the session_info fallback.
  if (type === 'user/message') {
    const sourceKind = (data['source'] as { kind?: string } | undefined)?.kind;
    if (sourceKind !== undefined && sourceKind !== 'user') return undefined;
    return { id, type: 'message', message: { role: 'user', content: data['content'] } };
  }
  const message = messageTreeRow(type, id, data);
  if (message !== undefined) return message;
  if (type === 'compaction/summary')
    return {
      id,
      type: 'compaction',
      summary: fieldText(data['summary']),
      // The tree renders the count the live transcript shows
      // (`shadowedTokenCount`); the projection used to drop it, so every
      // compaction row read `[compaction: 0k tokens]`.
      tokensBefore: typeof data['shadowedTokenCount'] === 'number' ? data['shadowedTokenCount'] : 0,
    };
  if (type === 'model/selection')
    return { id, type: 'model_change', modelId: fieldText(data['modelId'] ?? data['model']) };
  return infoTreeRow(type, id, data);
}

function messageTreeRow(
  type: string,
  id: string,
  data: Record<string, unknown>
): TreeRow | undefined {
  if (type === 'assistant/message') {
    const message = data['message'] as { content?: unknown; errorMessage?: string } | undefined;
    return {
      id,
      type: 'message',
      message: {
        role: 'assistant',
        content: message?.content,
        errorMessage: message?.errorMessage,
      },
    };
  }
  if (type === 'tool/call')
    return {
      id,
      type: 'message',
      message: {
        role: 'toolResult',
        toolCallId: fieldText(data['callId']),
        toolName: fieldText(data['name']),
        content: data['arguments'],
      },
    };
  if (type === 'tool/result') {
    const message = data['message'] as { toolCallId?: unknown } | undefined;
    return {
      id,
      type: 'message',
      message: { role: 'toolResult', toolCallId: fieldText(message?.toolCallId) },
    };
  }
  return undefined;
}

function infoTreeRow(type: string, id: string, data: Record<string, unknown>): TreeRow {
  if (type === 'goal/change')
    return {
      id,
      type: 'session_info',
      name: 'goal: ' + fieldText(data['objective'] ?? data['goal']) || 'changed',
    };
  if (type === 'session/title')
    return { id, type: 'session_info', name: 'title: ' + fieldText(data['title']) };
  if (type === 'todo/write') return { id, type: 'session_info', name: 'todos updated' };
  if (type === 'command/run')
    return { id, type: 'session_info', name: '/' + fieldText(data['name']) };
  // Every other event kind (turn boundaries, retries, usage) is session
  // bookkeeping rather than transcript content, so it is folded into the
  // row count rather than dropped into the tree.
  return { id, type: 'session_info', name: type };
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
