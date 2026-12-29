/**
 * The OpenCode turn state machine — session event handlers, block cursors,
 * finish paths, and the blank/clone message builders, split out of
 * ./opencode-sdk.ts. Pure folding over TurnState; no server, no network.
 */

import {
  createAssistantMessageEventStream,
  type Api,
  type AssistantMessage,
  type Model,
  type TextContent,
  type ThinkingContent,
} from '@earendil-works/pi-ai/compat';

/** The agent the free tier gate fingerprints; the default "build" agent. */
const FREE_LANE_AGENT = 'build';
/** Default turn timeout in milliseconds (5 minutes). */
const DEFAULT_TURN_TIMEOUT_MS = 300_000;
/** Upper bound for one session turn before we give up, so a wedged feed cannot hang the caller. */
const TURN_TIMEOUT_MS = Number(
  process.env.OFM_OPENCODE_SDK_TURN_TIMEOUT_MS ?? DEFAULT_TURN_TIMEOUT_MS
);
/** Usage cost — same shape plus the required `total`. */
const ZERO_USAGE_COST = {
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  total: 0,
  totalFromProvider: false,
};

/** Singleton server/client instances. */
/** A blank pi-ai AssistantMessage the streaming bridge accumulates into. */
function blankMessage(model: Model<Api>, modelId: string): AssistantMessage {
  return {
    role: 'assistant',
    content: [],
    api: 'openai-completions',
    provider: String(model.provider ?? 'openai') || 'openai',
    model: modelId,
    usage: {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 0,
      cost: ZERO_USAGE_COST,
    },
    stopReason: 'stop',
    timestamp: Date.now(),
  };
}

function cloneMessage(message: AssistantMessage): AssistantMessage {
  return { ...message, content: message.content.map((block) => ({ ...block })) };
}

/** The turn's mutable state, shared by the event handlers and the finish. */
export type TurnState = {
  message: AssistantMessage;
  outer: ReturnType<typeof createAssistantMessageEventStream>;
  sessionID: string;
  textIndex: number;
  thinkingIndex: number;
  toolIndices: Map<string, number>;
  failed: string | undefined;
  stopped: boolean;
};
/** The step start carries the definitive model ref; emit `start` lazily then. */
function emitStart(state: TurnState): void {
  if (state.message.content.length === 0)
    state.outer.push({ type: 'start', partial: cloneMessage(state.message) });
}

/** Open a fresh thinking block at the cursor (every reasoning.started does). */
function openThinking(state: TurnState): void {
  state.thinkingIndex = state.message.content.length;
  state.message.content.push({ type: 'thinking', thinking: '' });
  state.outer.push({
    type: 'thinking_start',
    contentIndex: state.thinkingIndex,
    partial: cloneMessage(state.message),
  });
}

/** Open a fresh text block at the cursor (every text.started does). */
function openText(state: TurnState): void {
  state.textIndex = state.message.content.length;
  state.message.content.push({ type: 'text', text: '' });
  state.outer.push({
    type: 'text_start',
    contentIndex: state.textIndex,
    partial: cloneMessage(state.message),
  });
}

/** A thinking delta, opening the block first when the start event was missed. */
function appendThinking(state: TurnState, delta: string): void {
  if (state.thinkingIndex < 0) openThinking(state);
  const block = state.message.content[state.thinkingIndex] as ThinkingContent;
  block.thinking += delta;
  state.outer.push({
    type: 'thinking_delta',
    contentIndex: state.thinkingIndex,
    delta,
    partial: cloneMessage(state.message),
  });
}

/** The reasoning block's end, with the whole accumulated text. */
function closeThinking(state: TurnState): void {
  if (state.thinkingIndex < 0) return;
  const block = state.message.content[state.thinkingIndex] as ThinkingContent;
  state.outer.push({
    type: 'thinking_end',
    contentIndex: state.thinkingIndex,
    content: block.thinking,
    partial: cloneMessage(state.message),
  });
}

/** A text delta, opening the block first when the start event was missed. */
function appendText(state: TurnState, delta: string): void {
  if (state.textIndex < 0) openText(state);
  const block = state.message.content[state.textIndex] as TextContent;
  block.text += delta;
  state.outer.push({
    type: 'text_delta',
    contentIndex: state.textIndex,
    delta,
    partial: cloneMessage(state.message),
  });
}

/** The text block's end, with the whole accumulated text. */
function closeText(state: TurnState): void {
  if (state.textIndex < 0) return;
  const block = state.message.content[state.textIndex] as TextContent;
  state.outer.push({
    type: 'text_end',
    contentIndex: state.textIndex,
    content: block.text,
    partial: cloneMessage(state.message),
  });
}

/** The tool call's identity, as the event feed spells it. */
function toolCallKey(data: any, fallbackIndex: number): string {
  return String(data.callID ?? data.toolCall?.id ?? data.id ?? `tool-${fallbackIndex}`);
}

/** The tool call's name and arguments, as the event feed spells them. */
function toolCallShape(data: any, key: string) {
  const name = String(data.tool ?? data.toolCall?.name ?? 'tool');
  const args = data.toolCall?.arguments ?? data.input ?? {};
  return { key, name, args };
}

/** One tool call rides its own block; a repeated callID is the same call. */
function recordToolCall(state: TurnState, data: any): void {
  emitStart(state);
  const { key, name, args } = toolCallShape(data, toolCallKey(data, state.toolIndices.size));
  if (state.toolIndices.has(key)) return;
  const index = state.message.content.length;
  state.message.content.push({ type: 'toolCall', id: key, name, arguments: args });
  state.toolIndices.set(key, index);
  state.outer.push({
    type: 'toolcall_start',
    contentIndex: index,
    partial: cloneMessage(state.message),
  });
  state.outer.push({
    type: 'toolcall_end',
    contentIndex: index,
    toolCall: { type: 'toolCall', id: key, name, arguments: args },
    partial: cloneMessage(state.message),
  });
}

