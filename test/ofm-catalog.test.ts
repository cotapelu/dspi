import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import {
  effortMap,
  kiloEffortMap,
  kiloModel,
  opencodeModel,
  safeId,
} from '../src/runtime/custom-providers/ofm-provider/catalog.ts';

/**
 * Behavior contracts for the two keyless catalogs' row mappers.
 *
 * These decide which models the lanes offer and which thinking levels pi may
 * send. The gateway VALIDATES `reasoning_effort` against the declared menu —
 * an undeclared value answers 400 — so a mapper that invents a level breaks
 * every turn on that model. Written RED before the Q-1 extraction.
 */

test('effortMap: xhigh rides max, and max falls back to xhigh, either way', () => {
  const onlyMax = effortMap(['low', 'max']);
  assert.equal(onlyMax.xhigh, 'max', 'xhigh must ride a declared max');
  assert.equal(onlyMax.max, 'max');
  const onlyXhigh = effortMap(['low', 'xhigh']);
  assert.equal(onlyMax.max, 'max');
  assert.equal(onlyXhigh.xhigh, 'xhigh');
  assert.equal(onlyXhigh.max, 'xhigh', 'max must fall back to a declared xhigh');
});

test('effortMap: an undeclared level maps to null so pi refuses to send it', () => {
  const map = effortMap(['low', 'high']);
  assert.equal(map.minimal, null);
  assert.equal(map.low, 'low');
  assert.equal(map.high, 'high');
  assert.equal(map.xhigh, null);
  assert.equal(map.off, null, 'no off rung without none/disabled');
});

test('effortMap: the off rung rides the gateway own none/disabled value', () => {
  assert.equal(effortMap(['none']).off, 'none');
  assert.equal(effortMap(['disabled', 'low']).off, 'none');
});

test('opencodeModel: skips rows the free lane does not serve', () => {
  assert.equal(opencodeModel(null), null);
  assert.equal(opencodeModel({ id: 42 }), null);
  assert.equal(opencodeModel({ id: 'paid-model' }), null, 'a non-free id is not served');
});

test('opencodeModel: skips rows without the chat-completions wire', () => {
  // An id on the wrong wire fails every turn — the mapper must drop it.
  const row = { id: 'glm-5.3-flash-free', api: { '/responses': { base_url: '/x' } } };
  assert.equal(opencodeModel(row), null);
});

test('opencodeModel: the per-id override wins over the listing', () => {
  const row = {
    id: 'deepseek-v4.1-flash-free',
    name: 'DeepSeek Flash',
    api: { 'chat-completions': { base_url: 'https://opencode.ai/inference/openai/v1' } },
    limit: { context: 128000, output: 4096 },
    modalities: { input: ['text', 'image'] },
  };
  const model = opencodeModel(row);
  assert.ok(model !== null);
  assert.equal(model.contextWindow, 1048576, 'the override capacity must win');
  assert.equal(model.maxTokens, 384000);
  assert.deepEqual(model.input, ['text', 'image']);
  assert.equal(model.baseUrl, 'https://opencode.ai/inference/openai/v1');
  assert.equal(model.reasoning, true);
  assert.ok(model.thinkingLevelMap, 'a declared menu must produce a level map');
  assert.equal(model.thinkingLevelMap.low, 'low');
  assert.equal(model.thinkingLevelMap.xhigh, 'max');
});

test('opencodeModel: a -free id with no override gets the family defaults', () => {
  const row = {
    id: 'nemotron-3.5-super-free',
    api: { 'chat-completions': {} },
    modalities: { input: ['text'] },
  };
  const model = opencodeModel(row);
  assert.ok(model !== null);
  assert.deepEqual(model.input, ['text']);
  assert.equal(model.reasoning, false, 'no declared menu means no picker at all');
  assert.equal(model.thinkingLevelMap, undefined);
});

test('opencodeModel: the -vl segment upgrades a family vision answer', () => {
  const row = {
    id: 'nemotron-3.5-vl-free',
    api: { 'chat-completions': {} },
    modalities: { input: ['text'] },
  };
  const model = opencodeModel(row);
  assert.ok(model !== null);
  assert.deepEqual(model.input, ['text', 'image']);
});

test('kiloModel: only free rows with a string id become models', () => {
  assert.equal(kiloModel({ isFree: false, id: 'paid' }), null);
  assert.equal(kiloModel({ isFree: true, id: '   ' }), null);
  assert.equal(kiloModel(null), null);
});

test('kiloModel: the compat block rejects the fields a strict gateway refuses', () => {
  const model = kiloModel({ isFree: true, id: 'openrouter/free', name: 'Auto' });
  assert.ok(model !== null);
  assert.deepEqual(model.compat, { supportsStore: false, maxTokensField: 'max_tokens' });
  assert.equal(model.id, 'openrouter-free', 'ids stay pi-safe');
});

test('kiloEffortMap: a mandatory-reasoning family cannot disable thinking', () => {
  const map = kiloEffortMap({ id: 'stepfun/ai', supported_parameters: ['reasoning'] });
  assert.ok(map !== undefined);
  assert.equal(map.off, null, 'an off request answers 400 on this family');
  assert.equal(map.low, 'low');
});

test('kiloEffortMap: a row without the reasoning parameter has no menu', () => {
  assert.equal(kiloEffortMap({ id: 'kilo-auto/free', supported_parameters: [] }), undefined);
});

test('safeId: the provider separator stays out of ids', () => {
  assert.equal(safeId('openrouter/free'), 'openrouter-free');
  assert.equal(safeId('a:b'), 'a-b');
});
