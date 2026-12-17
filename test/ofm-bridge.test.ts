import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { messagesToPrompt } from '../src/runtime/custom-providers/ofm-provider/opencode-bridge.ts';

/**
 * Behavior contracts for the OpenAI shim's prompt flattening.
 *
 * The bridge answers plain Chat-Completions from an OpenCode *session* turn,
 * so the messages array has to collapse into one prompt string. System and
 * user roles ride the same flattening because the build agent's own system
 * prompt is what the free-tier gate fingerprints — dropping a role here would
 * change the fingerprint, not just the text. Written RED before the Q-1
 * extraction.
 */

test('a string content rides as-is, joined by a blank line', () => {
  const prompt = messagesToPrompt([
    { role: 'system', content: 'be terse' },
    { role: 'user', content: 'hello' },
  ]);
  assert.equal(prompt, 'be terse\n\nhello');
});

test('a parts array rides only its text parts, other kinds dropped', () => {
  const prompt = messagesToPrompt([
    {
      role: 'user',
      content: [
        { type: 'text', text: 'first' },
        { type: 'image', image: 'x' },
        { type: 'text', text: 'second' },
      ],
    },
  ]);
  assert.equal(prompt, 'first\n\nsecond', 'text parts ride, joined like string content');
});

test('a malformed entry never breaks the flattening', () => {
  const prompt = messagesToPrompt([
    null,
    'nope',
    { role: 'user' },
    { role: 'user', content: [{ type: 'text' }] },
    { role: 'user', content: 'good' },
  ]);
  assert.equal(prompt, 'good');
});

test('an empty conversation flattens to an empty prompt', () => {
  assert.equal(messagesToPrompt([]), '');
});
