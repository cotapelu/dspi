/**
 * Runtime Utilities — shared utilities extracted from Runtime class.
 * Re-exported from runtime.ts for backward compatibility.
 */

import type { SessionEvent } from '@deepseek-ai/dsh-session';
import type { ImageMediaType } from '@deepseek-ai/dsh-attachment';
import type { ContentBlock, TokenUsage } from '@deepseek-ai/dsh-llm';
import { KILO_PROVIDER_ID, KILO_API_KEY_ENV } from './custom-providers/kilo-config.js';

/** Parse tool arguments from a raw JSON string. */
export function parseArguments(raw: unknown): Record<string, unknown> {
  if (typeof raw !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** The image media type for a path by extension, or undefined when not an image. */
const IMAGE_MEDIA_TYPES: Record<string, ImageMediaType> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

/** The image media type for a path by extension, or undefined when not an image. */
export function imageMediaType(path: string): ImageMediaType | undefined {
  return IMAGE_MEDIA_TYPES[path.split('.').at(-1)?.toLowerCase() ?? ''];
}

/** The last failure in an assistant attempt event, if any. */
export function latestFailure(event: SessionEvent) {
  if (event.type !== 'assistant/attempt') return;
  const finish = event.data.stream.findLast(
    (record) => record.type === 'chunk' && record.chunk.type === 'finish'
  );
  if (
    finish?.type === 'chunk' &&
    finish.chunk.type === 'finish' &&
    finish.chunk.reason.kind === 'error'
  )
    return finish.chunk.reason.failure;
}

/** The last event of a kind in a turn's log, if the turn produced one. */
export function lastEventOf<T extends SessionEvent['type']>(
  events: readonly SessionEvent[],
  type: T
): Extract<SessionEvent, { type: T }> | undefined {
  return events.findLast((event) => event.type === type) as
    | Extract<SessionEvent, { type: T }>
    | undefined;
}

/** The tool/result fold: content, failure state, and the presenter's meta. */
export function toolResultEvent(event: SessionEvent & { type: 'tool/result' }): {
  method: string;
  params: {
    toolCallId: string;
    result: { content: readonly ContentBlock[]; isError: boolean; meta?: unknown };
    isError: boolean;
  };
} {
  const callId = String(event.data.message.toolCallId);
  const isError = event.data.message.isError === true;
  return {
    method: 'tool_execution_end',
    params: {
      toolCallId: callId,
      result: {
        content: event.data.message.content,
        isError,
        ...(event.data.meta === undefined ? {} : { meta: event.data.meta }),
      },
      isError,
    },
  };
}

type ToolCallStartParams =
  | { toolName: string; toolCallId: string; args: Record<string, unknown> }
  | { toolCallId: string; partialResult: { args: Record<string, unknown> } };

type ToolEventParams =
  | ToolCallStartParams
  | {
      toolCallId: string;
      result: { content: readonly ContentBlock[]; isError: boolean; meta?: unknown };
      isError: boolean;
    };

function toolCallStartEvent(
  event: SessionEvent & { type: 'tool/call' },
  isFirstCall: boolean
): { method: string; params: ToolCallStartParams } {
  const callId = String(event.data.callId);
  const args = parseArguments(event.data.arguments);
  return isFirstCall
    ? {
        method: 'tool_execution_start',
        params: { toolName: event.data.name, toolCallId: callId, args },
      }
    : { method: 'tool_execution_update', params: { toolCallId: callId, partialResult: { args } } };
}

/** Convert a session event to a folded tool event for the UI. */
export function toolEventFromSessionEvent(
  event: SessionEvent,
  options?: { isFirstCall?: boolean }
): { method: string; params: ToolEventParams } | undefined {
  if (event.type === 'tool/call') {
    return toolCallStartEvent(event, options?.isFirstCall ?? false);
  }
  if (event.type === 'tool/result') return toolResultEvent(event);
  return undefined;
}

/** The flow's login methods, relabelled from the seam's ids to the human's terms. */
export function authMethodOptions(methods: readonly { id: string; label: string }[]) {
  return methods.map((entry) => ({
    ...entry,
    label:
      entry.id === 'oauth'
        ? 'Log in with your account'
        : entry.id === 'api-key'
          ? 'Use an API key'
          : entry.label,
    description: entry.label,
  }));
}

/** Routes that prompt for an API key: the credential ref and its prompt text. */
export const KEYED_LOGIN_REFS: Record<string, { ref: string; message: string }> = {
  'deepseek-official': { ref: 'DEEPSEEK_API_KEY', message: 'DeepSeek API key' },
  [KILO_PROVIDER_ID]: { ref: KILO_API_KEY_ENV, message: 'Kilo API key' },
};

/** Routes that seat a public placeholder credential without prompting. */
export const FREE_LOGIN_REFS: Record<string, string> = {
  'ofm-kilo': 'OFM_KILO_API_KEY_ENV',
  'ofm-opencode': 'OFM_OPENCODE_SDK_API_KEY',
};

/** Whether a probe chunk carries model output (answer text or reasoning). */
export function isProbeDelta(chunk: { type: string; text?: string }): boolean {
  return chunk.type === 'text-delta' || chunk.type === 'reasoning-delta';
}

/** The mutable state the auth prompt adapter shares with its attempt loop. */
export interface AuthPromptState {
  /** Answers already chosen at selects, so a step back replays them. */
  selections: string[];
  /** How many replay answers this attempt already handed out. */
  cursor: number;
  /** Set when a decline unwound one selection (a step back, not an exit). */
  goingBack: boolean;
}

/** One rendered question through the login surface. */
export type AuthPrompt = (
  params: Record<string, unknown>,
  promptSignal?: AbortSignal
) => Promise<string>;

/** Record a chosen select answer, so a step back replays it. */
export function rememberSelection(state: AuthPromptState, answer: string): void {
  state.selections.push(answer);
  state.cursor++;
}

/** The accumulated state of one one-token probe request. */
export interface ProbeState {
  firstToken?: number;
  latest?: TokenUsage;
  failure?: { code: string; status?: number; message: string };
  finished: boolean;
  finishedAt?: number;
}

/**
 * Run `task` over `items` with at most `limit` in flight.
 *
 * `Promise.all` over every saved session opened every log at once; a bounded
 * pool keeps the same result with a predictable I/O footprint. A failing item
 * is recorded and the rest still run to completion — rejecting on the first
 * failure would abandon the queue and leave the remaining sessions without a
 * count. The collected failures are thrown as one AggregateError afterwards,
 * so a caller that handles per-item errors itself never sees a rejection.
 */
export async function mapWithConcurrency<T>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<void>
): Promise<void> {
  // A non-positive limit used to spawn zero workers and silently process
  // nothing. Clamp to 1 so the exported helper always makes progress; the
  // only caller passes a positive constant, this guards future ones.
  const failures = await runBoundedPool(items, Math.max(1, Math.floor(limit)), task);
  if (failures.length > 0)
    throw new AggregateError(
      failures,
      `mapWithConcurrency: ${failures.length} of ${items.length} items failed`
    );
}

/**
 * Run `task` over `items` with at most `limit` in flight, collecting (not
 * throwing) failures so every item still completes. Sequential below the
 * limit, worker-pool above it — the pool shares a cursor instead of slicing,
 * so a fast item cannot leave a worker idle while another lags.
 */
async function runBoundedPool<T>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<void>
): Promise<unknown[]> {
  const failures: unknown[] = [];
  const run = async (item: T): Promise<void> => {
    try {
      await task(item);
    } catch (error) {
      failures.push(error);
    }
  };
  if (items.length <= limit) {
    for (const item of items) await run(item);
    return failures;
  }
  await drainWithWorkers(items, Math.min(limit, items.length), run);
  return failures;
}

/** Shared-cursor worker pool: workers pull the next item, not a fixed slice. */
async function drainWithWorkers<T>(
  items: readonly T[],
  workers: number,
  run: (item: T) => Promise<void>
): Promise<void> {
  let cursor = 0;
  const worker = async (): Promise<void> => {
    while (cursor < items.length) await run(items[cursor++]);
  };
  await Promise.all(Array.from({ length: workers }, worker));
}
