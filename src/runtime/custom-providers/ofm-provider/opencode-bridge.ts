/**
 * OpenCode free-tier bridge: a tiny local OpenAI-compatible HTTP shim in front
 * of the OpenCode *background service* (the same one the CLI drives).
 *
 * dspi reaches LLMs through dsh-llm-pi-ai, whose configured routes may only
 * name a *built-in* wire protocol (`openai-completions`, …). That table cannot
 * carry a custom session/agent turn, so this shim is the seam: it speaks plain
 * OpenAI Chat-Completions (streaming SSE) to dspi, and behind that it drives
 * an OpenCode `build`-agent session against the running service.
 *
 * The whole point of the indirection is the free-tier gate (see the notes on
 * `opencode-sdk.ts`): the cloud only serves requests that carry the CLI's
 * agent/session fingerprint, so a raw completions call is refused while a
 * `build`-agent session turn is answered. This bridge reproduces the latter.
 *
 * Lifecycle:
 *  - the shim's own HTTP server starts immediately and cheaply, so llm-pi-ai
 *    never sees ECONNREFUSED;
 *  - the OpenCode background service is (re)used lazily on the first request
 *    via `opencode service start`, with its password read from the CLI's own
 *    `service.json` — identical to how the working CLI authenticates.
 *
 * Requires: `opencode` CLI in PATH (v2.x), `@opencode/client`.
 *
 * @module pi-extension/opencode-bridge.js
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { exec } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { OpenCode } from '@opencode/client/promise';

// Constants for magic numbers
const DEFAULT_BRIDGE_PORT = 47183;
const BASE36_RADIX = 36;
const BASE36_SLICE_START = 2;
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const HTTP_INTERNAL_ERROR = 500;
const SSE_CHUNK_PREFIX = 'data: ';
const SSE_DONE = 'data: [DONE]\n\n';
const KILOBYTE = 1024;
const MEGABYTE = KILOBYTE * KILOBYTE;
const DEFAULT_TURN_TIMEOUT_MS = 300_000;
const SERVICE_START_TIMEOUT_MS = 30_000;
const BRIDGE_PROBE_INTERVAL_MS = 50;
const BRIDGE_PROBE_TIMEOUT_MS = 100;

/**
 * The port our OpenAI-compatible shim listens on. Distinct from common agent
 * runtime ports (which can occupy 4097 on a dev box), overridable via
 * OFM_OPENCODE_SDK_BRIDGE_PORT.
 */
export const BRIDGE_PORT = Number(process.env.OFM_OPENCODE_SDK_BRIDGE_PORT ?? DEFAULT_BRIDGE_PORT);
/** The agent the free-tier gate fingerprints. */
const FREE_LANE_AGENT = 'build';
/** Provider id under which every free model is served on the OpenCode gateway. */
const GATEWAY_PROVIDER = 'opencode';
/** Upper bound for one session turn before we give up, so a wedged feed cannot hang the caller. */
const TURN_TIMEOUT_MS = Number(
  process.env.OFM_OPENCODE_SDK_TURN_TIMEOUT_MS ?? DEFAULT_TURN_TIMEOUT_MS
);
/** Read the request body up to this many bytes. */
const MAX_BODY_BYTES = 16 * MEGABYTE;

/** The OpenAI base dspi should point its `ofm-opencode-sdk` route at. */
export const BRIDGE_BASE_URL = `http://127.0.0.1:${BRIDGE_PORT}/v1`;

const execAsync = promisify(exec);

/** Where the OpenCode background service records its password (XDG-aware). */
function servicePasswordPath(): string {
  const base = process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config');
  return join(base, 'opencode', 'service.json');
}

/**
 * Connect to the running OpenCode *background service* — the same one the CLI
 * uses. Reusing the shared service reproduces the CLI turn exactly (and is what
 * the free-tier gate recognises); a private `opencode serve` carries a different
 * credential and is answered `401`.
 */
async function connectService(): Promise<ReturnType<typeof OpenCode.make>> {
  const { stdout } = await execAsync('opencode service start', {
    timeout: SERVICE_START_TIMEOUT_MS,
  });
  const url = /https?:\/\/[^\s]+/.exec(stdout)?.[0] ?? 'http://127.0.0.1:4096';
  let password = '';
  try {
    const parsed = JSON.parse(await readFile(servicePasswordPath(), 'utf8')) as {
      password?: string;
    };
    password = parsed.password ?? '';
  } catch {
    // No service.json: proceed unauthenticated; the request then fails clearly.
  }
  const headers: Record<string, string> = {};
  if (password) {
    headers['Authorization'] = `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}`;
  }
  return OpenCode.make({ baseUrl: url, headers });
}

// ── Shared-service client (connected lazily, reused) ──────────────────────────
let client: ReturnType<typeof OpenCode.make> | null = null;
let clientStarting: Promise<ReturnType<typeof OpenCode.make>> | null = null;

