import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  TTLCache,
  cacheAside,
  MultiLevelCache,
  getGlobalCache,
  deleteGlobalCache,
  clearAllCaches,
} from '../src/utils/cache.js';

describe('TTLCache', () => {
  let cache: TTLCache<string>;

  beforeEach(() => {
    cache = new TTLCache('test', { ttlMs: 1000, maxSize: 3 });
  });

  it('sets and gets values', () => {
    cache.set('key1', 'value1');
    expect(cache.get('key1')).toBe('value1');
  });

  it('returns undefined for missing keys', () => {
    expect(cache.get('missing')).toBeUndefined();
  });

  it('expires entries after TTL', async () => {
    cache.set('key1', 'value1', 50);
    expect(cache.get('key1')).toBe('value1');
    await new Promise((r) => setTimeout(r, 60));
    expect(cache.get('key1')).toBeUndefined();
  });

  it('evicts LRU when at capacity', async () => {
    cache.set('key1', 'value1');
    await new Promise((r) => setTimeout(r, 1));
    cache.set('key2', 'value2');
    await new Promise((r) => setTimeout(r, 1));
    cache.set('key3', 'value3');
    await new Promise((r) => setTimeout(r, 1));
    // Access key1 to make it recently used
    cache.get('key1');
    await new Promise((r) => setTimeout(r, 1));
    // Add key4, should evict key2 (least recently used)
    cache.set('key4', 'value4');
    expect(cache.get('key1')).toBe('value1');
    expect(cache.get('key2')).toBeUndefined(); // evicted
    expect(cache.get('key3')).toBe('value3');
    expect(cache.get('key4')).toBe('value4');
  });

  it('deletes specific keys', () => {
    cache.set('key1', 'value1');
    expect(cache.delete('key1')).toBe(true);
    expect(cache.get('key1')).toBeUndefined();
    expect(cache.delete('key1')).toBe(false);
  });

  it('clears all entries', () => {
    cache.set('key1', 'value1');
    cache.set('key2', 'value2');
    cache.clear();
    expect(cache.get('key1')).toBeUndefined();
    expect(cache.get('key2')).toBeUndefined();
    expect(cache.getStats().size).toBe(0);
  });

  it('invalidates entries matching predicate', () => {
    cache.set('user:1', 'data1');
    cache.set('user:2', 'data2');
    cache.set('post:1', 'data3');
    const count = cache.invalidate((key) => key.startsWith('user:'));
    expect(count).toBe(2);
    expect(cache.get('user:1')).toBeUndefined();
    expect(cache.get('user:2')).toBeUndefined();
    expect(cache.get('post:1')).toBe('data3');
  });

  it('tracks hit/miss statistics', () => {
    cache.set('key1', 'value1');
    cache.get('key1'); // hit
    cache.get('key1'); // hit
    cache.get('missing'); // miss
    cache.get('missing'); // miss
    const stats = cache.getStats();
    expect(stats.hits).toBe(2);
    expect(stats.misses).toBe(2);
    expect(stats.hitRate).toBe(0.5);
  });

  it('calls onEvict callback', () => {
    const onEvict = vi.fn();
    const cacheWithEvict = new TTLCache('test', { ttlMs: 1000, maxSize: 2, onEvict });
    cacheWithEvict.set('key1', 'value1');
    cacheWithEvict.set('key2', 'value2');
    cacheWithEvict.set('key3', 'value3'); // should evict key1
    expect(onEvict).toHaveBeenCalledWith('key1', 'value1');
  });

  it('returns keys', () => {
    cache.set('key1', 'value1');
    cache.set('key2', 'value2');
    const keys = cache.keys();
    expect(keys).toContain('key1');
    expect(keys).toContain('key2');
  });
});

describe('cacheAside', () => {
  it('fetches and caches on miss', async () => {
    const cache = new TTLCache('test', { ttlMs: 1000 });
    const fetcher = vi.fn().mockResolvedValue('fetched-value');

    const result1 = await cacheAside(cache, 'key1', fetcher);
    expect(result1).toBe('fetched-value');
    expect(fetcher).toHaveBeenCalledTimes(1);

    const result2 = await cacheAside(cache, 'key1', fetcher);
    expect(result2).toBe('fetched-value');
    expect(fetcher).toHaveBeenCalledTimes(1); // not called again
  });

  it('uses custom TTL', async () => {
    const cache = new TTLCache('test', { ttlMs: 1000 });
    const fetcher = vi.fn().mockResolvedValue('value');

    await cacheAside(cache, 'key1', fetcher, 50);
    expect(cache.get('key1')).toBe('value');
    await new Promise((r) => setTimeout(r, 60));
    expect(cache.get('key1')).toBeUndefined(); // expired with custom TTL
  });
});

describe('MultiLevelCache', () => {
  it('reads from L1 first', async () => {
    const l1 = new TTLCache<string>('l1');
    l1.set('key1', 'l1-value');
    const l2 = {
      get: vi.fn().mockResolvedValue('l2-value'),
      set: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
    };

    const cache = new MultiLevelCache('test', { l1, l2 });
    const result = await cache.get('key1');
    expect(result).toBe('l1-value');
    expect(l2.get).not.toHaveBeenCalled();
  });

  it('falls back to L2 and promotes to L1', async () => {
    const l1 = new TTLCache<string>('l1');
    const l2 = {
      get: vi.fn().mockResolvedValue('l2-value'),
      set: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
    };

    const cache = new MultiLevelCache('test', { l1, l2 });
    const result = await cache.get('key1');
    expect(result).toBe('l2-value');
    expect(l2.get).toHaveBeenCalledWith('key1');
    expect(l1.get('key1')).toBe('l2-value'); // promoted
  });

  it('writes to both levels', async () => {
    const l1 = new TTLCache<string>('l1');
    const l2 = {
      get: vi.fn().mockResolvedValue(undefined),
      set: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
    };

    const cache = new MultiLevelCache('test', { l1, l2 });
    await cache.set('key1', 'value1');
    expect(l1.get('key1')).toBe('value1');
    expect(l2.set).toHaveBeenCalledWith('key1', 'value1', undefined);
  });

  it('deletes from both levels', async () => {
    const l1 = new TTLCache<string>('l1');
    l1.set('key1', 'value1');
    const l2 = {
      get: vi.fn().mockResolvedValue(undefined),
      set: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
    };

    const cache = new MultiLevelCache('test', { l1, l2 });
    await cache.delete('key1');
    expect(l1.get('key1')).toBeUndefined();
    expect(l2.delete).toHaveBeenCalledWith('key1');
  });
});

describe('Global cache registry', () => {
  beforeEach(() => {
    clearAllCaches();
  });

  it('creates and retrieves global cache', () => {
    const cache1 = getGlobalCache<string>('global-test');
    cache1.set('key1', 'value1');
    const cache2 = getGlobalCache<string>('global-test');
    expect(cache2.get('key1')).toBe('value1');
  });

  it('deletes global cache', () => {
    getGlobalCache('to-delete').set('key1', 'value1');
    expect(deleteGlobalCache('to-delete')).toBe(true);
    expect(deleteGlobalCache('to-delete')).toBe(false);
  });

  it('clears all global caches', () => {
    getGlobalCache('cache1').set('key1', 'value1');
    getGlobalCache('cache2').set('key2', 'value2');
    clearAllCaches();
    expect(getGlobalCache('cache1').get('key1')).toBeUndefined();
    expect(getGlobalCache('cache2').get('key2')).toBeUndefined();
  });
});
