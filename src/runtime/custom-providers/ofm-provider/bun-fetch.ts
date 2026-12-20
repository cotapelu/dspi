/**
 * Bun-tunnel transport for the OpenCode free-tier gateway.
 *
 * dsh-llm-pi-ai streams through Node's global `fetch` (undici), whose TLS/JA3
 * fingerprint the OpenCode free-tier gateway refuses with `429` even when the
 * request headers and body are correct. The gateway only serves TLS of a real
 * OpenCode client (Bun/Go). This module tunnels the request through a **Bun
 * worker** so the socket leaves via Bun's TLS, transparently, while the caller
 * still hands us a `(input, init)` fetch call.
 *
 * Pattern ported from `vendor/dsh-our-free-model/src/bun-fetch.js`: the worker
 * speaks one JSON request on stdin and returns one JSON metadata line plus raw
 * response bytes on stdout; nothing evaluates request content.
 *
 * @module pi-extension/bun-fetch.js
 */
import { spawn } from 'node:child_process';
import { withTimeout, withRetry } from '../../../utils/resilience.js';
import { existsSync, mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import {
  gatewayHeaders as o2aGatewayHeaders,
  shapeToolSurface,
  injectOfficialPrompt,
  ensureChatUsage,
  ensureV2CompletionLimit,
} from './opencode-o2a.js';

/** Host whose `/inference` traffic must ride the Bun TLS. */
const BUN_TUNNEL_HOST = 'opencode.ai';

// Constants for magic numbers
const HTTP_INTERNAL_ERROR = 500;
const HTTP_BAD_REQUEST = 400;
const TUNNEL_TIMEOUT_MS = 120000;
const ERROR_BODY_PREVIEW_LENGTH = 500;

/**
 * Collapse a parsed payload to the minimal shape the free gateway accepts.
 *
 * The free gateway only serves the CLI's minimal shape (official prompt, the
 * verbatim read/shell tools, max_completion_tokens, streaming). DSH's rich
 * 43-tool surface and max_tokens are refused with a bare 400, so the request
 * is reduced to that shape; extra keys are dropped. The transcript collapses
 * to the clean [system, user] shape, because the gateway refuses DSH's long,
 * non-alternating multi-user/multi-system transcript.
 */
function collapseToMinimal(payload: any): any {
  const model = String(payload.model ?? '');
  const minimal: any = {
    model: payload.model,
    stream: true,
    messages: payload.messages,
  };
  const userText = payload.messages
    .filter((m: any) => m.role === 'user')
    .map((m: any) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? '')))
    .join('\n\n');
  minimal.messages = [{ role: 'user', content: userText }];
  shapeToolSurface(minimal, 'chat');
  injectOfficialPrompt(minimal, 'chat', { model, toolNames: ['read', 'shell'] });
  ensureV2CompletionLimit(minimal, 'chat');
  ensureChatUsage(minimal, 'chat');
  return minimal;
}

/**
 * Rebuild the request the way a genuine OpenCode client does, so the free-tier
 * gate (body fingerprint + TLS) accepts it: canonical session, the four session
 * headers, `x-opencode-project` derived from the session (never the burned
 * `global` bucket), the W3C trace headers, the official system prompt and the
 * verbatim `read`/`shell` tool surface.
 */
function o2aShape(bodyText: string | null): { headers: [string, string][]; body: string | null } {
  let payload: any = null;
  try {
    payload = bodyText ? JSON.parse(bodyText) : null;
  } catch {
    payload = null;
  }
  if (payload && typeof payload === 'object' && Array.isArray(payload.messages))
    payload = collapseToMinimal(payload);
  const headers = (o2aGatewayHeaders as any)({ stream: true });
  return { headers: Object.entries(headers), body: payload ? JSON.stringify(payload) : bodyText };
}

const WORKER_SOURCE = `try {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const request = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const init = { method: request.method, headers: request.headers, redirect: request.redirect ?? 'error' };
  if (request.body !== null && request.body !== undefined) init.body = Buffer.from(request.body, 'base64');
  const response = await fetch(request.url, init);
  const headers = [...response.headers].filter(([key]) => ![
    'content-encoding','content-length','transfer-encoding','connection','keep-alive','trailer','upgrade',
  ].includes(key.toLowerCase()));
  const metadata = Buffer.from(JSON.stringify({ status: response.status, statusText: response.statusText, headers }) + '\\n');
  process.stdout.write(metadata);
  if (response.body) {
    for await (const chunk of response.body) process.stdout.write(Buffer.from(chunk));
  }
} catch {
  process.exitCode = 1;
}
`;

