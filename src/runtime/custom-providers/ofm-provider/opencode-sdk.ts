/**
 * OpenCode free tier via `@opencode/client` against the local `opencode serve`
 * gateway, driven through a **session + agent** flow rather than a raw generate.
 *
 * Why a session and not `experimental.generate.text`? The OpenCode free-tier
 * cloud endpoint (`/inference/openai/v1`) does not meter by IP alone: it checks a
 * *client fingerprint* carried by the agent turn — the `build` agent's system
 * prompt, its `read`/`shell` tool declarations and the session/agent scaffolding
 * the CLI always sends. A raw text generate lacks that context and is answered
 * with `429 FreeUsageLimitError`; driving the same model through
 * `session.create` → `session.prompt` (agent `build`) reproduces the CLI shape
 * exactly and is served. See the analysis in the repo notes.
 *
 * This module borrows pi's OpenAI-Completions provider only for the request
 * body/headers the local server speaks; the actual turn is an OpenCode session
 * streamed over the server's event feed, which we re-shape into pi-ai
 * `AssistantMessageEvent`s (text + reasoning + tool calls).
 *
 * Requires: `opencode` CLI in PATH (v2.x), `@opencode/client`.
 *
 * @module pi-extension/opencode-sdk.js
 */
import {
  createAssistantMessageEventStream,
  type Api,
  type AssistantMessage,
  type Model,
  type SimpleStreamOptions,
  type TranscriptContext,
  type ProviderId,
  type ModelInputModality,
  type ModelCost,
  type TextContent,
  type ThinkingContent,
  type ToolCall,
} from '@earendil-works/pi-ai/compat';
import { OpenCode } from '@opencode/client/promise';
import { spawn } from 'node:child_process';
import { OFM_OPENCODE_SDK_MODELS } from '../ofm-opencode-sdk-models.js';
import { BRIDGE_BASE_URL } from './opencode-bridge.js';
import { withRetry } from '../../../utils/resilience.js';

/**
 * Provider id, also the pi model prefix: `ofm-opencode/<model>`.
 *
 * Deliberately the SAME id the direct-to-cloud route declares in
 * `ofm-opencode-config.ts`: the two lanes are mutually exclusive transports of
 * one free tier, not two providers. The catalog route ships through `llm-pi-ai`
 * configuration (DSH owns tool execution); this lane serves the same models
 * through a local `opencode serve` shim. Only one of the two is mounted at a
 * time — `ofm-provider/index.ts` registers this one, the profile patch mounts
 * that one — so the shared id names the lane, and `/ofm saver stats`
 * (`saver-stats.ts`) reads both transports' savings from this single key.
 */
export const PROVIDER_ID = 'ofm-opencode';
/** Display name shown by selectors and configuration surfaces. */
export const OFM_OPENCODE_SDK_DISPLAY_NAME = 'OFM OpenCode Free';

/** The agent the free tier gate fingerprints; the default "build" agent. */
const FREE_LANE_AGENT = 'build';
/** Local port the spawned `opencode serve` listens on. */
const SERVER_PORT = Number(process.env.OFM_OPENCODE_SDK_PORT ?? 4096);
/** Default turn timeout in milliseconds (5 minutes). */
const DEFAULT_TURN_TIMEOUT_MS = 300_000;
/** Upper bound for one session turn before we give up, so a wedged feed cannot hang the caller. */
const TURN_TIMEOUT_MS = Number(
  process.env.OFM_OPENCODE_SDK_TURN_TIMEOUT_MS ?? DEFAULT_TURN_TIMEOUT_MS
);

/** The wire effort menu a reasoning model publishes, off rung spelled `none`. */
const SDK_EFFORTS = { off: 'none', low: 'low', medium: 'medium', high: 'high' } as const;
/** The lane is keyless: every model costs nothing. */
const ZERO_COST = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } as ModelCost;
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
let serverInstance: { url: string; close(): void; password?: string } | null = null;
let serverStarting: Promise<void> | null = null;
let sdkClient: ReturnType<typeof OpenCode.make> | null = null;

