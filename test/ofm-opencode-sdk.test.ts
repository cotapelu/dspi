import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import {
  PROVIDER_ID,
  lastUserText,
  ofmOpencodeSdkRoutes,
  opencodeSdkModels,
  opencodeSdkProfile,
} from '../src/runtime/custom-providers/ofm-provider/opencode-sdk.ts';
import { OFM_OPENCODE_SDK_MODELS } from '../src/runtime/custom-providers/ofm-opencode-sdk-models.ts';

/**
 * Behavior contracts for the OpenCode SDK lane's offline surface, plus the
 * prompt extraction the session turn depends on.
 *
 * The streaming turn itself needs a live `opencode serve` and is covered by
 * the lane's boot path, not here. What is pinned here: the offline roster and
 * route profile must describe exactly what the live lane serves (a vision-less
 * model must not advertise image input, a non-reasoning model must not offer
 * efforts), and the prompt text must come from the last user message's text
 * parts only. Written RED before the Q-1 extraction.
 */

test('the offline roster is keyless, free, and completes the compat block', () => {
  const models = opencodeSdkModels();
  assert.equal(models.length, OFM_OPENCODE_SDK_MODELS.length);
  for (const model of models) {
    assert.equal(model.provider, 'opencode');
    assert.deepEqual(model.cost, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
    assert.deepEqual(model.compat, { supportsStore: false, maxTokensField: 'max_tokens' });
    assert.ok(model.contextWindow > 0 && model.maxTokens > 0);
  }
});

test('a vision-less model never advertises image input', () => {
  for (const model of opencodeSdkModels())
    if (!model.input.includes('image')) assert.ok(model.input.length === 1);
});

test('a non-reasoning model offers no thinking levels', () => {
  const reasoning = OFM_OPENCODE_SDK_MODELS.filter((m) => m.reasoning);
  assert.ok(reasoning.length > 0, 'the roster is expected to carry reasoning models');
  for (const model of opencodeSdkModels()) {
    const source = OFM_OPENCODE_SDK_MODELS.find((m) => m.id === model.id)!;
    if (source.reasoning) assert.ok(model.thinkingLevelMap, `${model.id} lost its levels`);
    else assert.equal(model.thinkingLevelMap, undefined, `${model.id} invented levels`);
  }
});

test('the profile maps the off rung onto the wire none value', () => {
  const profile = opencodeSdkProfile();
  assert.equal(profile.api, 'openai-completions');
  assert.equal(profile.apiKeyEnv, 'OFM_OPENCODE_SDK_API_KEY');
  const withEfforts = profile.models.find((m: any) => m.reasoningEfforts);
  assert.ok(withEfforts, 'a reasoning model must publish its efforts');
  assert.equal((withEfforts as any).reasoningEfforts.off, 'none');
});

test('the route table is keyed by the provider id', () => {
  const routes = ofmOpencodeSdkRoutes();
  assert.deepEqual(Object.keys(routes), [PROVIDER_ID]);
  assert.deepEqual(routes[PROVIDER_ID], opencodeSdkProfile());
});

test('lastUserText: the last user message text parts, joined by a newline', () => {
  const context = {
    messages: [
      { role: 'user', content: [{ type: 'text', text: 'first' }] },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'one' },
          { type: 'image', image: 'x' },
          { type: 'text', text: 'two' },
        ],
      },
    ],
  } as any;
  assert.equal(lastUserText(context), 'one\ntwo');
});

test('lastUserText: an empty or absent transcript degrades to an empty prompt', () => {
  assert.equal(lastUserText({ messages: [] } as any), '');
  assert.equal(lastUserText({} as any), '');
  assert.equal(lastUserText({ messages: [{ role: 'user', content: [] }] } as any), '');
});

test('lastUserText: a non-array content field is a bug, and fails loudly', () => {
  // The transcript always carries parts; a bare string here would silently
  // send an empty prompt to the gateway, so the stream's catch reports it.
  assert.throws(() => lastUserText({ messages: [{ role: 'user', content: 'plain' }] } as any));
});
