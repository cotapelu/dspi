import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';
import {
  canRunDuringTurn,
  displayDirectory,
  isSlashCommand,
  shouldQueueDuringTurn,
  shortenHome,
  answerNeedsNotice,
  safeRead,
  safeSessionId,
  safeLeafId,
  toSessionRecords,
} from '../src/interactive-mode/ui-helpers.ts';

test('shortenHome replaces the home prefix and leaves everything else verbatim', () => {
  const home = homedir();
  assert.equal(shortenHome(home), '~');
  assert.equal(shortenHome(join(home, 'work')), `~${join('/', 'work')}`);
  // Not under home at all.
  assert.equal(shortenHome('/var/tmp/session'), '/var/tmp/session');
  // A sibling that merely shares the prefix characters is not shortened.
  assert.equal(shortenHome(home + '-sibling/x'), home + '-sibling/x');
});

test('displayDirectory is the same shortening the footer and status rows use', () => {
  const home = homedir();
  for (const path of [home, join(home, 'a', 'b'), '/elsewhere', home + '-sibling'])
    assert.equal(displayDirectory(path), shortenHome(path), path);
});

test('mid-turn gating: act-now commands, queueable commands, never a refusal', () => {
  // Reads and overlays only — a command joins this list when nothing it does
  // can be observed by the turn that is streaming right now.
  const now = [
    '/status',
    '/settings',
    '/config',
    '/bug',
    '/copy',
    '/hotkeys',
    '/quit',
    // Model/effort selectors open an overlay immediately; the actual switch
    // applies at the next LLM request via the light-path `switchModel`,
    // so the current streaming turn is unaffected.
    '/model',
    '/effort',
    '/effort high',
    // Session metadata actions (archive/restore/pin/unpin): picker opens immediately;
    // the actual mutation runs in runBusy and only touches session metadata in DB,
    // which the running turn never observes.
    '/archive',
    '/restore',
    '/pin',
    '/unpin',
    // Job management: independent of the running turn's session/agent.
    '/ps',
    '/stop',
    // Project trust: picker opens immediately; actual trust mutation is deferred
    // via enqueue to after the current turn (tools may check trust mid-stream).
    '/trust',
    // Session rename: input prompt + metadata mutation, turn doesn't observe.
    '/rename',
    '/name',
    // Import session: input prompt + creates new session, doesn't affect current.
    '/import',
    // Goal DSP: submits prompt which queues behind running turn.
    '/goaldsp',
    // The arm-for-next-turn group. `/loop` queues its continuation through
    // `agent/status`, so it can only fire once the running turn has gone idle;
    // `/vibe` contributes a prompt context read at the *next* assembly, and the
    // running turn's request header is already fixed. Neither can be observed
    // by the turn that is streaming right now.
    '/loop',
    '/loop 5m',
    '/loop off',
    '/loop status',
    '/vibe',
    '/vibe explore',
    '/vibe off',
    // Reload: refreshes plugin packages; tools already resolved for current turn.
    '/reload',
    // Auth: changes credentials for next turn's auth check.
    '/login',
    '/logout',
  ];
  for (const command of now) assert.equal(canRunDuringTurn(command), true, command);
  // Commands that mutate the live agent (cwd/attachments/plan mode/session switch)
  // queue behind the running turn instead of applying underneath it.
  const queue = [
    '/fork',
    '/compact',
    '/new',
    '/resume',
    '/clone',
    '/cd',
    '/file',
    '/permission',
    '/plan',
  ];
  for (const command of queue) {
    assert.equal(canRunDuringTurn(command), false, command);
    // Everything that cannot apply now is queued instead of rejected.
    assert.equal(shouldQueueDuringTurn(command), true, command);
  }
  for (const input of ['', '   ']) {
    assert.equal(shouldQueueDuringTurn(input), false, input);
    assert.equal(canRunDuringTurn(input), false, input);
  }
});

test('isSlashCommand only accepts a leading slash after whitespace', () => {
  for (const input of ['/status', '  /dsh status', '\t/model'])
    assert.equal(isSlashCommand(input), true, input);
  for (const input of ['hello', ' !ls', '!ls', ''])
    assert.equal(isSlashCommand(input), false, input);
});

test('a settled run never echoes an answer it already streamed', () => {
  assert.equal(answerNeedsNotice({ streamed: true, finalResponse: 'hi' }), false);
  assert.equal(answerNeedsNotice({ streamed: false, finalResponse: '' }), false);
  assert.equal(answerNeedsNotice({ streamed: false, finalResponse: 'answer' }), true);
  // A repeated identical answer is suppressed.
  assert.equal(
    answerNeedsNotice({ streamed: false, finalResponse: 'same', lastAssistant: 'same' }),
    false,
  );
});

test('safe readers absorb a Runtime that throws before the deferred rows attach', () => {
  const throwing = {
    get session(): never {
      throw new Error('dspi is still starting');
    },
  } as any;
  assert.equal(safeSessionId(throwing), '');
  assert.equal(safeLeafId(throwing), '0');
  assert.equal(
    safeRead(throwing, () => throwing.selection()),
    undefined,
  );
  // A live runtime answers normally.
  const live = { session: { id: 's-1', seq: 7 }, selection: () => ({ provider: 'p', model: 'm' }) };
  assert.equal(safeSessionId(live as any), 's-1');
  assert.equal(safeLeafId(live as any), '7');
  assert.deepEqual(
    safeRead(live as any, () => live.selection()),
    { provider: 'p', model: 'm' },
  );
});

test('session records map onto the selector view model, defaulting the directory', () => {
  const mapped = toSessionRecords(
    [
      {
        id: 's',
        title: 'T',
        directory: undefined,
        archived: false,
        pinned: true,
        modified: 5,
        messageCount: 2,
      },
    ] as any,
    '/fallback',
  );
  assert.deepEqual(mapped, [
    {
      id: 's',
      title: 'T',
      directory: '/fallback',
      archived: false,
      pinned: true,
      modified: 5,
      messageCount: 2,
    },
  ]);
});

test('config paths honour XDG_CONFIG_HOME so every settings file shares one root', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dspi-helpers-'));
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = dir;
  try {
    const { uiSettingsPath } = await import('../src/interactive-mode/settings-store.ts');
    const { keybindingsConfigPath } = await import('../src/interactive-mode/keybindings.ts');
    assert.equal(uiSettingsPath(), join(dir, 'dspi', 'settings.json'));
    assert.equal(keybindingsConfigPath(), join(dir, 'dspi', 'keybindings.json'));
  } finally {
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
  }
});
