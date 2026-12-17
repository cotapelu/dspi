/**
 * The dependency-free half of the lane transport: body-shape sniffing and
 * folding, the idle watchdog, the DSML scrubber, and the error copy.
 *
 * Extracted from `lane.js` so it can be tested without pi's host packages —
 * these are the guards the gateways force on us, and every one of them had a
 * bug report behind it in the plugin this port follows (issue #6 for the
 * mislabelled/non-stream body, #460 for the mute-but-pinging stream, and the
 * DSML leak observed on DeepSeek v4). None of them may depend on a provider.
 *
 * @module pi-extension/transport.js
 */

/** DeepSeek v4 sometimes leaks DSML control markup into visible text. */
const DSML_OPENING = '<｜DSML｜';
const DSML_TAG = /<｜DSML｜[^>]*>/g;

/** Whether a tail could still grow into the opening tag, or is an open one. */
function tailIsPartial(tail: string): boolean {
  return DSML_OPENING.startsWith(tail) || (tail.startsWith(DSML_OPENING) && !tail.includes('>'));
}

/** The scrubber's mutable tail, shared by push and flush. */
type DsmlTail = { held: string };

/** Fold one delta in, holding back a tail that could still grow. */
function dsmlPush(tail: DsmlTail, delta: string): string {
  let text = tail.held + delta;
  tail.held = '';
  const cut = text.lastIndexOf('<');
  if (cut !== -1 && tailIsPartial(text.slice(cut))) {
    tail.held = text.slice(cut);
    text = text.slice(0, cut);
  }
  return text.replace(DSML_TAG, '');
}

/** The end of the stream: release the held tail unless it is still growing. */
function dsmlFlush(tail: DsmlTail): string {
  const out = tail.held;
  tail.held = '';
  if (out === '' || tailIsPartial(out)) return '';
  return out.replace(DSML_TAG, '');
}

/** Scrub `<｜DSML｜…>` from a text stream, holding a tail that could still grow. */
export function createDsmlScrubber() {
  const tail: DsmlTail = { held: '' };
  return {
    push: (delta: string) => dsmlPush(tail, delta),
    flush: () => dsmlFlush(tail),
  };
}

/** Classify the beginning of a body by shape (ported from src/http.js). */
export function sniffBody(text: unknown) {
  const head = text?.toString() ?? '';
  const normalized = head.replace(/^﻿/, '').trimStart();
  if (normalized === '') return 'empty';
  if (
    normalized.startsWith(':') ||
    /^(?:data|event|id|retry)[ \t]*:/m.test(normalized.slice(0, 64))
  )
    return 'sse';
  if (head.startsWith('{') || head.startsWith('[')) return 'json';
  return 'unknown';
}

/** One tool call's wire arguments: a string as-is, anything else JSON-encoded. */
function toolCallArguments(call: any): string {
  if (typeof call?.function?.arguments === 'string') return call.function.arguments;
  return JSON.stringify(call?.function?.arguments ?? call?.arguments ?? {});
}

/** The tool calls a delta frame carries, or `undefined` when there are none. */
function deltaToolCalls(message: any): any[] | undefined {
  if (!Array.isArray(message.tool_calls) || message.tool_calls.length === 0) return undefined;
  return message.tool_calls.map((call: any, position: number) => ({
    index: position,
    id: call?.id,
    type: 'function',
    function: {
      name: call?.function?.name ?? call?.name ?? '',
      arguments: toolCallArguments(call),
    },
  }));
}

/** The reasoning text a delta frame carries, or `undefined` when absent. */
function reasoningText(message: any): string | undefined {
  const value = message.reasoning_content;
  return value !== undefined && value !== null && value !== '' ? value : undefined;
}

/** The role rides the first frame only, and only when the message names one. */
function deltaRole(message: any, index: number): string | undefined {
  return index === 0 && message.role !== undefined ? message.role : undefined;
}

/** The content a delta frame carries, or `undefined` when absent. */
function deltaContent(message: any): string | undefined {
  return typeof message.content === 'string' && message.content !== ''
    ? message.content
    : undefined;
}

