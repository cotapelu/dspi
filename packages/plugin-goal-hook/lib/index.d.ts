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
/** Stable loader identity. */
export declare const name = "goal-hook";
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
export declare function apply(ctx: Context, config?: GoalHookConfig): void;
//# sourceMappingURL=index.d.ts.map