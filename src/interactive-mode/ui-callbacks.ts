import type {
  Callbacks,
  ApprovalOutcome,
  QuestionResult,
  AskUserQuestionRequest,
  AskUserQuestionAnswer,
} from '../runtime/contract.ts';
import { LoginDialog, type LoginPrompt } from './components/login-dialog.ts';
import { ApprovalPanel } from './approval.ts';
import { QuestionPanel } from './question.ts';
import { openAuthUrl } from './open-url.ts';
import type { UIContext } from './ui-types.ts';

/**
 * Create the runtime callbacks object that DSH will call when it needs human interaction.
 * These callbacks bridge DSH's event system to the TUI panels; each callback
 * delegates to a module-level helper so `createCallbacks` stays a thin router.
 */
export function createCallbacks(ctx: UIContext): Callbacks {
  return {
    onAuth: (method, params, signal) => handleAuth(ctx, method, params, signal),
    onApproval: (params) => handleApproval(ctx, params),
    onUserQuestion: (request, context) => handleUserQuestion(ctx, request, context),
  };
}

/** Run a LoginDialog as an overlay panel and resolve with its result. */
async function showLoginDialog(
  ctx: UIContext,
  spec: LoginPrompt,
  signal?: AbortSignal
): Promise<Awaited<ReturnType<LoginDialog['whenDone']>>> {
  const dialog = new LoginDialog(spec, ctx.tui);
  signal?.addEventListener('abort', () => dialog.cancel(), { once: true });
  ctx.showPanel(dialog);
  try {
    return await dialog.whenDone();
  } finally {
    ctx.dismissPanel();
  }
}

type AuthParams = Record<string, unknown>;

/** OAuth notices carry a URL and an optional device code. */
function authNoticeSpec(
  method: string,
  params: AuthParams,
  message: string
): LoginPrompt | undefined {
  if (method !== 'dspi/auth-notice') return undefined;
  void openAuthUrl(params['url']);
  return {
    kind: 'notice',
    message,
    ...(typeof params['url'] === 'string' ? { url: params['url'] } : {}),
    ...(typeof params['code'] === 'string' ? { code: params['code'] } : {}),
  };
}

/** The seam names the route it is asking about, so the API-key step is titled per provider. */
function credentialSpec(params: AuthParams, message: string): LoginPrompt | null | undefined {
  if (params['kind'] !== 'secret' && params['kind'] !== 'select') return undefined;
  const options =
    params['kind'] === 'select' && Array.isArray(params['options'])
      ? (params['options'] as { id: string; label: string; description?: string }[])
      : undefined;
  if (params['kind'] === 'select' && (options?.length ?? 0) === 0) return null;
  // An API-key prompt is titled per provider with an instruction line rather
  // than showing the flow's generic question as the whole prompt.
  const providerLabel =
    typeof params['providerLabel'] === 'string' ? params['providerLabel'] : undefined;
  const titled =
    params['kind'] === 'secret' && providerLabel !== undefined
      ? {
          title: `${providerLabel} API Key`,
          instruction: 'Paste your API key below.',
        }
      : {};
  const placeholder =
    typeof params['placeholder'] === 'string' ? { placeholder: params['placeholder'] } : {};
  return {
    kind: params['kind'],
    message,
    ...titled,
    ...placeholder,
    ...(options === undefined ? {} : { options }),
  };
}

async function handleAuth(
  ctx: UIContext,
  method: string,
  params: AuthParams,
  signal?: AbortSignal
): Promise<unknown> {
  if (signal?.aborted) return null;
  if (ctx.decision) throw new Error('Another question is already awaiting an answer.');
  const message = typeof params['message'] === 'string' ? params['message'] : 'Login';

  const notice = authNoticeSpec(method, params, message);
  if (notice !== undefined) return showLoginDialog(ctx, notice, signal);

  const credential = credentialSpec(params, message);
  if (credential === null) return null;
  if (credential !== undefined) return showLoginDialog(ctx, credential, signal);

  return ctx.ask(message, signal);
}

async function handleApproval(
  ctx: UIContext,
  params: {
    toolName: string;
    reason?: string;
    displayReason?: { en: string; [locale: string]: string };
    callId?: string;
    signal?: AbortSignal;
  }
): Promise<{ outcome: ApprovalOutcome }> {
  if (ctx.closing || params['signal']?.aborted) return { outcome: 'cancelled' };
  if (ctx.decision) throw new Error('Another question is already awaiting an answer.');
  return new Promise<{ outcome: ApprovalOutcome }>((resolve) => {
    const callArguments = ctx.toolLog.find(params['callId'])?.callArguments;
    const panel = new ApprovalPanel(
      {
        toolName: params['toolName'],
        reason: params['displayReason']?.en ?? params['reason'],
        ...(callArguments === undefined ? {} : { arguments: callArguments }),
      },
      ctx.panelHeight()
    );
    let settled = false;
    const settle = (outcome: ApprovalOutcome) => {
      if (settled) return;
      settled = true;
      params['signal']?.removeEventListener('abort', abort);
      ctx.decision = undefined;
      ctx.dismissPanel();
      ctx.add('Permission', approvalOutcomeText(params['toolName'], outcome));
      resolve({ outcome });
    };
    const abort = () => settle('cancelled');
    panel.onSelect = settle;
    panel.onCancel = abort;
    ctx.decision = abort;
    params['signal']?.addEventListener('abort', abort, { once: true });
    ctx.showPanel(panel);
    ctx.update();
  });
}

function approvalOutcomeText(toolName: string, outcome: ApprovalOutcome): string {
  if (outcome === 'allowed-once') return `${toolName}: allowed once`;
  if (outcome === 'allowed-always') return `${toolName}: always allowed this session`;
  return `${toolName}: ${outcome}`;
}

async function handleUserQuestion(
  ctx: UIContext,
  request: AskUserQuestionRequest,
  context: { signal: AbortSignal }
): Promise<QuestionResult> {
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
      if ('answers' in answer) ctx.add('Answered', answerText(answer));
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
}

function answerText(answer: Extract<QuestionResult, { answers: unknown }>): string {
  return answer.answers
    .map((item: AskUserQuestionAnswer['answers'][number]) =>
      [...item.selected, ...(item.custom ? [item.custom] : [])].join(', ')
    )
    .join(' · ');
}
