import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { stripVTControlCharacters } from 'node:util';
import { createCallbacks } from '../src/interactive-mode/ui-callbacks.ts';
import { LoginDialog } from '../src/interactive-mode/components/login-dialog.ts';
import { ApprovalPanel } from '../src/interactive-mode/approval.ts';
import { QuestionPanel } from '../src/interactive-mode/question.ts';
import type { UIContext } from '../src/interactive-mode/ui-types.ts';
import type { AskUserQuestionRequest, Callbacks } from '../src/runtime/contract.ts';

// openAuthUrl spawns the OS opener — an external boundary (pattern: mock
// `open`/`child_process` seams, never internal module logic).
vi.mock('../src/interactive-mode/open-url.ts', () => ({
  openAuthUrl: vi.fn((_url: unknown) => Promise.resolve()),
}));

interface Harness {
  ctx: UIContext;
  raw: Record<string, unknown>;
  shown: unknown[];
  controller: AbortController;
}

function makeHarness(): Harness {
  const shown: unknown[] = [];
  const raw: Record<string, unknown> = {
    closing: false,
    decision: undefined as ((value: null) => void) | undefined,
    showPanel: vi.fn((panel: unknown) => {
      shown.push(panel);
    }),
    dismissPanel: vi.fn(),
    update: vi.fn(),
    add: vi.fn(),
    toolLog: {
      find: vi.fn((callId: string | undefined): { callArguments?: string } | undefined =>
        callId === 'call-1' ? { callArguments: '{"command":"curl example.com"}' } : undefined
      ),
    },
    panelHeight: vi.fn(() => 20),
    ask: vi.fn(() => Promise.resolve('asked')),
    tui: { requestRender: vi.fn() },
  };
  return { ctx: raw as unknown as UIContext, raw, shown, controller: new AbortController() };
}

const plain = (panel: { render(width: number): string[] }, width = 80): string =>
  panel.render(width).map(stripVTControlCharacters).join('\n');

/**
 * `Callbacks` marks every hook optional; createCallbacks always provides all
 * three, so narrow once here instead of asserting at every call site.
 */
function makeCallbacks(
  ctx: UIContext
): Required<Pick<Callbacks, 'onAuth' | 'onApproval' | 'onUserQuestion'>> {
  const callbacks = createCallbacks(ctx);
  const { onAuth, onApproval, onUserQuestion } = callbacks;
  if (onAuth === undefined || onApproval === undefined || onUserQuestion === undefined) {
    throw new Error('createCallbacks did not provide the interaction callbacks');
  }
  return { onAuth, onApproval, onUserQuestion };
}

let openAuthUrl: (url: unknown) => Promise<void>;