/** The delta of one choice: role on the first, then what the message carries. */
function choiceDelta(choice: any, index: number): any {
  const message = choice?.message ?? choice?.delta ?? {};
  const delta: any = {};
  const role = deltaRole(message, index);
  if (role !== undefined) delta.role = role;
  const content = deltaContent(message);
  if (content !== undefined) delta.content = content;
  const reasoning = reasoningText(message);
  if (reasoning !== undefined) delta.reasoning_content = reasoning;
  const toolCalls = deltaToolCalls(message);
  if (toolCalls !== undefined) delta.tool_calls = toolCalls;
  return delta;
}

/** One delta frame for a choice. */
function deltaFrame(
  index: number,
  delta: any,
  document: any,
  frame: (chunk: any) => string,
): string {
  return frame({
    id: document?.id,
    object: 'chat.completion.chunk',
    choices: [{ index, delta, finish_reason: null }],
  });
}

/** The choice's finish frame, with an empty delta. */
function finishFrame(
  index: number,
  finished: any,
  document: any,
  frame: (chunk: any) => string,
): string {
  return frame({
    id: document?.id,
    object: 'chat.completion.chunk',
    choices: [{ index, delta: {}, finish_reason: finished }],
  });
}

/** The frames one choice produces: its delta, then its finish reason. */
function choiceFrames(
  choice: any,
  index: number,
  document: any,
  frame: (chunk: any) => string,
): string[] {
  const delta = choiceDelta(choice, index);
  const frames: string[] = [];
  if (Object.keys(delta).length > 0 || index === 0)
    frames.push(deltaFrame(index, delta, document, frame));
  const finished = choice?.finish_reason;
  if (finished !== undefined && finished !== null)
    frames.push(finishFrame(index, finished, document, frame));
  return frames;
}

/** The trailing usage frame, when the document reports usage. */
function usageFrame(document: any, frame: (chunk: any) => string): string | undefined {
  if (document?.usage === undefined || document?.usage === null) return undefined;
  return frame({
    id: document?.id,
    object: 'chat.completion.chunk',
    choices: [],
    usage: document.usage,
  });
}

/**
 * Fold one complete Chat-Completion document into the SSE frame sequence the
 * OpenAI SDK can read: the SDK reads `choices[].delta` frames, and a gateway
 * that answers a *stream* request with the whole document carries
 * `choices[].message`, which the decoder drops as "no SSE lines".
 */
export function foldToSse(text: string) {
  let document;
  try {
    document = JSON.parse(text);
  } catch {
    return `data: ${text.trim()}\n\ndata: [DONE]\n\n`;
  }
  const frame = (chunk: any) => `data: ${JSON.stringify(chunk)}\n\n`;
  const frames: string[] = [];
  const choices = Array.isArray(document?.choices) ? document.choices : [];
  for (const [index, choice] of choices.entries())
    frames.push(...choiceFrames(choice, index, document, frame));
  const usage = usageFrame(document, frame);
  if (usage !== undefined) frames.push(usage);
  frames.push('data: [DONE]\n\n');
  return frames.join('');
}

/** How many bytes to look at before deciding what the body is (ported from src/http.js). */
export const SNIFF_BYTES = 4096;

/** The abort error shape a cancelled read is rejected with. */
function abortError() {
  return Object.assign(new Error('the request was aborted'), { name: 'AbortError' });
}

/**
 * One head read: the winning chunk, with both racers disarmed afterwards.
 * A pre-aborted signal rejects before the read starts.
 */
async function readHeadChunk(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  signal: AbortSignal | undefined,
  deadline: number,
  timeoutMs: number,
) {
  if (signal?.aborted === true) throw abortError();
  const { halted, clear } = haltedRead(signal, deadline, timeoutMs);
  try {
    return await Promise.race([reader.read(), halted]);
  } finally {
    clear();
  }
}

/** The head deadline's rejection, as one line the caller can reject with. */
function headDeadlineError(timeoutMs: number): Error {
  return new Error(`the gateway sent no bytes before its head deadline (${timeoutMs}ms)`);
}

/**
 * The read that loses the race: the caller's abort, or the head deadline.
 * `clear` disarms both, so no timer or listener outlives the race.
 */