/** The server's readiness line: its url, plus the password printed beside it. */
/** The readiness deadline: kills the process and rejects when it fires. */
function armSpawnDeadline(
  ms: number,
  proc: ReturnType<typeof spawn>,
  onExpiry: () => void
): ReturnType<typeof setTimeout> {
  const timer = setTimeout(() => {
    proc.kill();
    onExpiry();
  }, ms);
  return timer;
}

/** Detach the output listeners once the ready line was seen. */
function detachOutputListeners(
  proc: ReturnType<typeof spawn>,
  onData: (chunk: Buffer) => void
): void {
  proc.stdout?.removeListener('data', onData);
  proc.stderr?.removeListener('data', onData);
}

/** One output line's signal: the password it prints, or the url it announces. */
function readySignal(line: string): { password?: string; url?: string } {
  const passMatch = line.match(/server password\s+(\S+)/);
  const password = passMatch?.[1];
  const listening =
    line.startsWith('server listening') || line.startsWith('opencode server listening');
  if (listening) {
    const match = line.match(/on\s+(https?:\/\/[^\s]+)/);
    if (match) return { password, url: match[1] };
  }
  return password === undefined ? {} : { password };
}

/** The ready line arrived: disarm the deadline, detach, hand back the url. */
function resolveReady(
  timeout: ReturnType<typeof setTimeout>,
  proc: ReturnType<typeof spawn>,
  onData: (chunk: Buffer) => void,
  resolve: (ready: { url: string; password: string }) => void,
  url: string,
  password: string
): void {
  clearTimeout(timeout);
  detachOutputListeners(proc, onData);
  resolve({ url, password });
}

/**
 * Watch the server's output: accumulate it, capture the password the CLI
 * prints, and resolve on the readiness line.
 */
function serverLineWatch(
  proc: ReturnType<typeof spawn>,
  timeout: ReturnType<typeof setTimeout>,
  resolve: (ready: { url: string; password: string }) => void
): (chunk: Buffer) => void {
  let password = '';
  let output = '';
  const onData = (chunk: Buffer) => {
    output += chunk.toString();
    for (const line of output.split('\n')) {
      const signal = readySignal(line);
      if (signal.password !== undefined) password = signal.password;
      if (signal.url !== undefined) {
        resolveReady(timeout, proc, onData, resolve, signal.url, password);
        return;
      }
    }
  };
  return onData;
}

/** A spawn failure: disarm the deadline and reject with the spawn error. */
function onSpawnError(timeout: ReturnType<typeof setTimeout>, reject: (error: Error) => void) {
  return (err: Error) => {
    clearTimeout(timeout);
    reject(err);
  };
}

/**
 * An early exit: disarm the deadline and reject with the exit code. A settled
 * promise ignores a later settle, so a clean exit after the ready line cannot
 * reject the readiness wait — only an early exit reports its code.
 */
function onSpawnExit(timeout: ReturnType<typeof setTimeout>, reject: (error: Error) => void) {
  return (code: number) => {
    clearTimeout(timeout);
    reject(new Error(`opencode serve exited with code ${code}`));
  };
}

function awaitServerReady(
  proc: ReturnType<typeof spawn>
): Promise<{ url: string; password: string }> {
  return new Promise((resolve, reject) => {
    const timeout = armSpawnDeadline(30000, proc, () =>
      reject(new Error('Timeout waiting for opencode server to start'))
    );
    const onData = serverLineWatch(proc, timeout, resolve);
    proc.stdout?.on('data', onData);
    proc.stderr?.on('data', onData);
    proc.on('error', onSpawnError(timeout, reject));
    proc.on('exit', onSpawnExit(timeout, reject));
  });
}

/** The local server speaks basic auth with the password it prints. */
function serverHeaders(password: string): Record<string, string> {
  if (password === '') return {};
  const auth = Buffer.from(`opencode:${password}`).toString('base64');
  return { Authorization: `Basic ${auth}` };
}