async function ensureServe(): Promise<ReturnType<typeof OpenCode.make>> {
  if (client) return client;
  if (!clientStarting) {
    clientStarting = connectService().then((made) => {
      client = made;
      return made;
    });
  }
  return clientStarting;
}

// ── The shim HTTP server (starts immediately; no opencode dependency here) ────
let bridge: { url: string; close(): void } | null = null;
let bridgeStarting: Promise<void> | null = null;

/**
 * Start the shim once and keep it up for the life of the process.
 *
 * Mirrors opencode's {@link probeResult}: a shim a prior run left behind is
 * *probed* (not assumed) and reused, so repeated runs do not fight over the
 * port. `undici`-style fetch is the global one; a 1s timeout keeps a wedged
 * listener from stalling boot.
 */
/** Adopt the shim a prior run left behind: same url, nothing to own. */
function adoptRunningBridge(): void {
  bridge = { url: BRIDGE_BASE_URL, close: () => {} };
}

/** Wait for a just-starting shim to answer; false when it never does. */
async function awaitRunningBridge(attempts: number, everyMs: number): Promise<boolean> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (await probe()) return true;
    await new Promise((r) => setTimeout(r, everyMs));
  }
  return false;
}

/** Lost a race with a just-starting shim: wait for it, adopt it, or fail. */
async function adoptOrFail(resolve: () => void, reject: (error: Error) => void): Promise<void> {
  if (await awaitRunningBridge(BRIDGE_PROBE_INTERVAL_MS, BRIDGE_PROBE_TIMEOUT_MS)) {
    adoptRunningBridge();
    resolve();
    return;
  }
  reject(new Error('port held but no healthy bridge answered'));
}

/**
 * Listen for this run's shim, losing gracefully to a just-starting one: on
 * EADDRINUSE, wait for it to answer rather than assuming the port is usable.
 */
function listenBridge(server: ReturnType<typeof createServer>): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EADDRINUSE') {
        reject(error);
        return;
      }
      void adoptOrFail(resolve, reject);
    });
    server.listen(BRIDGE_PORT, '127.0.0.1', () => {
      bridge = { url: BRIDGE_BASE_URL, close: () => server.close() };
      resolve();
    });
  });
}

/** Best-effort shutdown hook so a run never leaves the port held. */
function exitHook(server: ReturnType<typeof createServer>): void {
  process.once('exit', () => {
    try {
      server.close();
    } catch {
      // best-effort
    }
  });
}

export async function ensureBridge(): Promise<string> {
  if (bridge) return bridge.url;
  if (!bridgeStarting) {
    bridgeStarting = (async () => {
      if (await probe()) {
        adoptRunningBridge();
        return;
      }
      const server = createServer((req, res) => {
        void handleRequest(req, res).catch((error) => {
          sendError(res, error instanceof Error ? error : new Error(String(error)));
        });
      });
      await listenBridge(server);
      exitHook(server);
    })();
  }
  await bridgeStarting;
  return bridge!.url;
}

/** Health probe: is a shim already listening and answering here? */
async function probe(): Promise<boolean> {
  try {
    const response = await fetch(`${BRIDGE_BASE_URL}/models`, {
      signal: AbortSignal.timeout(1000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** Tear the shim down (tests / shutdown). The shared service is left running. */
export function closeBridge(): void {
  if (bridge) {
    bridge.close();
    bridge = null;
    bridgeStarting = null;
  }
  client = null;
  clientStarting = null;
}

// ── HTTP handling ──────────────────────────────────────────────────────────────

/** One SSE chunk line for the streaming answer. */
function chatChunkLine(
  chunkId: string,
  model: string,
  delta: Record<string, unknown>,
  finish: string | null = null
): string {
  const chunk = {
    id: chunkId,
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [{ index: 0, delta, finish_reason: finish }],
  };
  return `data: ${JSON.stringify(chunk)}\n\n`;
}

/** The SSE error frame a failed turn writes before its DONE. */
function chatErrorLine(error: unknown): string {
  return `data: ${JSON.stringify({
    error: {
      message: error instanceof Error ? error.message : String(error),
      type: 'server_error',
    },
  })}\n\n`;
}

/** The generate call under its own deadline, so a wedged feed cannot hang the turn. */
function generateWithDeadline(sdk: any, sessionID: string, promptText: string): Promise<any> {
  return Promise.race([
    sdk.session.generate({ sessionID, prompt: promptText }),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('generate exceeded its time budget')), TURN_TIMEOUT_MS)
    ),
  ]);
}

/**
 * Run the turn and stream it: ONE `session.generate` call (the light path — no
 * agent loop, no tool execution; it still sends the build-agent system prompt
 * and tool list, which is the fingerprint the free-tier gate checks). Returns
 * the session so the caller can clean it up.
 */
async function streamBridgeTurn(
  sdk: any,
  model: string,
  promptText: string,
  sendDelta: (delta: Record<string, unknown>, finish?: string | null) => void
): Promise<string> {
  const session = await sdk.session.create({
    model: { id: model, providerID: GATEWAY_PROVIDER },
    agent: FREE_LANE_AGENT,
  });
  const out = await generateWithDeadline(sdk, session.id, promptText);
  const text = String(out?.text ?? '');
  sendDelta(text === '' ? {} : { content: text }, 'stop');
  return session.id;
}

/** A finished session is interrupted and removed; both are best-effort. */
function cleanupSession(sdk: any, sessionID: string): void {
  void sdk.session.interrupt({ sessionID }).catch((err: unknown) => {
    console.error('Failed to interrupt session:', err);
  });
  void sdk.session.remove({ sessionID }).catch((err: unknown) => {
    console.error('Failed to remove session:', err);
  });
}

/** The listing and 404 routes, answered here; true when a response was sent. */
function answerRoute(req: IncomingMessage, res: ServerResponse, url: URL): boolean {
  // Health/listing route the reuse probe (and OpenAI clients) hit.
  if (req.method === 'GET' && url.pathname.endsWith('/models')) {
    res.writeHead(HTTP_OK, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ object: 'list', data: [] }));
    return true;
  }
  if (req.method !== 'POST' || !url.pathname.endsWith('/chat/completions')) {
    res.writeHead(HTTP_NOT_FOUND, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'Not found. Use POST /v1/chat/completions.' } }));
    return true;
  }
  return false;
}