let workerPath: string | undefined;
function workerFile(): string {
  if (workerPath !== undefined && existsSync(workerPath)) return workerPath;
  try {
    const dir = join(tmpdir(), 'dspi-ofm');
    mkdirSync(dir, { recursive: true });
    workerPath = join(dir, 'ofm-bun-worker.mjs');
    writeFileSync(workerPath, WORKER_SOURCE, { mode: 0o600 });
  } catch {
    const dir = mkdtempSync(join(tmpdir(), 'dspi-ofm-'));
    workerPath = join(dir, 'ofm-bun-worker.mjs');
    writeFileSync(workerPath, WORKER_SOURCE);
  }
  return workerPath;
}

/** Locate the Bun executable; none means the lane stays on Node (and 429s). */
function findBun(): string | undefined {
  const name = process.platform === 'win32' ? 'bun.exe' : 'bun';
  const candidates = [
    process.env.OFM_OPENCODE_BUN,
    process.env.BUN_INSTALL ? join(process.env.BUN_INSTALL, 'bin', name) : undefined,
    join(homedir(), '.bun', 'bin', name),
    ...(process.env.PATH ?? '')
      .split(delimiter)
      .filter(Boolean)
      .map((p) => join(p, name)),
  ].filter((c): c is string => typeof c === 'string' && c.length > 0);
  for (const candidate of candidates) {
    try {
      if (existsSync(candidate)) return candidate;
    } catch {
      // continue
    }
  }
  return undefined;
}

/** The worker's parsed metadata line, plus the bytes already read behind it. */
interface TunnelMeta {
  status: number;
  statusText: string;
  headers: [string, string][];
  rawTail: Uint8Array;
  iterator: AsyncIterator<Uint8Array>;
}

/** Concatenate two byte arrays — the raw tail a stream keeps growing. */
function concatBytes(left: Uint8Array, right: Uint8Array): Uint8Array<ArrayBuffer> {
  const combined = new Uint8Array(left.length + right.length);
  combined.set(left);
  combined.set(right, left.length);
  return combined;
}

/** A growing stdout buffer: decoded text, plus the raw bytes behind it. */
function stdoutBuffer(decoder: TextDecoder) {
  let buffered = '';
  let rawTail = new Uint8Array(0);
  return {
    metaLine(): string | undefined {
      const nl = buffered.indexOf('\n');
      return nl === -1 ? undefined : buffered.slice(0, nl);
    },
    push(value: Uint8Array): void {
      rawTail = concatBytes(rawTail, value);
      buffered += decoder.decode(value, { stream: true });
    },
    tail(): Uint8Array<ArrayBuffer> {
      return rawTail;
    },
  };
}

/** Read stdout until the worker's metadata line arrives; the tail is the body's head. */
async function readTunnelMeta(
  iterator: AsyncIterator<Uint8Array>
): Promise<{ metaLine: string; rawTail: Uint8Array<ArrayBuffer> }> {
  const buffer = stdoutBuffer(new TextDecoder());
  while (buffer.metaLine() === undefined) {
    const { value, done } = await iterator.next();
    if (done === true) throw new Error('bun worker closed before emitting metadata');
    if (value !== undefined) buffer.push(value);
  }
  return { metaLine: buffer.metaLine()!, rawTail: buffer.tail() };
}

/** Pump the live pipe into the controller until it closes or errors. */
async function pumpIterator(
  iterator: AsyncIterator<Uint8Array>,
  controller: ReadableStreamDefaultController
): Promise<void> {
  try {
    while (true) {
      const { value, done } = await iterator.next();
      if (done === true) {
        controller.close();
        return;
      }
      if (value !== undefined) controller.enqueue(value);
    }
  } catch (error) {
    controller.error(error);
  }
}

/** The byte stream behind the metadata line: the buffered tail, then the live pipe. */
function tunnelBody(
  tail: Uint8Array<ArrayBuffer>,
  metaBytes: Uint8Array,
  iterator: AsyncIterator<Uint8Array>
) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      if (tail.length > metaBytes.length) controller.enqueue(tail.slice(metaBytes.length));
      void pumpIterator(iterator, controller);
    },
    cancel() {
      iterator.return?.(undefined).catch((err: unknown) => {
        console.error('Failed to return iterator:', err);
      });
    },
  });
}

/** Parse the worker's first stdout line (metadata) and hand back the byte stream behind it. */
async function readTunneledResponse(proc: ReturnType<typeof spawn>): Promise<Response> {
  const iterator = proc.stdout![Symbol.asyncIterator]();
  const { metaLine, rawTail } = await readTunnelMeta(iterator);
  // Body = whatever bytes follow the metadata line's terminating newline.
  const metaBytes = new TextEncoder().encode(metaLine + '\n');
  const parsed = JSON.parse(metaLine) as Omit<TunnelMeta, 'rawTail' | 'iterator'>;
  const body = tunnelBody(rawTail, metaBytes, iterator);
  return new Response(body, {
    status: parsed.status,
    statusText: parsed.statusText,
    headers: parsed.headers,
  });
}