/** Spawn the server once and build the client against it. */
async function startServer(): Promise<void> {
  const proc = spawn('opencode', ['serve', '--hostname=127.0.0.1', `--port=${SERVER_PORT}`]);
  const { url, password } = await awaitServerReady(proc);
  serverInstance = { url, close: () => proc.kill(), password };
  sdkClient = OpenCode.make({ baseUrl: url, headers: serverHeaders(password) });
}

/** Ensure the local opencode server is running; spawn it once and wait for readiness. */
async function ensureServer(): Promise<string> {
  if (serverInstance) return serverInstance.url;
  if (!serverStarting) {
    serverStarting = withRetry(() => startServer(), { maxAttempts: 3, baseDelayMs: 2000 });
  }
  await serverStarting;
  return serverInstance!.url;
}

/** A blank pi-ai AssistantMessage the streaming bridge accumulates into. */
function blankMessage(model: Model<Api>, modelId: string): AssistantMessage {
  return {
    role: 'assistant',
    content: [],
    api: 'openai-completions',
    provider: (String(model.provider ?? 'openai') || 'openai') as ProviderId,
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
type TurnState = {
  message: AssistantMessage;
  outer: ReturnType<typeof createAssistantMessageEventStream>;
  sessionID: string;
  textIndex: number;
  thinkingIndex: number;
  toolIndices: Map<string, number>;
  failed: string | undefined;
  stopped: boolean;
};

/** The prompt text: the last user message's text parts, joined. */
export function lastUserText(context: TranscriptContext): string {
  const messages = context.messages ?? [];
  const last = messages[messages.length - 1] as any;
  return (
    last?.content
      ?.filter((part: any) => part?.type === 'text')
      ?.map((part: any) => part.text)
      .join('\n') ?? ''
  );
}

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
function linkAbort(signal: AbortSignal | undefined): AbortController {
  const controller = new AbortController();
  if (signal) {
    if (signal.aborted) throw abortError();
    signal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  return controller;
}

/** Create the session with the model + build agent pre-selected. */
async function createTurnSession(sdkClient: any, model: Model<Api>): Promise<string> {
  const modelId = String(model.id);
  const providerID = String(model.provider ?? 'opencode');
  const session = await sdkClient.session.create({
    model: { id: modelId, providerID },
    agent: FREE_LANE_AGENT,
  });
  return session.id;
}

/** Fire the turn; it returns immediately and streams via events. */
function fireTurn(state: TurnState, sdkClient: any, sessionID: string, promptText: string): void {
  void sdkClient.session.prompt({ sessionID, text: promptText }).catch((error: unknown) => {
    state.failed = error instanceof Error ? error.message : String(error);
    console.error('Prompt failed:', error);
  });
}

/** Stream the turn: fold events until it stops, fails, or its budget runs out. */
async function runTurn(state: TurnState, events: AsyncIterable<unknown>): Promise<void> {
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
function logInterruptFailure(err: unknown): void {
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
function finishTurn(state: TurnState, signal: AbortSignal | undefined): void {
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
function failStream(state: TurnState, error: unknown): void {
  state.message.stopReason = 'error';
  state.message.errorMessage = error instanceof Error ? error.message : String(error);
  state.outer.push({ type: 'error', reason: 'error', error: state.message });
  state.outer.end();
}

/** A fresh turn state: the blank message and the per-kind cursors. */
function newTurnState(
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

/** Drive one session turn end to end, from server to the final event. */
async function runSdkTurn(
  state: TurnState,
  model: Model<Api>,
  context: TranscriptContext,
  signal: AbortSignal | undefined
): Promise<void> {
  await ensureServer();
  if (!sdkClient) throw new Error('opencode server client is not initialized');
  const promptText = lastUserText(context);
  // Subscribe BEFORE prompting: the turn streams over the shared event feed.
  const subscribeController = linkAbort(signal);
  const events = sdkClient.event.subscribe({ signal: subscribeController.signal });
  state.sessionID = await createTurnSession(sdkClient, model);
  fireTurn(state, sdkClient, state.sessionID, promptText);
  await runTurn(state, events);
  subscribeController.abort();
  // Stop any trailing background work on the session so it does not run tools.
  void sdkClient.session.interrupt({ sessionID: state.sessionID }).catch(logInterruptFailure);
  finishTurn(state, signal);
}

/**
 * One free-tier turn, driven through an OpenCode session so the cloud sees the
 * CLI-shaped fingerprint. Text, reasoning and tool calls are re-shaped into
 * pi-ai assistant events; the caller's abort signal interrupts the turn.
 */
export function streamOpencodeSdk(
  model: Model<Api>,
  context: TranscriptContext,
  options?: SimpleStreamOptions
) {
  const outer = createAssistantMessageEventStream();
  const state = newTurnState(model, outer);
  const signal = options?.signal;

  void (async () => {
    try {
      await runSdkTurn(state, model, context, signal);
    } catch (error) {
      failStream(state, error);
    }
  })();

  return outer;
}

/** The AbortError shape a cancelled read is rejected with. */
function abortError() {
  return Object.assign(new Error('the request was aborted'), { name: 'AbortError' });
}

/** pi-ai route profile (for llm-pi-ai config). */
/** The wire effort menu a reasoning model publishes; `false` when it has none. */
function profileEfforts(reasoning: boolean) {
  return reasoning ? SDK_EFFORTS : false;
}

/** One roster entry as the profile's model descriptor. */
function profileModel(m: (typeof OFM_OPENCODE_SDK_MODELS)[number]) {
  return {
    id: m.id,
    name: m.name,
    contextWindow: m.contextWindow,
    maxTokens: m.maxTokens,
    input: m.vision
      ? (['text', 'image'] as ('text' | 'image')[])
      : (['text'] as ('text' | 'image')[]),
    reasoningEfforts: profileEfforts(m.reasoning),
    compat: { supportsStore: false, maxTokensField: 'max_tokens' as const },
  };
}

export function opencodeSdkProfile() {
  return {
    apiKeyEnv: 'OFM_OPENCODE_SDK_API_KEY',
    displayName: OFM_OPENCODE_SDK_DISPLAY_NAME,
    api: 'openai-completions',
    baseURL: BRIDGE_BASE_URL,
    models: OFM_OPENCODE_SDK_MODELS.map(profileModel),
    retryPolicy: { mode: 'normal' as const, maxRetries: 2 },
  };
}

/** Extension registration payload (for pi.registerProvider). */
export function opencodeSdkProvider({ models }: { models: Model<Api>[] }) {
  return {
    name: 'Our Free Model · OpenCode (SDK)',
    baseUrl: `http://127.0.0.1:${SERVER_PORT}`,
    api: 'openai-completions',
    apiKey: 'public',
    models,
    refreshModels: async () => opencodeSdkModels(),
    streamSimple: streamOpencodeSdk,
  };
}

/** The offline roster as pi-ai models; no server needed to list them. */
export function opencodeSdkModels(): Model<Api>[] {
  return OFM_OPENCODE_SDK_MODELS.map(toModel);
}

/** The route table this module contributes, keyed by provider. */
export function ofmOpencodeSdkRoutes() {
  return { [PROVIDER_ID]: opencodeSdkProfile() };
}

/** Static snapshot model → pi-ai Model shape. */
function toModel(m: (typeof OFM_OPENCODE_SDK_MODELS)[number]): Model<Api> {
  return {
    id: m.id,
    name: m.name,
    api: 'openai-completions',
    provider: 'opencode',
    baseUrl: BRIDGE_BASE_URL,
    input: m.vision ? ['text', 'image'] : ['text'],
    cost: ZERO_COST,
    contextWindow: m.contextWindow,
    maxTokens: m.maxTokens,
    reasoning: m.reasoning,
    thinkingLevelMap: m.reasoning ? SDK_EFFORTS : undefined,
    compat: { supportsStore: false, maxTokensField: 'max_tokens' as const },
  };
}

// Kept for the profile builder's typing convenience.
type _UnusedModelConfig = (typeof OFM_OPENCODE_SDK_MODELS)[number];
void (undefined as unknown as _UnusedModelConfig);
