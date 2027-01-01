import { describe, expect, it, vi } from 'vitest';
import {
  credentialGate,
  recordSubmission,
  submitGateBlocks,
} from '../src/interactive-mode/ui-submission.ts';
import type { UIContext } from '../src/interactive-mode/ui-types.ts';

/**
 * Unit tests for the submit gate: startup retry, busy guard, mid-turn queue,
 * the credential probe, and the editor echo. The context is mocked at the UI
 * boundary; the pure helpers (isSlashCommand/shouldQueueDuringTurn) run real.
 */

interface RawCtx {
  [key: string]: unknown;
  editor: {
    onSubmit: ReturnType<typeof vi.fn>;
    getText: ReturnType<typeof vi.fn>;
    setText: ReturnType<typeof vi.fn>;
    addToHistory: ReturnType<typeof vi.fn>;
  };
  runtime: {
    selection: ReturnType<typeof vi.fn>;
    credentialSource: ReturnType<typeof vi.fn>;
    session: unknown;
  };
  runAfterFirstPaint: ReturnType<typeof vi.fn>;
  openInitialSession: ReturnType<typeof vi.fn>;
}

function makeCtx(overrides: Record<string, unknown> = {}): {
  ctx: UIContext;
  raw: RawCtx;
} {
  const raw: RawCtx = {
    startupFailed: false,
    busyDepth: 0,
    starting: false,
    running: false,
    closing: false,
    checkingAuth: false,
    blockedPrompt: undefined as string | undefined,
    add: vi.fn(),
    update: vi.fn(),
    enqueue: vi.fn(),
    editor: {
      onSubmit: vi.fn(),
      getText: vi.fn(() => ''),
      setText: vi.fn(),
      addToHistory: vi.fn(),
    },
    runtime: {
      selection: vi.fn(() => undefined),
      credentialSource: vi.fn(() =>
        Promise.resolve({ kind: 'environment', label: 'PROVIDER_KEY' })
      ),
      session: { id: 'sess-1' },
    },
    route: { provider: 'kilo' },
    announceCredentialSource: vi.fn(),
    runBusy: vi.fn((fn: () => Promise<void>) => fn()),
    runAfterFirstPaint: vi.fn(() => Promise.resolve()),
    openInitialSession: vi.fn(() => Promise.resolve()),
    ...overrides,
  };
  return { ctx: raw as unknown as UIContext, raw };
}

