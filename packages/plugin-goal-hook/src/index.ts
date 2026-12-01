/**
 * @lazydsh/plugin-goal-hook — Cordis plugin chuẩn DSH
 *
 * Lắng nghe `turn/end` và inject một tin nhắn hệ thống vào session log.
 * TUI render trực tiếp từ session log — xem nhánh `user/message` trong
 * `interactive-mode/ui-streaming.ts`.
 *
 * Pattern theo `@deepseek-ai/dsh-agent-instructions`:
 * - named exports (`name`, `apply`) — cordis plugin object.
 * - `declare module` augmentation để khai báo một `MessageSourceMap` kind mới
 *   — tin nhắn synthetic phân biệt với tin nhắn người dùng thật
 *   (`source.kind === "user"`).
 * - `session.append('user/message', …, { surfaceOp: 'append' })` là đường
 *   inject của chính agent loop (`dsh-agent-loop/src/agent.ts`), không dùng
 *   `agent.followup()` vì followup/steer/inject chỉ xếp inbox cho lượt sau.
 * - reentrancy: append phải hoãn ra microtask (`Promise.resolve().then`) vì
 *   `turn/end` phát trong lúc session log đang append. Xem
 *   `SessionTitleService.defer()` trong `@deepseek-ai/dsh-session-title`.
 *
 * @module @lazydsh/plugin-goal-hook
 */

import type { Context } from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-agent';
import type { SessionEvent } from '@deepseek-ai/dsh-session';
import { boundContextSummary, createUserMessage } from '@deepseek-ai/dsh-llm/message';

/** Stable loader identity. */
export const name = 'goal-hook';

export interface GoalHookConfig {
  enabled?: boolean;
  logTurnEnd?: boolean;
}

/**
 * Source identity for messages this plugin injects. Merge-extensible sum type:
 * the TUI renders every `user/message` whose `source.kind !== "user"` as a
 * system notice, so any future plugin gets live timeline rendering for free.
 */
/**
 * Source identity for messages this plugin injects.
 *
 * `kind` answers *who produced this*; `form` answers *what kind of thing it
 * is*. `form: 'notice'` is the harness's semantic for "a one-off account of
 * something that just happened" — exactly a turn-end hook. It requires a
 * one-line `summary`, which is what a consumer renders without expanding the
 * row. The other forms (`instructions`, `catalog`, `snapshot`) are context
 * payloads the model reads, not transcript notices.
 */
export interface GoalHookMessageSource {
  kind: 'goal-hook';
  form: 'notice';
  summary: string;
}

declare module '@deepseek-ai/dsh-llm/message' {
  interface MessageSourceMap {
    'goal-hook': GoalHookMessageSource;
  }
}

export function apply(ctx: Context, config: GoalHookConfig = {}): void {
  const enabled = config.enabled ?? true;
  const logTurnEnd = config.logTurnEnd ?? true;
  if (!enabled) return;

  ctx.on('session/event', (session, event: SessionEvent) => {
    if (event.type !== 'turn/end') return;
    if (!logTurnEnd) return;

    const turn = event.data.turn;
    const reason = JSON.stringify(event.data.reason);
    const summary = `Turn ${turn} ended: ${reason}`;
    const source: GoalHookMessageSource = {
      kind: 'goal-hook',
      form: 'notice',
      summary: boundContextSummary(summary),
    };

    // Session log append cannot reenter the publish in progress: `turn/end`
    // fires during `Session.commit`, so defer the write to a microtask — the
    // same deferral `SessionTitleService.defer()` uses.
    //
    // `session.append('user/message', …, { surfaceOp: 'append' })` is the
    // agent-loop's own injection path (`agent.ts`), not `agent.followup()`:
    // followup/steer/inject all park the message in the inbox for a later
    // turn instead of committing it to the log.
    void Promise.resolve().then(() => {
      try {
        session.append(
          'user/message',
          createUserMessage({
            content: [{ type: 'text', text: summary }],
            source,
          }),
          { surfaceOp: 'append' },
        );
      } catch (error) {
        ctx.logger.warn(`goal-hook: turn/end append failed: ${String(error)}`);
      }
    });
  });
}
