import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import {
  getModelSelectorSearchText,
  getDistinctModelName,
  ModelInfo,
} from '../src/interactive-mode/model-search.ts';

test('getModelSelectorSearchText includes provider, id, and name', () => {
  const item: ModelInfo = {
    id: 'gpt-4',
    provider: 'openai',
    name: 'GPT-4 Turbo',
  };
  const result = getModelSelectorSearchText(item);
  // Should include: provider, provider/id, provider id, provider name
  assert.ok(result.includes('openai'));
  assert.ok(result.includes('openai/gpt-4'));
  assert.ok(result.includes('openai gpt-4'));
  assert.ok(result.includes('GPT-4 Turbo'));
});

test('getModelSelectorSearchText works without name', () => {
  const item: ModelInfo = {
    id: 'claude-3-opus',
    provider: 'anthropic',
  };
  const result = getModelSelectorSearchText(item);
  assert.ok(result.includes('anthropic'));
  assert.ok(result.includes('anthropic/claude-3-opus'));
  assert.ok(result.includes('anthropic claude-3-opus'));
  assert.ok(!result.includes('undefined'));
});

test('getModelSelectorSearchText with empty name', () => {
  const item: ModelInfo = {
    id: 'model-1',
    provider: 'provider-1',
    name: '',
  };
  const result = getModelSelectorSearchText(item);
  assert.ok(result.includes('provider-1'));
  assert.ok(result.includes('provider-1/model-1'));
  assert.ok(result.includes('provider-1 model-1'));
});

test('getDistinctModelName returns undefined when name is undefined', () => {
  const item: ModelInfo = { id: 'model-1', provider: 'p1' };
  assert.equal(getDistinctModelName(item), undefined);
});

test('getDistinctModelName returns undefined for empty name', () => {
  const item: ModelInfo = { id: 'model-1', provider: 'p1', name: '' };
  assert.equal(getDistinctModelName(item), undefined);
});

test('getDistinctModelName returns undefined when name only restates ID', () => {
  // Name only restates ID with different casing/separators
  const item: ModelInfo = { id: 'minimax/minimax-m3', provider: 'openrouter', name: 'MiniMax M3' };
  assert.equal(getDistinctModelName(item), undefined);
});

test('getDistinctModelName returns name when it adds distinct words', () => {
  // Name has words not in ID
  const item: ModelInfo = {
    id: 'minimax/minimax-m3',
    provider: 'openrouter',
    name: 'MiniMax M3 [rasmus@openrouter, parasail]',
  };
  const result = getDistinctModelName(item);
  assert.ok(result !== undefined);
  assert.ok(result!.includes('rasmus'));
  assert.ok(result!.includes('parasail'));
});

test('getDistinctModelName handles single character words', () => {
  // Single-character words must match whole ID token
  const item: ModelInfo = {
    id: 'mistral-small-2603',
    provider: 'mistral',
    name: 'Mistral 4', // '4' is not a whole token in 'mistral-small-2603'
  };
  // '4' is not covered by any token in 'mistral-small-2603' (tokens: mistral, small, 2603)
  // So it should return the name
  const result = getDistinctModelName(item);
  assert.equal(result, 'Mistral 4');
});

test('getDistinctModelName returns undefined when name fully covered', () => {
  const item: ModelInfo = {
    id: 'mistral-small-2603',
    provider: 'mistral',
    name: 'Mistral Small 2603', // All words covered by ID tokens
  };
  assert.equal(getDistinctModelName(item), undefined);
});

test('getDistinctModelName handles provider prefix in name', () => {
  const item: ModelInfo = {
    id: 'openai/gpt-4',
    provider: 'openai',
    name: 'OpenAI GPT-4 Turbo',
  };
  // 'openai' and 'gpt' are in ID, 'turbo' is not
  const result = getDistinctModelName(item);
  assert.ok(result !== undefined);
  assert.ok(result!.includes('Turbo'));
});

test('getDistinctModelName case insensitive matching', () => {
  const item: ModelInfo = {
    id: 'MiStRaL/sMaLl',
    provider: 'mistral',
    name: 'Mistral Small',
  };
  // Both should be matched regardless of case
  assert.equal(getDistinctModelName(item), undefined);
});

test('getModelSelectorSearchText format is consistent', () => {
  const item: ModelInfo = {
    id: 'test-model',
    provider: 'test-provider',
    name: 'Test Model',
  };
  const result = getModelSelectorSearchText(item);
  // Format: "provider provider/id provider id name"
  const parts = result.split(' ');
  assert.equal(parts[0], 'test-provider');
  assert.equal(parts[1], 'test-provider/test-model');
  assert.equal(parts[2], 'test-provider');
  assert.equal(parts[3], 'test-model');
});
