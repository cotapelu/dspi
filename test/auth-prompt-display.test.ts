/**
 * authPromptDisplay — the pure half of the auth seam's prompt adapter: it turns
 * a DSH authorization question into what the TUI's login surface renders.
 * Written BEFORE the extraction (TDD, FULL-ORDER §16) so the special cases —
 * the Codex method select relabelling and the trailing-colon trim — are pinned
 * without booting a profile.
 */
import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';

const { authPromptDisplay } = await import('../src/runtime/runtime.ts');

test('a generic question gets the provider label and a trimmed message', () => {
  const display = authPromptDisplay({ kind: 'secret', message: 'DeepSeek API key:' }, 'DeepSeek');
  assert.deepEqual(display, {
    kind: 'secret',
    message: 'DeepSeek API key',
    providerLabel: 'DeepSeek',
  });
});

test('a message that is not a string falls back to "Login"', () => {
  const display = authPromptDisplay({ kind: 'notice', message: 42 }, 'Kilo');
  assert.equal(display.message, 'Login');
  assert.equal(display.providerLabel, 'Kilo');
});

test('the Codex method select is relabelled for humans', () => {
  const display = authPromptDisplay(
    {
      kind: 'select',
      message: 'Select OpenAI Codex login method',
      options: [
        { id: 'browser', label: 'Browser flow' },
        { id: 'device_code', label: 'Device code flow' },
        { id: 'other', label: 'Something else' },
      ],
    },
    'OpenAI Codex',
  );
  assert.equal(display.message, 'How would you like to log in to Codex?');
  assert.deepEqual(display.options, [
    { id: 'browser', label: 'Open a browser', description: 'Log in on this computer' },
    { id: 'device_code', label: 'Use a device code', description: 'Log in from another device' },
    { id: 'other', label: 'Something else', description: undefined },
  ]);
});

test('a select that is not the Codex method keeps its shape and label', () => {
  const display = authPromptDisplay(
    {
      kind: 'select',
      message: 'How would you like to log in to Kilo?',
      options: [{ id: 'oauth', label: 'OAuth' }],
    },
    'Kilo',
  );
  assert.equal(display.message, 'How would you like to log in to Kilo?');
  assert.deepEqual(display.options, [{ id: 'oauth', label: 'OAuth' }]);
  assert.equal(display.providerLabel, 'Kilo');
});
