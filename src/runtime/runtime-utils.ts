/**
 * Runtime Utilities — shared utilities extracted from Runtime class.
 * Re-exported from runtime.ts for backward compatibility.
 */

import type { SessionEvent } from '@deepseek-ai/dsh-session';
import type { ImageMediaType } from '@deepseek-ai/dsh-attachment';
import type { AuthPromptState } from './runtime.ts';
import type { ContentBlock } from '@deepseek-ai/dsh-llm';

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
    (record) => record.type === 'chunk' && record.chunk.type === 'finish',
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
  type: T,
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
  const meta = event.data.meta === undefined ? undefined : event.data.meta;
  return {
    method: 'tool_execution_end',
    params: {
      toolCallId: callId,
      result: { content: event.data.message.content, isError, meta },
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
  isFirstCall: boolean,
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
  options?: { isFirstCall?: boolean },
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
};

/** Routes that seat a public placeholder credential without prompting. */
export const FREE_LOGIN_REFS: Record<string, string> = {
  'ofm-kilo': 'OFM_KILO_API_KEY_ENV',
  'ofm-opencode': 'OFM_OPENCODE_SDK_API_KEY',
};

/** What the login surface renders for one authorization question: the seam's
 * wording trimmed of its trailing colon, titled with the provider's name, and
 * — for the Codex method select — relabelled in the human's terms. */
export function authPromptDisplay(
  params: Record<string, unknown>,
  providerLabel: string,
): Record<string, unknown> {
  const message =
    typeof params.message === 'string' ? params.message.replace(/:\s*$/, '') : 'Login';
  const codexMethod = params.kind === 'select' && message === 'Select OpenAI Codex login method';
  if (!codexMethod) return { ...params, message, providerLabel };
  return {
    ...params,
    providerLabel,
    message: 'How would you like to log in to Codex?',
    options: codexMethodOptions(params.options as { id: string; label: string }[]),
  };
}

/** The Codex method select, relabelled from the seam's ids to the human's terms. */
export function codexMethodOptions(options: readonly { id: string; label: string }[]) {
  const relabels: Record<string, [string, string]> = {
    browser: ['Open a browser', 'Log in on this computer'],
    device_code: ['Use a device code', 'Log in from another device'],
  };
  return options.map((opt) => {
    const [label, description] = relabels[opt.id] ?? [opt.label, opt.label];
    return { id: opt.id, label, description };
  });
}

/** Whether a probe chunk carries model output (answer text or reasoning). */
export function isProbeDelta(chunk: { type: string; text?: string }): boolean {
  return chunk.type === 'text-delta' || chunk.type === 'reasoning-delta';
}

/** Record a chosen select answer, so a step back replays it. */
export function rememberSelection(state: AuthPromptState, answer: string): void {
  state.selections.push(answer);
  state.cursor++;
}
