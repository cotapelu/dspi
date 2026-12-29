import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { createAliasedContext } from '../src/interactive-mode/ui-context.ts';
import type { UIState } from '../src/interactive-mode/ui-types.ts';
import type { Route } from '../src/runtime/contract.ts';

/** Minimal but structurally complete UIState for the factory under test. */
function sampleState(): UIState {
  return {
    toolLog: null as unknown as UIState['toolLog'],
    route: { provider: 'deepseek-official', model: 'deepseek-flash' } satisfies Route,
    resume: undefined,
    resumeDirectory: undefined,
    commands: [],
    stats: undefined,
    pendingFiles: [],
    liveAssistant: undefined,
    hideThinkingBlock: false,
    busyDepth: 0,
    starting: false,
    startupFailed: false,
    checkingAuth: false,
    blockedPrompt: undefined,
    announcedAuth: new Set<string>(),
    running: false,
    closing: false,
    stopping: false,
    ctrlCPending: false,
    submittingQueued: false,
    continuationId: undefined,
    pendingStartupConnection: undefined,
    decision: undefined,
    askQueue: [],
    selecting: false,
    overlayHandles: [],
    overlayPanels: [],
    bashContext: '',
    uiSettings: { confirmExit: false, mermaidMode: 'streaming' },
    themeSetting: undefined,
    lastAssistant: undefined,
    gndspOn: false,
    gndspTimer: undefined,
  };
}

test('state fields alias the source object instead of snapshotting it', () => {
  const state = sampleState();
  const ctx = createAliasedContext(state);
  // A write through the context must land on the shared state object.
  ctx.stats = { model: { provider: 'p', name: 'm' } };
  assert.equal(state.stats?.model?.name, 'm');
  assert.equal(ctx.stats, state.stats);
  // And a write on the state must be visible through the context.
  state.busyDepth = 1;
  assert.equal(ctx.busyDepth, 1);
  ctx.busyDepth = 0;
  assert.equal(state.busyDepth, 0);
});

test('the regression this replaces: a spread copy made primitive writes land in a dead slot', () => {
  const state = sampleState();
  // What `{ ...st }` produced: a shallow copy, so primitives snapshotted.
  const spread = { ...state } as UIState;
  spread.busyDepth = 1;
  assert.equal(state.busyDepth, 0, 'the old copy never reached the live state');
  // The factory forwards, so the same write is authoritative.
  const ctx = createAliasedContext(state);
  ctx.busyDepth = 1;
  assert.equal(state.busyDepth, 1);
});

test('the st back-reference is the same object', () => {
  const state = sampleState();
  const ctx = createAliasedContext(state);
  assert.equal(ctx.st, state);
  // Writes via the back-reference are the same writes the accessors forward.
  ctx.st.stats = { model: { provider: 'p', name: 'm' } };
  assert.equal(ctx.stats, ctx.st.stats);
});

test('a state object missing a field fails loudly at construction', () => {
  const broken = sampleState() as unknown as Record<string, unknown>;
  delete broken.bashContext;
  assert.throws(
    () => createAliasedContext(broken as unknown as UIState),
    /context is missing state fields: bashContext/
  );
});

test('functions assigned to the context later behave like ordinary own properties', () => {
  const state = sampleState();
  const ctx = createAliasedContext(state) as unknown as Record<string, unknown>;
  const add = () => 'called';
  ctx.add = add;
  assert.equal(ctx.add, add);
  // Assigning must not disturb the state accessors.
  ctx.stats = { limits: { windows: [] } };
  assert.deepEqual(state.stats, { limits: { windows: [] } });
});

test('the context survives the Object.assign that finishes it in ui.ts', () => {
  // Regression: `st` was defined non-writable, and Object.assign uses [[Set]],
  // so the real construction threw "Cannot assign to read only property 'st'".
  const state = sampleState();
  const ctx = createAliasedContext(state);
  const tui = { requestRender: () => {} };
  const runtime = { session: undefined };
  const st = state;
  assert.doesNotThrow(() =>
    Object.assign(ctx, { tui, runtime, st, update: () => {}, add: () => {} })
  );
  assert.equal(ctx.st, state);
  assert.equal((ctx as { runtime?: unknown }).runtime, runtime);
  // The state surface still forwards after the assign.
  ctx.running = true;
  assert.equal(state.running, true);
});
