import type {
  Callbacks,
  ApprovalOutcome,
  QuestionResult,
  AskUserQuestionRequest,
  AskUserQuestionAnswer,
} from '../runtime/contract.ts';
import { LoginDialog } from './components/login-dialog.ts';
import { ApprovalPanel } from './approval.ts';
import { QuestionPanel } from './question.ts';
import { openAuthUrl } from './open-url.ts';
import type { UIContext } from './ui-types.ts';

/**
 * Create the runtime callbacks object that DSH will call when it needs human interaction.
 * These callbacks bridge DSH's event system to the TUI panels.
 */
export function createCallbacks(ctx: UIContext): Callbacks {
  return {
    onAuth: async (method: string, params: Record<string, unknown>, signal?: AbortSignal) => {
      if (signal?.aborted) return null;
      if (ctx.decision) throw new Error('Another question is already awaiting an answer.');
      const message = typeof params.message === 'string' ? params.message : 'Login';

      // OAuth notices carry a URL and an optional device code
      if (method === 'dspi/auth-notice') {
        void openAuthUrl(params.url);
        const dialog = new LoginDialog(
          {
            kind: 'notice',
            message,
            ...(typeof params.url === 'string' ? { url: params.url } : {}),
            ...(typeof params.code === 'string' ? { code: params.code } : {}),
          },
          ctx.tui,
        );
        signal?.addEventListener('abort', () => dialog.cancel(), { once: true });
        ctx.showPanel(dialog);
        try {
          return await dialog.whenDone();
        } finally {
          ctx.dismissPanel();
        }
      }

      if (params.kind === 'secret' || params.kind === 'select') {
        const options =
          params.kind === 'select' && Array.isArray(params.options)
            ? (params.options as { id: string; label: string; description?: string }[])
            : undefined;
        if (params.kind === 'select' && (options?.length ?? 0) === 0) return null;
        // The seam names the route it is asking about, so the API-key step is
        // titled per provider with an instruction line rather than showing the
        // flow's generic question as the whole prompt.
        const providerLabel =
          typeof params.providerLabel === 'string' ? params.providerLabel : undefined;
        const titled =
          params.kind === 'secret' && providerLabel !== undefined
            ? {
                title: `${providerLabel} API Key`,
                instruction: 'Paste your API key below.',
              }
            : {};
        const placeholder =
          typeof params.placeholder === 'string' ? { placeholder: params.placeholder } : {};
        const dialog = new LoginDialog(
          {
            kind: params.kind,
            message,
            ...titled,
            ...placeholder,
            ...(options === undefined ? {} : { options }),
          },
          ctx.tui,
        );
        signal?.addEventListener('abort', () => dialog.cancel(), { once: true });
        ctx.showPanel(dialog);
        try {
          return await dialog.whenDone();
        } finally {
          ctx.dismissPanel();
        }
      }
      return ctx.ask(message, signal);
    },

    onApproval: async (params: {
      toolName: string;
      reason?: string;
      displayReason?: { en: string; [locale: string]: string };
      callId?: string;
      signal?: AbortSignal;
    }): Promise<{ outcome: ApprovalOutcome }> => {
      if (ctx.closing || params.signal?.aborted) return { outcome: 'cancelled' };
      if (ctx.decision) throw new Error('Another question is already awaiting an answer.');
      return new Promise<{ outcome: ApprovalOutcome }>((resolve) => {
        const callArguments = ctx.toolLog.find(params.callId)?.callArguments;
        const panel = new ApprovalPanel(
          {
            toolName: params.toolName,
            reason: params.displayReason?.en ?? params.reason,
            ...(callArguments === undefined ? {} : { arguments: callArguments }),
          },
          ctx.panelHeight(),
        );
        let settled = false;
        const settle = (outcome: ApprovalOutcome) => {
          if (settled) return;
          settled = true;
          params.signal?.removeEventListener('abort', abort);
          ctx.decision = undefined;
          ctx.dismissPanel();
          ctx.add(
            'Permission',
            outcome === 'allowed-once'
              ? `${params.toolName}: allowed once`
              : outcome === 'allowed-always'
                ? `${params.toolName}: always allowed this session`
                : `${params.toolName}: ${outcome}`,
          );
          resolve({ outcome });
        };
        const abort = () => settle('cancelled');
        panel.onSelect = settle;
        panel.onCancel = abort;
        ctx.decision = abort;
        params.signal?.addEventListener('abort', abort, { once: true });
        ctx.showPanel(panel);
        ctx.update();
      });
    },

    onUserQuestion: async (
      request: AskUserQuestionRequest,
      context: { signal: AbortSignal },
    ): Promise<QuestionResult> => {
      if (ctx.closing || context.signal.aborted) return { cancelled: true };
      if (ctx.decision) throw new Error('Another question is already awaiting an answer.');
      return new Promise((resolve) => {
        const panel = new QuestionPanel(request.questions, ctx.panelHeight());
        let settled = false;
        const settle = (answer: QuestionResult) => {
          if (settled) return;
          settled = true;
          context.signal.removeEventListener('abort', abort);
          ctx.decision = undefined;
          ctx.dismissPanel();
          if ('answers' in answer)
            ctx.add(
              'Answered',
              answer.answers
                .map((item: AskUserQuestionAnswer['answers'][number]) =>
                  [...item.selected, ...(item.custom ? [item.custom] : [])].join(', '),
                )
                .join(' · '),
            );
          resolve(answer);
        };
        const abort = () => settle({ cancelled: true });
        panel.onAnswer = settle;
        panel.onCancel = abort;
        ctx.decision = abort;
        context.signal.addEventListener('abort', abort, { once: true });
        ctx.showPanel(panel);
        ctx.update();
      });
    },
  };
}
