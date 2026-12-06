/**
 * @lazydsh/plugin-goal-hook — Cordis plugin chuẩn DSH
 *
 * Lắng nghe `turn/end` và đề xuất một lượt tiếp theo bằng cách phát event
 * `goal-hook/continue` mang một chuỗi văn bản duy nhất (`text`). UI của
 * lazydsh là người nhận event và quyết định cách trình bày: hiện tại nó gửi
 * `text` qua `handleSubmit` y như người dùng nhập từ ô input và ấn Enter —
 * có dòng `You`, rồi tới lượt stream bình thường. Việc render thuộc consumer,
 * nên plugin không tự vẽ gì.
 *
 * Plugin chỉ đóng vai trò *policy*: quyết định khi nào nên chạy tiếp và gửi
 * gì. Việc chạy lượt tiếp theo thuộc về consumer của event, nhờ vậy toàn bộ
 * đường render sẵn có được dùng lại và một lượt chỉ hiển thị đúng một lần.
 *
 * Event phải emit từ `ctx.root` chứ không phải ctx của plugin — xem chú thích
 * tại chỗ emit, vì Cordis giữ listener table theo từng context.
 *
 * @module @lazydsh/plugin-goal-hook
 */

import type { Context } from '@deepseek-ai/cordis';
import type { SessionEvent } from '@deepseek-ai/dsh-session';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';

/** Stable loader identity. */
export const name = 'goal-hook';

const CANDIDATE_FILES = ['GNDSP.md', 'AUTO-CONTINUE.md'].map((f) => join(cwd(), f));

function readGndsp(): string | undefined {
  for (const file of CANDIDATE_FILES) {
    try {
      const text = readFileSync(file, 'utf8').trim();
      if (text) return text;
    } catch {
      // continue to next candidate file
    }
  }
  return undefined;
}

/** Fallback ngắn gọn khi không tìm thấy file nào. */
const FALLBACK_TEXT = 'Tiếp tục phát triển và cải thiện dự án.';

/** What a consumer of `goal-hook/continue` needs to act on the proposal. */
export interface GoalContinuePayload {
  /** Text to submit as the next user turn. */
  readonly text: string;
}

declare module '@deepseek-ai/cordis' {
  interface Events {
    /**
     * A turn ended and the hook proposes another one carrying `text`. Nothing
     * runs until a consumer acts, which is why cancelling a turn can never be
     * overridden by this plugin.
     * @mode emit
     */
    'goal-hook/continue'(payload: GoalContinuePayload): void;
  }
}

export interface GoalHookConfig {
  enabled?: boolean;
  logTurnEnd?: boolean;
  /**
   * Turn endings this hook may propose a next turn for. A turn only becomes
   * `completed` when the model finished its work, so auto-continue is gated on
   * that by default; `aborted` (Ctrl+C), `error`, `blocked`, `forked`, and
   * `interrupted` all mean something went wrong or someone intervened, and
   * proposing another turn over them would fight that decision.
   */
  continueOn?: readonly string[];
  /**
   * Nội dung gửi cho model (giống như người dùng nhập vào ô input).
   * Có thể dùng `${turn}` và `${reason}`. Mặc định là câu agent tự cải thiện.
   */
  text?: string;
}

/** Expand `${turn}` and `${reason}` in a template, or use it verbatim. */
function renderGoalText(template: string, turn: number, reason: string): string {
  return template.replace(/\$\{turn\}/g, String(turn)).replace(/\$\{reason\}/g, reason);
}

export function apply(ctx: Context, config: GoalHookConfig = {}): void {
  const enabled = config.enabled ?? true;
  const logTurnEnd = config.logTurnEnd ?? true;
  if (!enabled) return;

  // Only endings that mean "the work is done" continue by default.
  const continueOn: ReadonlySet<string> = new Set(config.continueOn ?? ['completed']);
  const template = config.text ?? readGndsp() ?? FALLBACK_TEXT;

  ctx.on('session/event', (session, event: SessionEvent) => {
    if (event.type !== 'turn/end') return;
    if (logTurnEnd) {
      ctx.logger.info(`goal-hook: turn ${event.data.turn} ended (${event.data.reason.kind})`);
    }
    if (!continueOn.has(event.data.reason.kind)) return;

    const turn = event.data.turn;
    const reason = JSON.stringify(event.data.reason);
    const payload: GoalContinuePayload = {
      text: renderGoalText(template, turn, reason),
    };
    // Emit from the ROOT context, not this plugin's own one.
    //
    // Cordis keeps its listener table per context: an event emitted here reaches
    // only listeners registered on this same context. lazydsh subscribes on the
    // Runtime's context, which is a sibling of this plugin's, so a local emit
    // drops the proposal on the floor and the hook appears to do nothing at all.
    // `root` is the common ancestor both inherit from, so a root emit reaches
    // every listener in the app.
    ctx.root.emit('goal-hook/continue', payload);
    ctx.logger.info(`goal-hook: proposed a continuation for session ${session.id}`);
  });
}