/** The turn failed mid-stream; the message is named so the user can act on it. */
function failTurn(state: TurnState, data: any): void {
  state.failed = data?.error?.message ?? data?.message ?? 'the free tier turn failed';
}

/**
 * One handler per event type. An absent entry means the event is ignored —
 * the feed carries session-wide traffic this turn does not act on.
 */
const SESSION_EVENT_HANDLERS: Record<string, (state: TurnState, data: any) => void> = {
  'session.step.started': (state) => emitStart(state),
  'session.reasoning.started': (state) => {
    emitStart(state);
    openThinking(state);
  },
  'session.reasoning.delta': (state, data) => appendThinking(state, data?.delta ?? ''),
  'session.reasoning.ended': (state) => closeThinking(state),
  'session.text.started': (state) => {
    emitStart(state);
    openText(state);
  },
  'session.text.delta': (state, data) => appendText(state, data?.delta ?? ''),
  'session.text.ended': (state) => closeText(state),
  'session.tool.called': (state, data) => recordToolCall(state, data),
  'session.step.failed': (state, data) => failTurn(state, data),
  'session.execution.failed': (state, data) => failTurn(state, data),
  'session.execution.succeeded': (state) => {
    state.stopped = true;
  },
  'session.execution.interrupted': (state) => {
    state.stopped = true;
  },
};

/** Apply one session event to the turn state; unknown events are ignored. */
function applySessionEvent(state: TurnState, event: any): void {
  const data = event?.data;
  if (!data || data.sessionID !== state.sessionID) return;
  SESSION_EVENT_HANDLERS[event.type]?.(state, data);
}

/** Link the caller's signal into a controller the event feed can honour. */
export function linkAbort(signal: AbortSignal | undefined): AbortController {
  const controller = new AbortController();
  if (signal) {
    if (signal.aborted) throw abortError();
    signal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  return controller;
}

/** Create the session with the model + build agent pre-selected. */
export async function createTurnSession(sdkClient: any, model: Model<Api>): Promise<string> {
  const modelId = String(model.id);
  const providerID = String(model.provider ?? 'opencode');
  const session = await sdkClient.session.create({
    model: { id: modelId, providerID },
    agent: FREE_LANE_AGENT,
  });
  return session.id;
}

/** Fire the turn; it returns immediately and streams via events. */
export function fireTurn(
  state: TurnState,
  sdkClient: any,
  sessionID: string,
  promptText: string
): void {
  void sdkClient.session.prompt({ sessionID, text: promptText }).catch((error: unknown) => {
    state.failed = error instanceof Error ? error.message : String(error);
    console.error('Prompt failed:', error);
  });
}

/** Stream the turn: fold events until it stops, fails, or its budget runs out. */
export async function runTurn(state: TurnState, events: AsyncIterable<unknown>): Promise<void> {
  const deadline = Date.now() + TURN_TIMEOUT_MS;
  for await (const event of events) {
    applySessionEvent(state, event);
    if (state.stopped || state.failed !== undefined) break;
    if (Date.now() > deadline) {
      state.failed = 'the free-tier turn exceeded its time budget';
      break;
    }
  }
}

/** A failed interrupt is logged, never rethrown — the turn is already over. */
export function logInterruptFailure(err: unknown): void {
  console.error('Failed to interrupt session:', err);
}

/** The caller aborted: report the abort and end. */
function finishAborted(state: TurnState): void {
  const { message } = state;
  message.stopReason = 'aborted';
  message.errorMessage = 'aborted';
  state.outer.push({ type: 'error', reason: 'aborted', error: message });
  state.outer.end();
}

/** The turn failed: report the failure and end. */
function finishFailed(state: TurnState): void {
  const { message } = state;
  message.stopReason = 'error';
  message.errorMessage = state.failed;
  state.outer.push({ type: 'error', reason: 'error', error: message });
  state.outer.end();
}

/** The turn completed: toolUse when it called tools, else a plain stop. */
function finishDone(state: TurnState): void {
  const hasToolCalls = state.toolIndices.size > 0;
  const reason = hasToolCalls ? 'toolUse' : 'stop';
  state.message.stopReason = reason;
  state.outer.push({ type: 'done', reason, message: state.message });
  state.outer.end();
}

/** The turn's outcome: aborted, failed, toolUse, or a plain stop. */
export function finishTurn(state: TurnState, signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    finishAborted(state);
    return;
  }
  if (state.failed !== undefined) {
    finishFailed(state);
    return;
  }
  finishDone(state);
}

/** The stream failed before any turn ran: report and end. */
export function failStream(state: TurnState, error: unknown): void {
  state.message.stopReason = 'error';
  state.message.errorMessage = error instanceof Error ? error.message : String(error);
  state.outer.push({ type: 'error', reason: 'error', error: state.message });
  state.outer.end();
}

/** A fresh turn state: the blank message and the per-kind cursors. */
export function newTurnState(
  model: Model<Api>,
  outer: ReturnType<typeof createAssistantMessageEventStream>
): TurnState {
  // Per-block-type cursors into `message.content`; models interleave rarely, so
  // each kind keeps its own block and index, matching pi-ai's contentIndex.
  return {
    message: blankMessage(model, String(model.id)),
    outer,
    sessionID: '',
    textIndex: -1,
    thinkingIndex: -1,
    toolIndices: new Map(),
    failed: undefined,
    stopped: false,
  };
}
/** The AbortError shape a cancelled read is rejected with. */
function abortError() {
  return Object.assign(new Error('the request was aborted'), { name: 'AbortError' });
}