function haltedRead(signal: AbortSignal | undefined, deadline: number, timeoutMs: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  const halted = new Promise<never>((_, reject) => {
    onAbort = () => reject(abortError());
    signal?.addEventListener('abort', onAbort, { once: true });
    const armed = Math.max(0, deadline - Date.now());
    timer = setTimeout(() => reject(headDeadlineError(timeoutMs)), armed);
    timer.unref?.();
  });
  return {
    halted,
    clear: () => {
      clearTimeout(timer);
      if (onAbort) signal?.removeEventListener('abort', onAbort);
    },
  };
}

/**
 * Read only the head of a body — enough to know its shape — without consuming
 * the rest, so a live stream is never buffered to its end before the first
 * token (dsh issue #6). Stops as soon as the head says it is SSE; otherwise the
 * caller finishes the small remainder with `readRemainder`. One deadline spans
 * the whole head and the caller's abort is honoured, so a connection that
 * accepts the request but never sends a byte cannot hang the turn here, before
 * any watchdog exists.
 *
 * Returns the reader that follows the head, the chunks already read, and the
 * decoded head text — the pieces `replayStream` stitches back into one stream.
 */
/** A cancelled read is logged, never rethrown — the cancel is the recovery. */
function logCancel(message: string, err: unknown): void {
  console.error(message, err);
}

/** A fresh head buffer: the decoder, the chunks, and what they add up to. */
function newHeadBuffer() {
  return { decoder: new TextDecoder(), chunks: [] as any[], size: 0, text: '', done: false };
}

/** Fold one chunk into the head buffer: bytes, size, decoded text. */
function foldHeadRow(head: any, row: any): void {
  head.chunks.push(row.value);
  head.size += row.value.byteLength ?? 0;
  head.text += head.decoder.decode(row.value, { stream: true });
}

/** The head loop: read until the limit, the shape says SSE, or the body ends. */
async function readHeadLoop(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  limit: number,
  read: { signal?: AbortSignal; deadline: number; timeoutMs: number },
) {
  const head = newHeadBuffer();
  while (head.size < limit) {
    const row = await readHeadChunk(reader, read.signal, read.deadline, read.timeoutMs);
    if (row.done === true) {
      head.done = true;
      break;
    }
    if (row.value !== undefined) foldHeadRow(head, row);
    if (sniffBody(head.text) === 'sse') break;
  }
  return head;
}

export async function readHead(
  stream: ReadableStream<Uint8Array>,
  limit = SNIFF_BYTES,
  { signal, timeoutMs = 30000 }: { signal?: AbortSignal; timeoutMs?: number } = {},
) {
  const reader = stream.getReader();
  const deadline = Date.now() + timeoutMs;
  let head: Awaited<ReturnType<typeof readHeadLoop>>;
  try {
    head = await readHeadLoop(reader, limit, { signal, deadline, timeoutMs });
  } catch (error) {
    await reader.cancel().catch((err: unknown) => logCancel('Failed to cancel reader:', err));
    throw error;
  }
  return { reader, ...head };
}

/** Replay the buffered head bytes, stopping early when the stream is cancelled. */
function replayChunks(
  head: any,
  controller: ReadableStreamDefaultController,
  cancelled: { value: boolean },
): void {
  try {
    for (const chunk of head.chunks) {
      if (cancelled.value) return;
      controller.enqueue(chunk);
    }
    if (head.done) controller.close();
  } catch (error) {
    controller.error(error);
  }
}

/** One pull from the reader that follows the head. */
async function replayLive(head: any, controller: ReadableStreamDefaultController): Promise<void> {
  if (head.done) {
    controller.close();
    return;
  }
  try {
    const row = await head.reader.read();
    if (row.done) {
      controller.close();
      return;
    }
    if (row.value !== undefined) controller.enqueue(row.value);
  } catch (error) {
    controller.error(error);
  }
}

/**
 * Stitch a head that was already read back onto the reader that follows it, as
 * one byte stream: the buffered head bytes first, then the still-live reader.
 * This is what keeps a mislabelled-SSE turn streaming — only the head spent
 * deciding the shape is replayed; every later byte flows as it arrives.
 */
