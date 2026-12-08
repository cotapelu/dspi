import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { handleSubmit } from '../src/interactive-mode/ui-streaming.ts';
import { handleSlashCommand } from '../src/interactive-mode/ui-commands.ts';

/**
 * Regression test for the double credential probe. The identical probe block
 * existed in BOTH ui-commands (the slash-command router) and ui-streaming
 * (the submit path); since the router returns `unhandled` for a plain prompt,
 * every Enter cost two probes — two IPC round-trips to the runtime. Both
 * modules are wired together here (the real router, not a stub) so the count
 * is observable.
 */
test('one credential probe per plain prompt, not two', async () => {
  let probes = 0;
  const draft = 'check the build';
  const ctx: any = {
    submittingQueued: false,
    closing: false,
    decision: undefined,
    busyDepth: 0,
    running: false,
    stopping: false,
    starting: false,
    startupFailed: false,
    checkingAuth: false,
    blockedPrompt: undefined,
    route: { provider: 'kilo', model: 'test-model' },
    pendingFiles: [],
    // The real router: it must NOT probe credentials itself.
    handleSlashCommand: (text: string) => handleSlashCommand(ctx, text),
    executeTurn: async () => {},
    drainQueue: () => {},
    refreshStats: async () => {},
    add: () => {},
    update: () => {},
    announceCredentialSource: () => {},
    statusContainer: { show: () => {} },
    programStatus: { working: () => {}, idle: () => {}, done: () => {} },
    tui: { requestRender: () => {} },
    editor: {
      getText: () => draft,
      setText: () => {},
      addToHistory: () => {},
      onSubmit: undefined,
    },
    runtime: {
      session: { id: 'session-test' },
      selection: () => ({ provider: 'kilo', model: 'test-model' }),
      credentialSource: async () => {
        probes += 1;
        return { kind: 'store', label: 'saved' };
      },
    },
  };
  await handleSubmit(ctx, draft);
  assert.equal(probes, 1, `expected exactly one credential probe, got ${probes}`);
});
