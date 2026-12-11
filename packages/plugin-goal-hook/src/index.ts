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
import type { SessionEvent } from '@deepseek-ai/dsh-session';
// Side-effect import: dsh-commands augments cordis' `Context` with `commands`,
// which is what types the registry this plugin registers into.
import type {} from '@deepseek-ai/dsh-commands';
import { CommandDefinitionId } from '@deepseek-ai/dsh-commands/brand';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';

/** Stable loader identity. */
export const name = 'goal-hook';

/**
 * Services this plugin needs. `commands` lets it register its own `/gndsp`
 * through DSH's registry, so the app's command pipeline dispatches it exactly
 * like any built-in — no per-plugin code in the app.
 */
export const inject = ['commands'] as const;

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

/** Default settle time after the agent reaches idle, before a round is proposed. */
export const DEFAULT_CONTINUE_DELAY_MS = 45_000;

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

/** Expand `${turn}` and `${reason}` in a template, or use it verbatim. */
function renderGoalText(template: string, turn: number, reason: string): string {
  return template.replace(/\$\{turn\}/g, String(turn)).replace(/\$\{reason\}/g, reason);
}

/** Endings DSH records for a turn when the model finished its work. */
const DEFAULT_CONTINUE_ON: readonly string[] = ['completed'];

export function apply(ctx: Context, config: GoalHookConfig = {}): void {
  const enabled = config.enabled ?? true;
  const logTurnEnd = config.logTurnEnd ?? true;
  const continueOn: ReadonlySet<string> = new Set(config.continueOn ?? DEFAULT_CONTINUE_ON);
  const delayMs = config.continueDelayMs ?? DEFAULT_CONTINUE_DELAY_MS;
  const template = config.text ?? readGndsp() ?? FALLBACK_TEXT;
  if (!enabled) return;

  /**
   * Process-local arm switch. Starts disarmed unless `config.armed` opts in:
   * a hook that quietly drives turns the moment it loads would pre-empt the
   * user's decision about when work continues, so `/gndsp` is what turns it
   * on. The app never gates on this — the plugin simply stops proposing, so no
   * duplicated "enabled" exists on either side of the seam.
   */
  let armed: boolean = config.armed ?? false;
  let pending: NodeJS.Timeout | undefined;

  /** Drop any countdown in flight, so only the latest idle signal is counted. */
  const cancelPending = (): void => {
    if (pending !== undefined) {
      clearTimeout(pending);
      pending = undefined;
    }
  };

  /**
   * Propose a continuation after `delayMs` of idle. Called on a `turn/end` the
   * hook accepts, and directly by `/gndsp` when the agent is already idle (no
   * `turn/end` is pending then, so waiting for one would never fire).
   */
  const propose = (text: string): void => {
    cancelPending();
    pending = setTimeout(() => {
      pending = undefined;
      if (!armed) return;
      ctx.root.emit('goal-hook/continue', { text });
      ctx.logger.info('goal-hook: proposed a continuation');
    }, delayMs);
  };

  ctx.effect(
    () =>
      ctx.commands.register({
        definitionId: CommandDefinitionId('@dspi/plugin-goal-hook'),
        name: 'gndsp',
        description: 'Toggle goal auto-continue on/off',
        input: { hint: '[on|off]' },
        handler: ({ agent, rawInput }) => {
          const argument = rawInput.trim().toLowerCase();
          const next = argument === 'on' ? true : argument === 'off' ? false : !armed;
          armed = next;
          cancelPending();
          if (next) {
            // Arming a goal on an idle agent must start the countdown now:
            // nothing is going to emit `turn/end` until a turn actually runs.
            if (agent.status === 'idle') propose(renderGoalText(template, 0, 'manual'));
          }
          return {
            kind: 'success',
            text: next
              ? `Goal hook ● on${agent.status === 'idle' ? ` · continues in ${Math.round(delayMs / 1000)}s` : ''}`
              : 'Goal hook ○ off',
          };
        },
      }),
    'dspi-plugin-goal-hook: gndsp',
  );

  ctx.on('session/event', (_session, event: SessionEvent) => {
    if (event.type !== 'turn/end') return;
    if (logTurnEnd) {
      ctx.logger.info(`goal-hook: turn ${event.data.turn} ended (${event.data.reason.kind})`);
    }
    if (!armed) return;
    if (!continueOn.has(event.data.reason.kind)) return;
    // A turn that just ended is by definition an idle agent, so the countdown
    // starts from here with no extra status check.
    propose(renderGoalText(template, event.data.turn, JSON.stringify(event.data.reason)));
  });

  // A pending countdown must not outlive the plugin.
  ctx.effect(() => () => cancelPending(), 'dspi-plugin-goal-hook: timer');
}