export function replayStream(head: any) {
  const cancelled = { value: false };
  return new ReadableStream({
    start: (controller) => replayChunks(head, controller, cancelled),
    pull: (controller) => replayLive(head, controller),
    cancel(reason) {
      cancelled.value = true;
      if (!head.done)
        head.reader.cancel(reason).catch((err: unknown) => {
          console.error('Failed to cancel head reader:', err);
        });
    },
  });
}

/** Finish a body that turned out not to be a stream, continuing the head decoder so a character split over the boundary still decodes. */
export async function readRemainder(head: any) {
  let text = head.text;
  try {
    while (head.done !== true) {
      const row = await head.reader.read();
      if (row.done === true) break;
      if (row.value !== undefined) text += head.decoder.decode(row.value, { stream: true });
    }
  } catch (error) {
    await head.reader.cancel().catch((err: unknown) => {
      console.error('Failed to cancel head reader:', err);
    });
    throw error;
  }
  return text + head.decoder.decode();
}

/**
 * The read that loses the race when the stream idles past its deadline: the
 * upstream reader is cancelled and the turn is cut. `clear` disarms the timer.
 */
function idleWatch(reader: ReadableStreamDefaultReader<Uint8Array>, deadline: number, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const idle = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => {
        reader.cancel().catch((err: unknown) => {
          console.error('Failed to cancel reader on idle timeout:', err);
        });
        reject(
          new Error(
            `upstream stream went idle past ${ms}ms without a data frame; the turn was cut`,
          ),
        );
      },
      Math.max(0, deadline - Date.now()),
    );
    timer.unref?.();
  });
  return { idle, clear: () => clearTimeout(timer) };
}

/**
 * Idle watchdog for a response body.
 *
 * One deadline spans the whole body, and only a chunk that carries a `data:`
 * line moves it: a gateway that sends keepalive comment lines every few seconds
 * must not keep a wedged, token-less turn alive (dsh issue #460). Returns the
 * same stream when the watchdog is off, so the caller can pass it straight
 * through.
 */
/** Whether a chunk carries a `data:` frame — the only thing that moves the deadline. */
function carriesDataFrame(value: any, decoder: TextDecoder): boolean {
  return decoder.decode(value, { stream: true }).includes('data:');
}

/** What one watched pull reads: the decoder, controller, clock and window. */
type IdleWatch = {
  decoder: TextDecoder;
  controller: ReadableStreamDefaultController;
  clock: { deadline: number };
  ms: number;
};

/** One pull of the watched stream: a data frame moves the deadline. */
async function pullIdleChunk(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  watch: IdleWatch,
): Promise<void> {
  const { decoder, controller, clock, ms } = watch;
  const { idle, clear } = idleWatch(reader, clock.deadline, ms);
  try {
    const row = await Promise.race([reader.read(), idle]);
    if (row.done === true) {
      controller.close();
      return;
    }
    if (carriesDataFrame(row.value, decoder)) clock.deadline = Date.now() + ms;
    controller.enqueue(row.value);
  } catch (error) {
    controller.error(error);
  } finally {
    clear();
  }
}

export function withIdleTimeout(
  body: ReadableStream<Uint8Array> | null | undefined,
  ms: number,
): ReadableStream<Uint8Array> | null | undefined {
  if (!(ms > 0) || body === null || body === undefined) return body;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const clock = { deadline: Date.now() + ms };
  return new ReadableStream({
    pull: (controller) => pullIdleChunk(reader, { decoder, controller, clock, ms }),
    cancel(reason) {
      reader.cancel(reason).catch((err: unknown) => {
        console.error('Failed to cancel reader:', err);
      });
    },
  });
}

/**
 * The two lanes' failure vocabulary, in words the user can act on. The
 * gateways name their refusals inside the body and pi's error formatting
 * stringifies that body into `errorMessage`; a bare `HTTP 403` tells nobody
 * anything. Order matters: the quota rule must see a 429 before the region
 * rule sees a 403.
 */
