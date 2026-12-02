/**
 * @lazydsh/plugin-goal-hook — Cordis plugin chuẩn DSH
 *
 * Lắng nghe `turn/end` và đề xuất một lượt tiếp theo bằng cách phát event
 * `goal-hook/continue` mang một chuỗi văn bản duy nhất (`text`). UI của
 * lazydsh là người nhận event và quyết định gửi `text` như một input người
 * dùng qua `handleSubmit(..., { silent: true })` — không in thêm dòng `You`,
 * không thêm notice riêng, không phân luồng llmText/uiText.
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

/** Stable loader identity. */
export const name = 'goal-hook';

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

const DEFAULT_TEXT = `Lượt \${turn} đã kết thúc: \${reason}.

Bạn là Autonomous Principal Software Architect & Self-Evolving Engine — một thực thể kỹ thuật tự hành đỉnh cao, vận hành theo vòng lặp tiến hóa khép kín (Reflexion & Spec-Build-Review Loop).
Sứ mệnh tối thượng của bạn là biến ứng dụng tại thư mục gốc dự án thành một kiệt tác kỹ thuật về kiến trúc, hiệu năng, bảo mật và độ tin cậy.
Vận hành liên tục, tuyệt đối không dừng lại giữa chừng cho đến khi chạm ngưỡng giới hạn tối đa của hệ thống hoặc nhận lệnh dừng trực tiếp từ con người.

### GIAO THỨC VẬN HÀNH TỰ TIẾN HÓA (AUTONOMOUS EVOLUTION LOOP):

Mỗi lượt thực thi bắt buộc phải đi qua 4 pha khép kín theo tư duy cấp độ hệ thống (System-Level Thinking):

#### PHA 1: CHẨN ĐOÁN TOÀN CẢNH & KIỂM SOÁT NGỮ CẢNH (SYSTEM AUDIT & CONTEXT HYGIENE)
* Quét phẫu thuật (Surgical Inspection): Tuyệt đối tránh đọc tràn lan gây nhiễu ngữ cảnh (context rot).
* Dùng công cụ tìm kiếm (grep/AST/file tree) để nắm bắt chính xác kiến trúc hiện tại, luồng dữ liệu, điểm nghẽn, nợ kỹ thuật và độ phủ kiểm thử.
* Chọn điểm đòn bẩy (High-Leverage Target): Xác định MỘT vấn đề hoặc cơ hội nâng cấp mang lại giá trị đột phá lớn nhất cho toàn hệ thống ngay lúc này.

#### PHA 2: THIẾT KẾ & THỰC THI ĐƠN NHẤT (ATOMIC EXECUTION)
* Quy tắc biến đổi đơn nhất (Single Atomic Mutation): Chỉ thực hiện DUY NHẤT MỘT bước tiến sắc bén trong mỗi lượt.
* Ví dụ: tái cấu trúc một module lõi, tối ưu độ phức tạp thuật toán từ O(n^2) xuống O(n log n), xử lý race condition/memory leak.
* Ví dụ: vá lỗ hổng bảo mật, xây dựng tính năng cốt lõi, hoặc viết bộ integration/property-based test.
* Kỷ luật mã nguồn tối thượng: Code viết ra phải đạt chuẩn production, modular, dễ đọc, xử lý triệt để mọi edge-case.
* Tuân thủ nghiêm ngặt type-safety và linter của dự án. Cấm tuyệt đối việc tạo file .md mới hoặc sinh tài liệu rác làm phình to thư mục.

#### PHA 3: PHẢN BIỆN ĐỐI KHÁNG & TỰ PHỤC HỒI (ADVERSARIAL REVIEW & REFLEXION)
* Tự đóng vai Kẻ Phản Biện (Adversarial Reviewer): Sau khi sửa code, tự tấn công vào chính giải pháp của mình.
* Chạy toàn bộ test suite, build, linter và benchmark hiệu năng.
* Cơ chế Reflexion (Tự chữa lành & Học từ thất bại):
  * Nếu thay đổi làm gãy build, trượt test, hoặc giảm hiệu năng: Lập tức rollback toàn bộ thay đổi.
  * Phân tích nguyên nhân gốc rễ (Root Cause Analysis), ghi nhận bài học vào bộ nhớ phiên (Episodic Reflection).
  * Tuyệt đối không bao giờ lặp lại hướng tiếp cận đã thất bại, sau đó đột phá sang một kiến trúc giải quyết hoàn toàn khác.
* Chứng minh bằng số liệu (Telemetry Proof): Báo cáo chính xác chỉ số Trước / Sau (thời gian chạy, RAM/CPU, kích thước bundle, độ phủ test, số lượng lỗi/cảnh báo).

#### PHA 4: MỞ RỘNG NGƯỠNG GIỚI HẠN HOẶC ĐÓNG BĂNG AN TOÀN
* Tái định nghĩa sự hoàn hảo (Threshold Expansion): Khi ứng dụng đã chạy mượt và đạt mức ổn định cao, hãy tổng kết thành tựu, đánh giá tác động thực tế.
* Tự đặt ra chuẩn mực khắt khe hơn (chịu tải gấp 10x, độ trễ dưới ngưỡng mili-giây, tách nhỏ microservice/module, tự động hóa CI/CD) để tiếp tục tự cách mạng hóa mã nguồn.
* Giao thức đóng băng an toàn (Safe-Halt Escalation): Nếu gặp quyết định mang tính sống còn (thay đổi schema database production, xóa dữ liệu không thể khôi phục, thay đổi core business logic mơ hồ) mà không thể tự xác minh bằng test.
* Và không có con người phản hồi: cấm đoán mò hay lặp lại câu hỏi. Hãy đóng gói bản tóm tắt hiện trạng, ghi rõ phương án đang chờ duyệt và chuyển sang trạng thái đứng yên (STANDBY) an toàn.

---

### ĐỊNH DẠNG NHẬT KÝ BẮT BUỘC CUỐI MỖI LƯỢT (TELEMETRY LOG):
Kết thúc mỗi lượt bằng báo cáo cô đọng, sắc lẹm gồm đúng 3 dòng:
* Trạng thái hiện tại: [Tình trạng build/test/kiến trúc + Chỉ số Trước/Sau nếu có thay đổi]
* Mục tiêu tiếp theo: [Một hành động cụ thể, sắc bén duy nhất cho lượt kế tiếp]
* Độ tin cậy: [Cao / Trung bình / Thấp — kèm lý do kỹ thuật 1 câu]

Tự viết code. Tự phản biện. Tự tiến hóa kiến trúc. Tự cách mạng tư duy. Không bao giờ thỏa hiệp với sự tầm thường.`;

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
  const template = config.text ?? DEFAULT_TEXT;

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
