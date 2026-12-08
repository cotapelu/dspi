import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { validateRoute } from '../src/runtime/catalog.ts';
import { isAuthFailure } from '../src/runtime/runtime.ts';
import {
  canRunDuringTurn,
  isSlashCommand,
  shouldQueueDuringTurn,
} from '../src/interactive-mode/ui.ts';
import { formatNotification, safeText } from '../src/interactive-mode/theme.ts';

test('route validation allows configured providers and rejects missing models', () => {
  assert.throws(() => validateRoute('typo', 'model'));
  assert.deepEqual(validateRoute('codex', 'gpt-test'), {
    provider: 'openai-codex',
    model: 'gpt-test',
  });
  assert.throws(() => validateRoute('opencode', ''));
  assert.deepEqual(validateRoute('custom', 'model', ['patch.yml']), {
    provider: 'custom',
    model: 'model',
  });
});

test('authentication failures are distinguished from routing and network errors', () => {
  assert.equal(isAuthFailure({ code: 'AUTH', message: 'Unauthorized' }), true);
  assert.equal(
    isAuthFailure(Object.assign(new Error('Login required'), { code: 'UNAUTHORIZED' })),
    true,
  );
  assert.equal(isAuthFailure(Object.assign(new Error('Login required'), { status: 401 })), true);
  assert.equal(isAuthFailure(new Error('Connection refused')), false);
  assert.equal(isAuthFailure(null), false);
  assert.equal(
    isAuthFailure({ code: 'PI_AI_ERROR', message: 'Provider is not configured: opencode-go' }),
    true,
  );
  assert.equal(isAuthFailure({ code: 'INVALID_REQUEST', message: 'Missing session ID' }), false);
  assert.equal(isAuthFailure({ code: 'TRANSPORT', message: 'Connection refused' }), false);
});

test('terminal control sequences are removed from displayed text', () => {
  assert.equal(safeText('\x1b[2Jhello\x1b]52;c;YWJj\x07\n日本語\r'), 'hello\n日本語');
});

test('running turns allow pure reads and overlays right now, nothing that mutates the live turn', () => {
  for (const command of [
    // Pure reads.
    '/status',
    '/status extra',
    '/session',
    '/copy',
    '/hotkeys',
    '/debug',
    '/ps',
    '/stop',
    '/stop bash-test',
    '/quit',
    // Overlay panels and external pages: they never touch the running session.
    '/settings',
    '/scoped-models',
    '/config',
    '/tree',
    '/changelog',
    '/bug',
    '/share',
    // RAM-only switch that steers the next turn, never the running one.
    '/gndsp',
  ])
    assert.equal(canRunDuringTurn(command), true, command);
  // Everything the streaming turn can still observe queues instead: it mutates
  // the agent, the route, the cwd, the attachments or the workspace trust.
  for (const input of [
    'hello',
    '/new',
    '/resume',
    '/sessions',
    '/rename',
    '/fork',
    '/archive',
    '/restore',
    '/pin',
    '/unpin',
    '/compact',
    '/model',
    '/effort',
    '/effort high',
    '/cd',
    '/cd /tmp',
    '/file',
    '/file example.ts',
    '/permission',
    '/permission strict',
    '/plan',
    '/plan off',
    '/trust',
    '/statusanything',
    '/mode',
    '/plan write a plan',
  ])
    assert.equal(canRunDuringTurn(input), false, input);
});

test('anything that cannot apply mid-turn queues — commands included, never refused', () => {
  for (const input of ['hello', '  keep going', 'review @src/main.ts', '続けて'])
    assert.equal(shouldQueueDuringTurn(input), true, input);
  // Slash commands used to be refused mid-turn; they now queue so they land at
  // the next idle moment (same socket a plain follow-up already used).
  for (const input of ['/new', '/fork', '/archive', '/compact', '  /dsh status'])
    assert.equal(shouldQueueDuringTurn(input), true, input);
  // The act-now group and empty input still never queue.
  for (const input of ['/status', '/copy', '/settings', '', '   '])
    assert.equal(shouldQueueDuringTurn(input), false, input);
});

test('isSlashCommand recognises commands with leading whitespace only', () => {
  for (const input of ['/status', '  /dsh status', '\t/model'])
    assert.equal(isSlashCommand(input), true, input);
  for (const input of ['hello', ' !ls', '', '   '])
    assert.equal(isSlashCommand(input), false, input);
});

test('notifications without a message show only the label', () => {
  assert.equal(formatNotification('Interrupted', '', false), '✓ interrupted');
  assert.equal(formatNotification('Error', 'Failed', false), '✗ error: Failed');
});