describe('submitGateBlocks — startup retry', () => {
  it('retries a failed boot and resubmits the prompt', async () => {
    const { ctx, raw } = makeCtx({
      startupFailed: true,
      runtime: {
        selection: vi.fn(() => undefined),
        credentialSource: vi.fn(),
        session: undefined,
      },
    });
    // The real runAfterFirstPaint clears the failure flag on success; emulate
    // that so the retry path settles the prompt.
    vi.mocked(raw.runAfterFirstPaint).mockImplementation(() => {
      raw.startupFailed = false;
      return Promise.resolve();
    });
    expect(submitGateBlocks(ctx, 'hello after boot', false)).toBe(true);
    await vi.waitFor(() => expect(raw.editor.onSubmit).toHaveBeenCalledWith('hello after boot'));
    expect(raw.runAfterFirstPaint).toHaveBeenCalledOnce();
    expect(raw.openInitialSession).toHaveBeenCalledOnce(); // session was undefined
  });

  it('skips the first session when one already exists after retry', async () => {
    const { ctx, raw } = makeCtx({
      startupFailed: true,
      runtime: {
        selection: vi.fn(() => undefined),
        credentialSource: vi.fn(),
        session: { id: 'sess-1' },
      },
    });
    // runAfterFirstPaint clears the failure flag in the real flow; emulate by
    // having the retry callback succeed against an existing session.
    vi.mocked(raw.runAfterFirstPaint).mockImplementation(() => {
      raw.startupFailed = false;
      return Promise.resolve();
    });
    expect(submitGateBlocks(ctx, 'retry me', false)).toBe(true);
    await vi.waitFor(() => expect(raw.editor.onSubmit).toHaveBeenCalledWith('retry me'));
    expect(raw.openInitialSession).not.toHaveBeenCalled();
  });

  it('reports a second failed boot and keeps the draft', async () => {
    const { ctx, raw } = makeCtx({ startupFailed: true });
    vi.mocked(raw.runAfterFirstPaint).mockImplementation(() => {
      raw.startupFailed = true; // still failing
      return Promise.resolve();
    });
    expect(submitGateBlocks(ctx, 'hello', false)).toBe(true);
    await vi.waitFor(() =>
      expect(raw.add).toHaveBeenCalledWith(
        'Error',
        'Startup is still failing — your prompt was not sent. Press Enter to retry, or /quit to exit.'
      )
    );
    expect(raw.editor.onSubmit).not.toHaveBeenCalled();
    expect(raw.update).toHaveBeenCalled();
  });

  it('drops the resubmit when the app is closing', async () => {
    const { ctx, raw } = makeCtx({ startupFailed: true, closing: true });
    vi.mocked(raw.runAfterFirstPaint).mockImplementation(() => {
      raw.startupFailed = false;
      return Promise.resolve();
    });
    expect(submitGateBlocks(ctx, 'hello', false)).toBe(true);
    await vi.waitFor(() => expect(raw.runAfterFirstPaint).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(raw.editor.onSubmit).not.toHaveBeenCalled();
  });

  it('lets the escape commands through during a failed boot', () => {
    for (const text of ['/quit', '/model', '/login', '/logout', '/settings', '/status']) {
      const { ctx, raw } = makeCtx({ startupFailed: true });
      expect(submitGateBlocks(ctx, text, false), text).toBe(false);
      expect(raw.runBusy).not.toHaveBeenCalled();
    }
  });
});

describe('submitGateBlocks — busy guard', () => {
  it('blocks and reports while a transient operation applies', () => {
    const { ctx, raw } = makeCtx({ busyDepth: 1 });
    expect(submitGateBlocks(ctx, 'hello', false)).toBe(true);
    expect(raw.add).toHaveBeenCalledWith(
      'Busy',
      'Another operation is still applying — nothing was sent. Try again in a moment.'
    );
  });

  it('blocks while boot is still starting', () => {
    const { ctx } = makeCtx({ starting: true });
    expect(submitGateBlocks(ctx, 'hello', false)).toBe(true);
  });

  it('lets queued submits through the busy guard', () => {
    const { ctx, raw } = makeCtx({ busyDepth: 1 });
    expect(submitGateBlocks(ctx, 'hello', true)).toBe(false);
    expect(raw.add).not.toHaveBeenCalledWith('Busy', expect.anything());
  });
});

describe('submitGateBlocks — mid-turn queue', () => {
  it('queues a plain prompt mid-turn', () => {
    const { ctx, raw } = makeCtx({ running: true });
    expect(submitGateBlocks(ctx, 'do the thing', false)).toBe(true);
    expect(raw.enqueue).toHaveBeenCalledWith('do the thing');
    expect(raw.add).not.toHaveBeenCalledWith('Queued', expect.anything());
  });

  it('queues mutating commands with a notice mid-turn', () => {
    const { ctx, raw } = makeCtx({ running: true });
    expect(submitGateBlocks(ctx, '/cd /tmp', false)).toBe(true);
    expect(raw.enqueue).toHaveBeenCalledWith('/cd /tmp');
    expect(raw.add).toHaveBeenCalledWith('Queued', '/cd /tmp — will run after this response');
  });

  it('applies read-only commands immediately mid-turn', () => {
    const { ctx, raw } = makeCtx({ running: true });
    // The mid-turn-now table covers read-only/overlay commands like /hotkeys.
    expect(submitGateBlocks(ctx, '/hotkeys', false)).toBe(false);
    expect(raw.enqueue).not.toHaveBeenCalled();
  });

  it('lets queued submits run mid-turn', () => {
    const { ctx, raw } = makeCtx({ running: true });
    expect(submitGateBlocks(ctx, 'do the thing', true)).toBe(false);
    expect(raw.enqueue).not.toHaveBeenCalled();
  });

  it('passes everything through when idle', () => {
    const { ctx } = makeCtx();
    expect(submitGateBlocks(ctx, 'hello', false)).toBe(false);
  });
});

describe('credentialGate', () => {
  it('refuses while another credential check is in flight', async () => {
    const { ctx, raw } = makeCtx({ checkingAuth: true });
    await expect(credentialGate(ctx, 'hello', false, '')).resolves.toBe(false);
    expect(raw.runtime.credentialSource).not.toHaveBeenCalled();
  });

  it('announces a healthy credential source and clears the blocked prompt', async () => {
    const { ctx, raw } = makeCtx();
    raw.blockedPrompt = 'old prompt';
    await expect(credentialGate(ctx, 'hello', false, '')).resolves.toBe(true);
    expect(raw.announceCredentialSource).toHaveBeenCalledWith(
      'kilo',
      expect.objectContaining({ kind: 'environment' })
    );
    expect(raw.blockedPrompt).toBeUndefined();
  });

  it('reports a probe failure and continues with the default source', async () => {
    const { ctx, raw } = makeCtx();
    vi.mocked(raw.runtime.credentialSource).mockRejectedValue(new Error('probe boom'));
    await expect(credentialGate(ctx, 'hello', false, '')).resolves.toBe(true);
    expect(raw.add).toHaveBeenCalledWith('Error', 'probe boom');
  });

  it('stays silent about a probe failure while closing and refuses the gate', async () => {
    const { ctx, raw } = makeCtx();
    vi.mocked(raw.runtime.credentialSource).mockImplementation(async () => {
      raw.closing = true;
      throw new Error('probe boom');
    });
    await expect(credentialGate(ctx, 'hello', false, '')).resolves.toBe(false);
    expect(raw.add).not.toHaveBeenCalled();
  });

  it('blocks a plain prompt with no credentials and stages it for retry', async () => {
    const { ctx, raw } = makeCtx();
    vi.mocked(raw.runtime.credentialSource).mockResolvedValue({ kind: 'none', label: 'none' });
    vi.mocked(raw.editor.getText).mockReturnValue('draft text');
    await expect(credentialGate(ctx, 'my prompt', false, 'draft text')).resolves.toBe(false);
    expect(raw.editor.addToHistory).toHaveBeenCalledWith('my prompt');
    expect(raw.editor.setText).toHaveBeenCalledWith('');
    expect(raw.blockedPrompt).toBe('my prompt');
    expect(raw.add).toHaveBeenCalledWith('Error', 'Not logged in to kilo. Run /login kilo.');
    expect(raw.update).toHaveBeenCalled();
  });

  it('drops the staged prompt when the editor moved on', async () => {
    const { ctx, raw } = makeCtx();
    vi.mocked(raw.runtime.credentialSource).mockResolvedValue({ kind: 'none', label: 'none' });
    raw.blockedPrompt = 'stale';
    vi.mocked(raw.editor.getText).mockReturnValue('changed draft');
    await expect(credentialGate(ctx, 'my prompt', false, 'draft text')).resolves.toBe(false);
    expect(raw.blockedPrompt).toBeUndefined();
    expect(raw.editor.setText).not.toHaveBeenCalled();
  });

  it('never touches the editor for queued submits', async () => {
    const { ctx, raw } = makeCtx();
    vi.mocked(raw.runtime.credentialSource).mockResolvedValue({ kind: 'none', label: 'none' });
    await expect(credentialGate(ctx, 'my prompt', true, '')).resolves.toBe(false);
    expect(raw.editor.addToHistory).not.toHaveBeenCalled();
    expect(raw.blockedPrompt).toBeUndefined();
    expect(raw.add).toHaveBeenCalledWith('Error', 'Not logged in to kilo. Run /login kilo.');
  });

  it('probes the selected provider when a route is live', async () => {
    const { ctx, raw } = makeCtx();
    vi.mocked(raw.runtime.selection).mockReturnValue({ provider: 'deepseek' } as never);
    await credentialGate(ctx, 'hello', false, '');
    expect(raw.runtime.credentialSource).toHaveBeenCalledWith('deepseek');
  });
});

describe('recordSubmission', () => {
  it('echoes the prompt and consumes an untouched editor', () => {
    const { ctx, raw } = makeCtx();
    vi.mocked(raw.editor.getText).mockReturnValue('draft');
    recordSubmission(ctx, 'hello', {}, false, 'draft');
    expect(raw.editor.addToHistory).toHaveBeenCalledWith('hello');
    expect(raw.editor.setText).toHaveBeenCalledWith('');
    expect(raw.add).toHaveBeenCalledWith('You', 'hello');
  });

  it('keeps the editor text when the draft changed meanwhile', () => {
    const { ctx, raw } = makeCtx();
    vi.mocked(raw.editor.getText).mockReturnValue('newer text');
    recordSubmission(ctx, 'hello', {}, false, 'draft');
    expect(raw.editor.setText).not.toHaveBeenCalled();
    expect(raw.editor.addToHistory).toHaveBeenCalledWith('hello');
  });

  it('stays silent for silent submissions', () => {
    const { ctx, raw } = makeCtx();
    recordSubmission(ctx, 'hello', { silent: true }, false, '');
    expect(raw.add).not.toHaveBeenCalled();
  });

  it('skips history and echo for queued submissions', () => {
    const { ctx, raw } = makeCtx();
    recordSubmission(ctx, 'queued text', {}, true, '');
    expect(raw.editor.addToHistory).not.toHaveBeenCalled();
    expect(raw.editor.setText).not.toHaveBeenCalled();
    expect(raw.add).toHaveBeenCalledWith('You', 'queued text');
  });
});
