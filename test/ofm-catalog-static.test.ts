import { describe, expect, it } from 'vitest';
import {
  STATIC_KILO_MODELS,
  STATIC_OPENECODE_MODELS,
  staticKiloModels,
  staticOpencodeModels,
  staticUpstreamIds,
  upstreamIdMap,
} from '../src/runtime/custom-providers/ofm-provider/catalog-static.ts';

/**
 * Behavior tests for the offline model snapshots. The static rosters are the
 * fallback path (a listing that fails while chat still works), so the mapping
 * contracts pinned here are what keeps a keyless turn routable without network.
 */

describe('staticUpstreamIds', () => {
  it('maps every static kilo id to its wire spelling', () => {
    const map = staticUpstreamIds();
    expect(map.size).toBe(STATIC_KILO_MODELS.length);
    expect(map.get('kilo-auto-free')).toBe('kilo-auto/free');
    const nvidia = STATIC_KILO_MODELS.find((row) => row.id === 'nvidia-nemotron-3.5-super-vl-free');
    expect(map.get('nvidia-nemotron-3.5-super-vl-free')).toBe(nvidia?.wire);
  });
});

describe('staticOpencodeModels', () => {
  it('maps vision rows without an effort menu to text+image, no thinking map', () => {
    const models = staticOpencodeModels();
    const pickle = models.find((model) => model.id === 'big-pickle');
    expect(pickle).toMatchObject({
      name: 'Big Pickle',
      reasoning: false,
      input: ['text', 'image'],
      contextWindow: 262144,
      maxTokens: 131072,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    });
    expect(pickle?.thinkingLevelMap).toBeUndefined();
  });

  it('maps effort menus with the pi level map and text-only input', () => {
    const beam = staticOpencodeModels().find((model) => model.id === 'beam-free');
    expect(beam).toMatchObject({ reasoning: true, input: ['text'] });
    expect(beam?.thinkingLevelMap).toMatchObject({
      low: 'low',
      medium: 'medium',
      high: 'high',
      minimal: null,
    });
  });

  it('rides the gateway off rung when the menu declares disabled', () => {
    const nemotron = staticOpencodeModels().find(
      (model) => model.id === 'nemotron-3.5-super-vl-free'
    );
    expect(nemotron?.thinkingLevelMap?.off).toBe('none');
    expect(nemotron?.input).toEqual(['text', 'image']);
  });
});

describe('staticKiloModels', () => {
  it('keeps the strict-gateway compat block and zero costs', () => {
    const models = staticKiloModels();
    const row = models[0];
    expect(row).toMatchObject({
      reasoning: true,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      compat: { supportsStore: false, maxTokensField: 'max_tokens' },
    });
    expect(row.contextWindow).toBe(STATIC_KILO_MODELS[0]?.contextWindow);
    expect(row.maxTokens).toBe(STATIC_KILO_MODELS[0]?.maxTokens);
  });

  it('removes the off rung for mandatory-reasoning families', () => {
    const auto = staticKiloModels().find((model) => model.id === 'kilo-auto-free');
    // canDisable:false — the auto router has no off rung.
    expect(auto?.thinkingLevelMap?.off).toBeNull();
    const normal = staticKiloModels().find(
      (model) => model.id === 'nvidia-nemotron-3.5-super-vl-free'
    );
    expect(normal?.thinkingLevelMap?.off).toBe('off');
    expect(normal?.input).toEqual(['text', 'image']);
  });
});

describe('upstreamIdMap', () => {
  it('maps safe ids back to raw wire ids and skips falsy mappings', () => {
    const rows = [{ id: 'vendor/model:free' }, { id: 'vendor/other:free' }, { id: 'skipped/row' }];
    const map = upstreamIdMap(rows, (row) =>
      row.id === 'skipped/row' ? null : { id: row.id.replaceAll(/[^a-z0-9]/gi, '-') }
    );
    expect(map.get('vendor-model-free')).toBe('vendor/model:free');
    expect(map.get('vendor-other-free')).toBe('vendor/other:free');
    expect(map.has('skipped-row')).toBe(false);
    expect(map.size).toBe(2);
  });

  it('builds an empty map from empty rows', () => {
    expect(upstreamIdMap([], () => ({ id: 'x' })).size).toBe(0);
  });
});

describe('static roster invariants', () => {
  it('every static kilo row carries a wire spelling', () => {
    for (const row of STATIC_KILO_MODELS) {
      expect(typeof row.wire).toBe('string');
      expect(row.wire.length).toBeGreaterThan(0);
    }
  });

  it('the opencode snapshot carries the anonymous big-pickle id', () => {
    expect(STATIC_OPENECODE_MODELS.some((row) => row.id === 'big-pickle')).toBe(true);
  });
});
