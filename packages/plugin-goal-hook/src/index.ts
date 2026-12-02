/**
 * @lazydsh/plugin-goal-hook — Cordis plugin chuẩn DSH
 *
 * Lắng nghe `turn/end` và đề xuất một lượt tiếp theo. Plugin chỉ đóng vai
 * *policy*: nó quyết định **khi nào** nên chạy tiếp, **gửi gì** cho model và
 * **hiện gì** trên UI — rồi phát một event. Việc chạy lượt tiếp theo thuộc
 * về người tiêu thùng event (UI của lazydsh), nhờ vậy toàn bộ đường render
 * sẵn có được dùng lại và một lượt chỉ hiển thị đúng một lần.
 *
 *  - 'llm+ui' (mặc định): một câu cho model (`llmText`) và một câu khác cho
 *    người dùng (`uiText`) — hai nội dung hoàn toàn độc lập.
 *  - 'llm-only': chỉ gửi cho model, không thêm row nào trên transcript.
 *  - 'ui-only': chỉ thông báo cho người dùng, model không thấy gì.
 *
 * Event `goal-hook/continue` là hợp đồng với consumer; payload của nó
 * (`GoalContinuePayload`) mang đủ 3 dữ kiện trên để consumer tự quyết định
 * vẽ gì. Pattern declare-event theo `@deepseek-ai/dsh-goal`; lưu ý event phải
 * emit từ `ctx.root` chứ không phải ctx của plugin — xem chú thích tại chỗ
 * emit, vì Cordis giữ listener table theo từng context.
 *
 * @module @lazydsh/plugin-goal-hook
 */

import type { Context } from '@deepseek-ai/cordis';
import type { SessionEvent } from '@deepseek-ai/dsh-session';

/** Stable loader identity. */
export const name = 'goal-hook';

/** What a consumer of `goal-hook/continue` needs to act on the proposal. */
export interface GoalContinuePayload {
  /** Channel this proposal was shaped for. */
  readonly mode: GoalHookMode;
  /** Model-facing text; enters the next turn's context window. */
  readonly llmText: string;
  /** Human-facing one-liner; the UI renders it as a notice row. */
  readonly uiText: string;
}

export type GoalHookMode = 'llm+ui' | 'llm-only' | 'ui-only';

declare module '@deepseek-ai/cordis' {
  interface Events {
    /**
     * A turn ended and the hook proposes another one. Consumers render
     * `uiText` and/or submit `llmText` according to `mode`; nothing runs
     * until a consumer acts, which is why cancelling a turn can never be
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
  /** Kênh đề xuất mặc định. */
  mode?: GoalHookMode;
  /**
   * Nội dung gửi cho model (model-visible).
   * Có thể dùng `${turn}` và `${reason}`. Mặc định là câu agent tự cải thiện.
   */
  llmText?: string;
  /**
   * Nội dung notice hiển thị trên transcript UI.
   * Có thể dùng `${turn}` và `${reason}`. Mặc định bằng `llmText`.
   */
  uiText?: string;
}

const DEFAULT_LLM_TEXT =
  "TURN ${turn} ENDED: ${reason}. You are an autonomous self-improving agent. Your directive: run continuously and do NOT stop until the objective is fully achieved and the benchmark metric reaches its target. At every turn: (1) Assess the previous turn's results against your target metric; (2) If the target is NOT met, plan ONE concrete next experiment or fix, execute it immediately, and report the new metric value; (3) If the target IS met, summarize the final achievement and stop. Never repeat a failed approach unchanged—iterate or pivot. Always log: current metric, next target, and confidence. Be concise but relentless.";

/** Expand `${turn}` and `${reason}` in a template, or use it verbatim. */
function renderGoalText(template: string, turn: number, reason: string): string {
  return template.replace(/\$\{turn\}/g, String(turn)).replace(/\$\{reason\}/g, reason);
}

export function apply(ctx: Context, config: GoalHookConfig = {}): void {
  const enabled = config.enabled ?? true;
  const logTurnEnd = config.logTurnEnd ?? true;
  const mode = config.mode ?? 'llm+ui';
  if (!enabled) return;

  // Only endings that mean "the work is done" continue by default.
  const continueOn: ReadonlySet<string> = new Set(config.continueOn ?? ['completed']);
  const llmTemplate = config.llmText ?? DEFAULT_LLM_TEXT;
  const uiTemplate = config.uiText ?? llmTemplate;

  ctx.on('session/event', (session, event: SessionEvent) => {
    if (event.type !== 'turn/end') return;
    if (logTurnEnd) {
      ctx.logger.info(`goal-hook: turn ${event.data.turn} ended (${event.data.reason.kind})`);
    }
    if (!continueOn.has(event.data.reason.kind)) return;

    const turn = event.data.turn;
    const reason = JSON.stringify(event.data.reason);
    const payload: GoalContinuePayload = {
      mode,
      llmText: renderGoalText(llmTemplate, turn, reason),
      uiText: renderGoalText(uiTemplate, turn, reason),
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
    ctx.logger.info(`goal-hook: proposed a ${mode} continuation for session ${session.id}`);
  });
}