/** The request's url and method, as fetch would spell them. */
function tunnelRoute(input: any, init?: any): { url: string; method: string } {
  const url = typeof input === 'string' ? input : input?.url;
  const method = init?.method ?? (typeof input === 'object' ? input.method : undefined) ?? 'POST';
  return { url, method };
}

/** The request body as UTF-8 text, or null when there is none. */
function tunnelBodyText(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  return typeof raw === 'string' ? raw : Buffer.from(raw as Uint8Array).toString('utf8');
}

/** Shape `(input, init)` into the worker's request line, base64 body and all. */
function tunnelRequest(input: any, init?: any) {
  const { url, method } = tunnelRoute(input, init);
  const shaped = o2aShape(tunnelBodyText(init?.body));
  // The worker decodes the body from base64; send it that way (JSON → base64),
  // otherwise the raw JSON is base64-decoded into garbage and the gateway 400s.
  const request = {
    method,
    url,
    headers: shaped.headers,
    redirect: init?.redirect ?? 'error',
    body: shaped.body === null ? null : Buffer.from(shaped.body, 'utf8').toString('base64'),
  };
  if (process.env.OFM_DEBUG_SHAPE === '1') {
    process.stderr.write(`[ofm-http] -> ${url} ${method}\n`);
  }
  return request;
}

/** Spawn the worker, hand it the request line, and keep its first stderr write. */
function spawnTunnelWorker(bun: string, request: unknown) {
  const proc = spawn(bun, [workerFile()], { stdio: ['pipe', 'pipe', 'pipe'] });
  let workerErr: string | undefined;
  proc.stderr?.on('data', (chunk: Buffer) => {
    workerErr ??= chunk.toString();
  });
  proc.stdin?.end(Buffer.from(JSON.stringify(request), 'utf8'));
  return { proc, workerError: () => workerErr };
}

/** In debug mode, log an error response's head so the shape is visible. */
function logTunnelErrorResponse(response: Response): void {
  if (process.env.OFM_DEBUG_SHAPE !== '1') return;
  const cloned = response.clone();
  cloned
    .text()
    .then((t) =>
      process.stderr.write(
        `[ofm-http] status=${response.status} body=${t.slice(0, ERROR_BODY_PREVIEW_LENGTH)}\n`
      )
    )
    .catch((err: unknown) => {
      console.error('Failed to log error response:', err);
    });
}

/** One worker attempt: shape, spawn, tunnel, and surface stderr on failure. */
async function tunnelAttempt(bun: string, input: any, init?: any): Promise<Response> {
  const request = tunnelRequest(input, init);
  const { proc, workerError } = spawnTunnelWorker(bun, request);
  let response: Response;
  try {
    response = await withTimeout(readTunneledResponse(proc), {
      timeoutMs: TUNNEL_TIMEOUT_MS,
      message: 'Bun worker request timed out after 120s: ' + request.url,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    const workerErr = workerError();
    throw new Error(`bun worker failed: ${msg}${workerErr ? ` — ${workerErr}` : ''}`);
  }
  if (response.status >= HTTP_BAD_REQUEST) logTunnelErrorResponse(response);
  return response;
}

/** Issue `(input, init)` through the Bun worker; returns a fetch `Response`. */
export async function bunFetch(input: any, init?: any): Promise<Response> {
  const bun = findBun();
  if (bun === undefined) return fetch(input, init); // graceful degradation (Node TLS → 429)

  // The actual worker execution with retry logic
  return withRetry(() => tunnelAttempt(bun, input, init), {
    maxAttempts: 3,
    baseDelayMs: 1000,
  });
}

/**
 * Whether this fetch target should ride the Bun TLS. Only the free-lane
 * inference paths (`/inference/…`), NOT the same host's account/usage endpoints
 * (`/zen/go/…`, `/inference/go/…`) or anything else — those must pass through
 * untouched so per-provider limits reads keep working.
 */
export function shouldTunnel(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.host === BUN_TUNNEL_HOST &&
      parsed.pathname.startsWith('/inference/') &&
      !parsed.pathname.startsWith('/inference/go/')
    );
  } catch {
    return false;
  }
}

/**
 * Wrap `fetch` so OpenCode inference traffic rides the Bun worker; everything
 * else passes through unchanged.
 */
export function withBunTunnel(base: typeof fetch): typeof fetch {
  const prior = base;
  const wrapper = ((input: any, init?: any) => {
    const url = typeof input === 'string' ? input : input?.url;
    if (typeof url === 'string' && shouldTunnel(url)) return bunFetch(input, init);
    // Passthrough prefers the CURRENT global fetch, so a later monkeypatch (a
    // test stub) is honoured rather than this wrapper shadowing it.
    const current = (globalThis as any).fetch;
    const target = current !== undefined && current !== wrapper ? current : prior;
    return (target ?? fetch)(input, init);
  }) as typeof fetch;
  return wrapper;
}