/** The parsed request body, or `undefined` when it was refused. */
async function parseChatBody(
  req: IncomingMessage,
  res: ServerResponse
): Promise<Record<string, any> | undefined> {
  let request: Record<string, any>;
  try {
    request = JSON.parse(await readBody(req));
  } catch {
    sendError(res, new Error('Request body is not valid JSON'));
    return undefined;
  }
  return request;
}

/**
 * The validated chat request, or `undefined` when a response was already sent
 * (the listing route, an unknown route, a bad body, or an empty prompt).
 */
async function parseChatRequest(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL
): Promise<{ model: string; promptText: string } | undefined> {
  if (answerRoute(req, res, url)) return undefined;
  const request = await parseChatBody(req, res);
  if (request === undefined) return undefined;
  const model = String(request.model ?? '');
  const messages = Array.isArray(request.messages) ? request.messages : [];
  const promptText = messagesToPrompt(messages);
  if (promptText.trim() === '') {
    sendError(res, new Error('No user message to send'));
    return undefined;
  }
  return { model, promptText };
}

/** Open the SSE response and hand back its delta writer. */
function openSseStream(
  res: ServerResponse,
  model: string
): (delta: Record<string, unknown>, finish?: string | null) => void {
  res.writeHead(HTTP_OK, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });
  const chunkId = `chatcmpl-${Math.random().toString(BASE36_RADIX).slice(BASE36_SLICE_START)}`;
  return (delta: Record<string, unknown>, finish: string | null = null) => {
    res.write(chatChunkLine(chunkId, model, delta, finish));
  };
}

/** Close the SSE stream: clean the session, write DONE, end. */
function closeSseStream(res: ServerResponse, sdk: any, sessionID: string | undefined): void {
  if (sessionID !== undefined) cleanupSession(sdk, sessionID);
  res.write('data: [DONE]\n\n');
  res.end();
}

/** Stream one Chat-Completions answer as SSE, from role to DONE. */
async function streamChatCompletion(
  res: ServerResponse,
  sdk: any,
  model: string,
  promptText: string
): Promise<void> {
  const sendDelta = openSseStream(res, model);
  // Announce the role once so OpenAI clients assemble a message.
  sendDelta({ role: 'assistant' });

  let sessionID: string | undefined;
  try {
    sessionID = await streamBridgeTurn(sdk, model, promptText, sendDelta);
  } catch (error) {
    sendDelta({}, 'stop');
    res.write(chatErrorLine(error));
  } finally {
    closeSseStream(res, sdk, sessionID);
  }
}

async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${BRIDGE_PORT}`);
  const chat = await parseChatRequest(req, res, url);
  if (chat === undefined) return;
  const sdk = await ensureServe();
  await streamChatCompletion(res, sdk, chat.model, chat.promptText);
}

/** One message's prompt pieces: its text parts, or its string content. */
function messagePieces(message: any): string[] {
  if (Array.isArray(message.content)) {
    const pieces: string[] = [];
    for (const piece of message.content)
      if (piece?.type === 'text' && typeof piece.text === 'string') pieces.push(piece.text);
    return pieces;
  }
  if (typeof message.content === 'string') return [message.content];
  return [];
}

/** Flatten an OpenAI messages array into one prompt string. */
export function messagesToPrompt(messages: any[]): string {
  const parts: string[] = [];
  for (const message of messages) {
    if (!message || typeof message !== 'object') continue;
    parts.push(...messagePieces(message));
  }
  return parts.join('\n\n');
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendError(res: ServerResponse, error: Error): void {
  if (res.headersSent) {
    res.end(`data: ${JSON.stringify({ error: { message: error.message } })}\n\ndata: [DONE]\n\n`);
    return;
  }
  res.writeHead(HTTP_INTERNAL_ERROR, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error: { message: error.message, type: 'server_error' } }));
}
