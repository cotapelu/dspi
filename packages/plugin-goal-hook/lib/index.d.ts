/**
 * @dspi/plugin-goal-hook — Cordis plugin chuẩn DSH
 *
 * Lắng nghe `turn/end` và đề xuất một lượt tiếp theo bằng cách phát event
 * `goal-hook/continue` mang một chuỗi văn bản duy nhất (`text`). UI của
 * dspi là người nhận event và quyết định cách trình bày: hiện tại nó gửi
 * `text` qua `handleSubmit` y như người dùng nhập từ ô input và ấn Enter —
 * có dòng `You`, rồi tới lượt stream bình thường. Việc render thuộc consumer,
 * nên plugin không tự vẽ gì.
 *
 * Plugin chỉ đóng vai trò *policy*: quyết định khi nào nên chạy tiếp, chờ
 * bao lâu, và gửi gì. Việc chạy lượt tiếp theo thuộc về consumer của event,
 * nhờ vậy toàn bộ đường render sẵn có được dùng lại và một lượt chỉ hiển thị
 * đúng một lần.
 *
 * Toàn bộ hành vi của plugin nằm trong file này — app không cần biết gì về
 * goal hook ngoài việc cầu nối `goal-hook/continue` sang `handleSubmit`.
 *
 * Event phải emit từ `ctx.root` chứ không phải ctx của plugin — xem chú thích
 * tại chỗ emit, vì Cordis giữ listener table theo từng context.
 *
 * @module @dspi/plugin-goal-hook
 */
import type { Context } from '@deepseek-ai/cordis';
/** Stable loader identity. */
export declare const name = "goal-hook";
/**
 * Services this plugin needs. `commands` lets it register its own `/gndsp`
 * through DSH's registry, so the app's command pipeline dispatches it exactly
 * like any built-in — no per-plugin code in the app.
 */
export declare const inject: readonly ['commands'];
/** Default settle time after the agent reaches idle, before a round is proposed. */
export declare const DEFAULT_CONTINUE_DELAY_MS = 45000;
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
    /** Whether the hook is mounted at all. Off means no `/gndsp`, no listener. */
    enabled?: boolean;
    /**
     * Whether auto-continue starts armed. **Off by default**: a hook that drives
     * turns the moment it loads would pre-empt the user's decision about when
     * work should continue, so `/gndsp` is what turns it on. Set true only for a
     * deployment that wants continuation from the very first turn.
     */
    armed?: boolean;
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
     * How long the agent must stay idle before the next round is proposed. A turn
     * that ends and immediately starts another (`followup` during the same step)
     * resets this countdown rather than stacking on top of it.
     */
    continueDelayMs?: number;
    /**
     * Nội dung gửi cho model (giống như người dùng nhập vào ô input).
     * Có thể dùng `${turn}` và `${reason}`. Mặc định là câu agent tự cải thiện.
     */
    text?: string;
}
export declare function apply(ctx: Context, config?: GoalHookConfig): void;
//# sourceMappingURL=index.d.ts.map