beforeEach(async () => {
  ({ openAuthUrl } = await import('../src/interactive-mode/open-url.ts'));
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('createCallbacks', () => {
  it('exposes the three DSH interaction callbacks', () => {
    const h = makeHarness();
    const callbacks = createCallbacks(h.ctx);
    expect(typeof callbacks.onAuth).toBe('function');
    expect(typeof callbacks.onApproval).toBe('function');
    expect(typeof callbacks.onUserQuestion).toBe('function');
  });
});

describe('onAuth', () => {
  it('returns null when the signal is already aborted', async () => {
    const h = makeHarness();
    h.controller.abort();
    const result = await makeCallbacks(h.ctx).onAuth(
      'dspi/auth-notice',
      { url: 'https://example.com' },
      h.controller.signal
    );
    expect(result).toBeNull();
    expect(h.shown).toHaveLength(0);
  });

  it('rejects while another question awaits an answer', async () => {
    const h = makeHarness();
    h.raw.decision = vi.fn();
    await expect(
      makeCallbacks(h.ctx).onAuth('other', { message: 'Hi' }, h.controller.signal)
    ).rejects.toThrow('Another question is already awaiting an answer.');
  });

  it('shows a notice dialog for dspi/auth-notice and opens the URL', async () => {
    const h = makeHarness();
    const pending = makeCallbacks(h.ctx).onAuth(
      'dspi/auth-notice',
      { url: 'https://auth.example/start', code: 'ABCD1234', message: 'Sign in' },
      h.controller.signal
    );
    await vi.waitFor(() => expect(h.shown).toHaveLength(1));
    expect(openAuthUrl).toHaveBeenCalledWith('https://auth.example/start');
    const dialog = h.shown[0];
    expect(dialog).toBeInstanceOf(LoginDialog);
    const text = plain(dialog as ApprovalPanel);
    expect(text).toContain('Sign in');
    expect(text).toContain('https://auth.example/start');
    expect(text).toContain('ABCD1234');
    // Cancelling through the abort signal settles the promise with null.
    h.controller.abort();
    await expect(pending).resolves.toBeNull();
    expect(h.raw.dismissPanel).toHaveBeenCalled();
  });

  it('titles an API-key prompt per provider', async () => {
    const h = makeHarness();
    const pending = makeCallbacks(h.ctx).onAuth(
      'other',
      {
        kind: 'secret',
        message: 'Enter credential',
        providerLabel: 'Kilo',
        placeholder: 'sk-...',
      },
      h.controller.signal
    );
    await vi.waitFor(() => expect(h.shown).toHaveLength(1));
    // The Input widget interleaves OSC-style cursor markers (same ones
    // picker.test.ts strips) into the placeholder text.
    const text = plain(h.shown[0] as ApprovalPanel).replace(/\x1b_pi:[^\x07]*\x07/g, '');
    expect(text).toContain('Kilo API Key');
    expect(text).toContain('Paste your API key below.');
    expect(text).toContain('sk-...');
    h.controller.abort();
    await expect(pending).resolves.toBeNull();
  });

  it('passes select options through and refuses an empty select', async () => {
    const h = makeHarness();
    const options = [
      { id: 'a', label: 'Option A', description: 'first' },
      { id: 'b', label: 'Option B' },
    ];
    const pending = makeCallbacks(h.ctx).onAuth(
      'other',
      { kind: 'select', message: 'Pick one', options },
      h.controller.signal
    );
    await vi.waitFor(() => expect(h.shown).toHaveLength(1));
    const text = plain(h.shown[0] as ApprovalPanel);
    expect(text).toContain('Option A');
    expect(text).toContain('Option B');
    h.controller.abort();
    await expect(pending).resolves.toBeNull();

    const h2 = makeHarness();
    const empty = await makeCallbacks(h2.ctx).onAuth(
      'other',
      { kind: 'select', message: 'Pick one', options: [] },
      h2.controller.signal
    );
    expect(empty).toBeNull();
    expect(h2.shown).toHaveLength(0);
  });

  it('falls back to ctx.ask for unknown methods and params', async () => {
    const h = makeHarness();
    const result = await makeCallbacks(h.ctx).onAuth(
      'custom-flow',
      { message: 'What is your team name?' },
      h.controller.signal
    );
    expect(result).toBe('asked');
    expect(h.raw.ask).toHaveBeenCalledWith('What is your team name?', h.controller.signal);
    expect(h.shown).toHaveLength(0);
  });

  it('defaults the message to "Login" when params carry none', async () => {
    const h = makeHarness();
    await makeCallbacks(h.ctx).onAuth('custom-flow', {}, h.controller.signal);
    expect(h.raw.ask).toHaveBeenCalledWith('Login', h.controller.signal);
  });
});

describe('onApproval', () => {
  const request = { toolName: 'bash', reason: 'Needs network access' };

  it('cancels immediately while the app is closing', async () => {
    const h = makeHarness();
    h.raw.closing = true;
    const result = await makeCallbacks(h.ctx).onApproval({ ...request });
    expect(result).toEqual({ outcome: 'cancelled' });
    expect(h.shown).toHaveLength(0);
  });

  it('cancels immediately when the signal is already aborted', async () => {
    const h = makeHarness();
    h.controller.abort();
    const result = await makeCallbacks(h.ctx).onApproval({
      ...request,
      signal: h.controller.signal,
    });
    expect(result).toEqual({ outcome: 'cancelled' });
    expect(h.shown).toHaveLength(0);
  });

  it('rejects while another question awaits an answer', async () => {
    const h = makeHarness();
    h.raw.decision = vi.fn();
    await expect(makeCallbacks(h.ctx).onApproval({ ...request })).rejects.toThrow(
      'Another question is already awaiting an answer.'
    );
  });

  it('resolves allowed-once, reports it, and cleans up', async () => {
    const h = makeHarness();
    const pending = makeCallbacks(h.ctx).onApproval({ ...request });
    await vi.waitFor(() => expect(h.shown).toHaveLength(1));
    const panel = h.shown[0] as ApprovalPanel;
    expect(panel).toBeInstanceOf(ApprovalPanel);
    expect(typeof h.raw.decision).toBe('function');
    expect(h.raw.update).toHaveBeenCalled();

    panel.onSelect?.('allowed-once');
    await expect(pending).resolves.toEqual({ outcome: 'allowed-once' });
    expect(h.raw.add).toHaveBeenCalledWith('Permission', 'bash: allowed once');
    expect(h.raw.decision).toBeUndefined();
    expect(h.raw.dismissPanel).toHaveBeenCalled();
  });

  it('resolves always-allowed with the session wording', async () => {
    const h = makeHarness();
    const pending = makeCallbacks(h.ctx).onApproval({ ...request });
    await vi.waitFor(() => expect(h.shown).toHaveLength(1));
    (h.shown[0] as ApprovalPanel).onSelect?.('allowed-always');
    await expect(pending).resolves.toEqual({ outcome: 'allowed-always' });
    expect(h.raw.add).toHaveBeenCalledWith('Permission', 'bash: always allowed this session');
  });

  it('cancels through onCancel and through the abort signal', async () => {
    const h = makeHarness();
    const pending = makeCallbacks(h.ctx).onApproval({ ...request, signal: h.controller.signal });
    await vi.waitFor(() => expect(h.shown).toHaveLength(1));
    (h.shown[0] as ApprovalPanel).onCancel?.();
    await expect(pending).resolves.toEqual({ outcome: 'cancelled' });
    expect(h.raw.add).toHaveBeenCalledWith('Permission', 'bash: cancelled');

    const h2 = makeHarness();
    const pending2 = makeCallbacks(h2.ctx).onApproval({
      ...request,
      signal: h2.controller.signal,
    });
    await vi.waitFor(() => expect(h2.shown).toHaveLength(1));
    h2.controller.abort();
    await expect(pending2).resolves.toEqual({ outcome: 'cancelled' });
  });

  it('ignores a second settlement', async () => {
    const h = makeHarness();
    const pending = makeCallbacks(h.ctx).onApproval({ ...request });
    await vi.waitFor(() => expect(h.shown).toHaveLength(1));
    const panel = h.shown[0] as ApprovalPanel;
    panel.onSelect?.('allowed-once');
    panel.onCancel?.();
    await expect(pending).resolves.toEqual({ outcome: 'allowed-once' });
    expect(h.raw.add).toHaveBeenCalledTimes(1);
  });

  it('prefers the English display reason and passes logged call arguments', async () => {
    const h = makeHarness();
    const pending = makeCallbacks(h.ctx).onApproval({
      toolName: 'bash',
      reason: 'fallback reason',
      displayReason: { en: 'displayed reason', vi: 'ly do hien thi' },
      callId: 'call-1',
    });
    await vi.waitFor(() => expect(h.shown).toHaveLength(1));
    const text = plain(h.shown[0] as ApprovalPanel);
    expect(text).toContain('displayed reason');
    expect(text).not.toContain('fallback reason');
    expect(text).toContain('curl example.com');
    (h.shown[0] as ApprovalPanel).onSelect?.('allowed-once');
    await expect(pending).resolves.toEqual({ outcome: 'allowed-once' });
  });
});

describe('onUserQuestion', () => {
  const askRequest: AskUserQuestionRequest = {
    questions: [
      {
        id: 'framework',
        question: 'Which framework?',
        header: 'Framework',
        options: [
          { label: 'React', description: 'component model' },
          { label: 'Angular', description: 'batteries included' },
        ],
        multiSelect: false,
      },
    ],
  };

  it('cancels immediately while the app is closing or the signal aborted', async () => {
    const h = makeHarness();
    h.raw.closing = true;
    await expect(
      makeCallbacks(h.ctx).onUserQuestion(askRequest, { signal: h.controller.signal })
    ).resolves.toEqual({ cancelled: true });

    const h2 = makeHarness();
    h2.controller.abort();
    await expect(
      makeCallbacks(h2.ctx).onUserQuestion(askRequest, { signal: h2.controller.signal })
    ).resolves.toEqual({ cancelled: true });
  });

  it('rejects while another question awaits an answer', async () => {
    const h = makeHarness();
    h.raw.decision = vi.fn();
    await expect(
      makeCallbacks(h.ctx).onUserQuestion(askRequest, { signal: h.controller.signal })
    ).rejects.toThrow('Another question is already awaiting an answer.');
  });

  it('resolves answers, reports them joined, and cleans up', async () => {
    const h = makeHarness();
    const pending = makeCallbacks(h.ctx).onUserQuestion(askRequest, {
      signal: h.controller.signal,
    });
    await vi.waitFor(() => expect(h.shown).toHaveLength(1));
    const panel = h.shown[0] as QuestionPanel;
    expect(panel).toBeInstanceOf(QuestionPanel);

    panel.onAnswer?.({
      answers: [{ id: 'framework', selected: ['React', 'Solid'], custom: 'Svelte' }],
    });
    await expect(pending).resolves.toEqual({
      answers: [{ id: 'framework', selected: ['React', 'Solid'], custom: 'Svelte' }],
    });
    expect(h.raw.add).toHaveBeenCalledWith('Answered', 'React, Solid, Svelte');
    expect(h.raw.decision).toBeUndefined();
    expect(h.raw.dismissPanel).toHaveBeenCalled();
  });

  it('cancels through onCancel and through signal abort', async () => {
    const h = makeHarness();
    const pending = makeCallbacks(h.ctx).onUserQuestion(askRequest, {
      signal: h.controller.signal,
    });
    await vi.waitFor(() => expect(h.shown).toHaveLength(1));
    (h.shown[0] as QuestionPanel).onCancel?.();
    await expect(pending).resolves.toEqual({ cancelled: true });
    expect(h.raw.add).not.toHaveBeenCalled();

    const h2 = makeHarness();
    const pending2 = makeCallbacks(h2.ctx).onUserQuestion(askRequest, {
      signal: h2.controller.signal,
    });
    await vi.waitFor(() => expect(h2.shown).toHaveLength(1));
    h2.controller.abort();
    await expect(pending2).resolves.toEqual({ cancelled: true });
  });

  it('joins multiple question rows with a middle dot', async () => {
    const h = makeHarness();
    const pending = makeCallbacks(h.ctx).onUserQuestion(askRequest, {
      signal: h.controller.signal,
    });
    await vi.waitFor(() => expect(h.shown).toHaveLength(1));
    (h.shown[0] as QuestionPanel).onAnswer?.({
      answers: [
        { id: 'q1', selected: ['a'] },
        { id: 'q2', selected: ['b'], custom: 'c' },
      ],
    });
    await expect(pending).resolves.toBeDefined();
    expect(h.raw.add).toHaveBeenCalledWith('Answered', 'a · b, c');
  });
});