const FRIENDLY_RULES: { test: (message: string) => boolean; friendly: string }[] = [
  {
    test: (m) => /FreeTierError/i.test(m),
    friendly:
      'upstream refused the free lane: the client fingerprint no longer matches (the gateway tightened its gate). Update this extension; the lane needs no key, so nothing on your side is wrong.',
  },
  {
    // The upstream's own discriminator stays in the text on purpose: pi-ai reads
    // `FreeUsageLimitError` as a non-retryable account limit, and rewriting it
    // into a bare "429" would put quota walls into the retryable set — the same
    // turn, paid three times, arriving later.
    test: (m) => /FreeUsageLimitError|429|usage limit|rate limit/i.test(m),
    friendly:
      'free quota for this egress is spent (429 FreeUsageLimitError). The lane meters per session/IP; wait for the reset, change egress, or fall back to another lane/model.',
  },
  {
    test: (m) =>
      /RegionError|not available in your country/i.test(m) ||
      (/region/i.test(m) && /403|forbidden/i.test(m)),
    friendly:
      'upstream blocks this model for this egress region (403). Route the request through a proxy (NODE_USE_ENV_PROXY=1 with HTTPS_PROXY) and retry.',
  },
  {
    test: (m) => /HTML error page/i.test(m) || /^\s*<(!doctype|html[\s>])/i.test(m),
    friendly:
      "the gateway's front proxy answered with an HTML error page — usually a WAF or a body-size limit in front of the gateway; if this hit a long conversation, its request size is the likely trigger.",
  },
  {
    test: (m) => /Model is unavailable|ModelError/i.test(m),
    friendly: 'the gateway no longer routes this model id on the free pool; pick another model.',
  },
  {
    test: (m) => /PAID_MODEL_AUTH_REQUIRED/i.test(m),
    friendly:
      'this model is not on the free pool: it needs a Kilo account, so this keyless lane does not serve it; pick a model from the free roster.',
  },
  {
    test: (m) => /INVALID_TOKEN|authentication_required/i.test(m),
    friendly:
      "the gateway refused the request's credentials — this lane is keyless, so this means the request carried a token it should not have; update the extension.",
  },
  {
    test: (m) => /signature rejected|signature mismatch/i.test(m),
    friendly:
      'the gateway rejected the request signature — the request body was modified in transit; if a local proxy plugin is installed, disable it for this lane.',
  },
  {
    test: (m) => /moderation|flagged|filtered/i.test(m),
    friendly:
      "the upstream blocked this request's content (moderation): the free model refused it, which is a terms problem, not a key or transport fault.",
  },
];

/** The first rule the message matches, or `null` when none does. */
export function friendlyMessage(message: string) {
  for (const rule of FRIENDLY_RULES) if (rule.test(message)) return rule.friendly;
  return null;
}

/** One cause node's actionable fact: its code, its first line, or both. */
function causeFact(node: any): string {
  const code = typeof node.code === 'string' && node.code !== '' ? node.code : '';
  const line = typeof node.message === 'string' ? node.message.split('\n')[0].trim() : '';
  if (line === '' && code === '') return '';
  return line === '' || line.includes(code) ? (line === '' ? code : line) : `${line} (${code})`;
}

/**
 * The socket-level fact behind a transport failure, walked off the error's
 * `cause` chain (ported from src/http.js).
 *
 * Node's fetch collapses every DNS, TCP and TLS refusal into `TypeError: fetch
 * failed`; the reason a user could act on — the ENOTFOUND, the ECONNRESET, the
 * certificate alert — lives one or two `cause` links deeper. Walk at most three
 * links, deduplicate, and append so a bare "fetch failed" reads "fetch failed —
 * getaddrinfo ENOTFOUND opencode.ai". Returns '' when the chain names nothing.
 */
export function transportCause(error: unknown) {
  const parts: string[] = [];
  let node: any = error;
  for (let depth = 0; depth < 3 && node?.cause !== undefined; depth += 1) {
    node = node.cause;
    if (node === null || typeof node !== 'object') break;
    const fact = causeFact(node);
    if (fact !== '' && !parts.includes(fact)) parts.push(fact);
  }
  return parts.length > 0 ? ` — ${parts.join('; ')}` : '';
}
