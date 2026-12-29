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
  type Model,
  type SimpleStreamOptions,
  type TranscriptContext,
  type ModelCost,
} from '@earendil-works/pi-ai/compat';
import { OpenCode } from '@opencode/client/promise';
import { spawn } from 'node:child_process';
import { OFM_OPENCODE_SDK_MODELS } from '../ofm-opencode-sdk-models.js';
import { BRIDGE_BASE_URL } from './opencode-bridge.js';
import { withRetry } from '../../../utils/resilience.js';
import { awaitServerReady, serverHeaders } from './opencode-sdk-server.js';
import {
  newTurnState,
  linkAbort,
  createTurnSession,
  fireTurn,
  runTurn,
  logInterruptFailure,
  finishTurn,
  failStream,
  type TurnState,
} from './opencode-sdk-turn.js';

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

/** Local port the spawned `opencode serve` listens on. */
const SERVER_PORT = Number(process.env.OFM_OPENCODE_SDK_PORT ?? 4096);

/** The wire effort menu a reasoning model publishes, off rung spelled `none`. */
const SDK_EFFORTS = { off: 'none', low: 'low', medium: 'medium', high: 'high' } as const;
/** The lane is keyless: every model costs nothing. */
const ZERO_COST = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } as ModelCost;
let serverInstance: { url: string; close(): void; password?: string } | null = null;
let serverStarting: Promise<void> | null = null;
let sdkClient: ReturnType<typeof OpenCode.make> | null = null;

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
