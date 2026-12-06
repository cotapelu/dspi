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
/** Stable loader identity. */
export declare const name = "goal-hook";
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
export declare function apply(ctx: Context, config?: GoalHookConfig): void;
//# sourceMappingURL=index.d.ts.map