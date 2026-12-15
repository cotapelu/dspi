import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import {
  OSC133_ZONE_END,
  OSC133_ZONE_FINAL,
  OSC133_ZONE_START,
} from '../src/interactive-mode/components/osc.ts';
import { AssistantMessageComponent } from '../src/interactive-mode/components/assistant-message.ts';
import { UserMessageComponent } from '../src/interactive-mode/components/user-message.ts';

/** Total OSC133 markers in one frame: one start, plus the end/final pair. */
const zoneMarkerCount = (lines: readonly string[]) =>
  // eslint-disable-next-line no-control-regex -- the marker itself is a control character
  lines.reduce((sum, line) => sum + (line.match(/\x1b\]133/g) ?? []).length, 0);

/**
 * `Box.render()` answers a cache hit with the very array it cached, so a
 * component that writes its OSC133 markers into the returned array is writing
 * into the Box's cache. Every frame then stacks one more layer onto the same
 * line — ~24 bytes per frame per message, for the life of the session.
 */
test.each([
  [
    'assistant',
    () => new AssistantMessageComponent({ content: [{ type: 'text', text: 'answer' }] }),
  ],
  ['user', () => new UserMessageComponent('prompt')],
])('%s messages mark their zones once and never accumulate', (_name, make) => {
  const component = make();
  const first = component.render(80);
  assert.equal(zoneMarkerCount(first), 3, 'one zone start plus the end/final pair');

  for (let frame = 0; frame < 500; frame++) component.render(80);

  // Byte-identical output is the invariant: the Box's cached array was handed
  // back untouched, so nothing had a chance to grow.
  assert.deepEqual(component.render(80), first);
  assert.equal(zoneMarkerCount(first), 3);
});

test('a changed message repaints its zones without inheriting the previous ones', () => {
  const component = new AssistantMessageComponent(undefined);
  component.updateContent({ content: [{ type: 'text', text: 'first answer' }] }, false);
  const first = component.render(80);
  assert.equal(zoneMarkerCount(first), 3);
  for (let frame = 0; frame < 200; frame++) component.render(80);
  assert.deepEqual(component.render(80), first);

  component.updateContent({ content: [{ type: 'text', text: 'second answer' }] }, false);
  const changed = component.render(80);
  assert.ok(changed.some((line) => line.includes('second answer')));
  assert.equal(zoneMarkerCount(changed), 3, 'the new output carries exactly one set of markers');
  assert.notDeepEqual(changed, first);
});

test('streaming a long answer does not grow its zoned lines', () => {
  const component = new AssistantMessageComponent(undefined);
  let text = '';
  for (let chunk = 0; chunk < 400; chunk++) {
    text += 'x'.repeat(64);
    component.updateContent({ content: [{ type: 'text', text }] }, chunk < 399);
    // Render at full frame rate: this is what used to feed the cache.
    component.render(80);
    component.render(80);
  }
  const lines = component.render(80);
  assert.equal(zoneMarkerCount(lines), 3);
  for (const line of lines) assert.ok(line.length < 200, `line stays bounded, was ${line.length}`);
});

test('zone markers are the constants the terminal contract declares', () => {
  const component = new UserMessageComponent('prompt');
  const lines = component.render(80);
  assert.ok(lines.some((line) => line.includes(OSC133_ZONE_START)));
  // A one-row body marks first and last on the same line: the end/final pair is
  // written first, so the start ends up between them.
  const marked = lines.filter((line) => line.includes(OSC133_ZONE_END));
  assert.ok(marked.some((line) => line.includes(OSC133_ZONE_END + OSC133_ZONE_FINAL)));
});
