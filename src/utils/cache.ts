/**
 * TTL Cache with Invalidation
 *
 * Provides in-memory caching with TTL, LRU eviction, and cache-aside pattern support.
 */

import { logger } from './logger.js';

// Constants for magic numbers
const DEFAULT_TTL_MS = 300000; // 5 minutes
const DEFAULT_MAX_SIZE = 1000;
const DEFAULT_CLEANUP_INTERVAL_MS = 60000; // 1 minute

export interface CacheOptions<T> {
  ttlMs?: number;
  maxSize?: number;
  onEvict?: (key: string, value: T) => void;
}

export interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  createdAt: number;
  accessCount: number;
  lastAccessedAt: number;
}

export interface CacheStats {
  size: number;
  maxSize: number;
  hits: number;
  misses: number;
  hitRate: number;
  evictions: number;
}

/**
 * TTL Cache with LRU eviction
 */
export class TTLCache<T> {
  private cache = new Map<string, CacheEntry<T>>();
  private hits = 0;
  private misses = 0;
  private evictions = 0;
  private cleanupInterval: ReturnType<typeof setInterval> | null = null;

  constructor(name: string, options: CacheOptions<T> = {}) {
    this.name = name;
    this.options = options;
    const { ttlMs = DEFAULT_TTL_MS, maxSize = DEFAULT_MAX_SIZE } = options;
    this.options.ttlMs = ttlMs;
    this.options.maxSize = maxSize;

    // Periodic cleanup of expired entries
    this.cleanupInterval = setInterval(
      () => this.cleanup(),
      Math.min(ttlMs, DEFAULT_CLEANUP_INTERVAL_MS)
    );
  }

  private readonly name: string;
  private readonly options: CacheOptions<T>;

  /** Destroy the cache and clear the cleanup interval */
  destroy(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    this.clear();
  }

  /** Get value from cache */
  get(key: string): T | undefined {
    const entry = this.cache.get(key);
    if (!entry) {
      this.misses++;
      return undefined;
    }

    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      this.misses++;
      return undefined;
    }

    entry.accessCount++;
    entry.lastAccessedAt = Date.now();
    this.hits++;
    return entry.value;
  }

  /** Set value in cache */
  set(key: string, value: T, ttlMs?: number): void {
    const now = Date.now();
    const ttl = ttlMs ?? this.options.ttlMs ?? DEFAULT_TTL_MS;

    // Evict if at capacity
    if (this.cache.size >= (this.options.maxSize ?? DEFAULT_MAX_SIZE) && !this.cache.has(key)) {
      this.evictLRU();
    }

    this.cache.set(key, {
      value,
      expiresAt: now + ttl,
      createdAt: now,
      accessCount: 0,
      lastAccessedAt: now,
    });
  }

  /** Delete specific key */
  delete(key: string): boolean {
    return this.cache.delete(key);
  }

  /** Clear all entries */
  clear(): void {
    this.cache.clear();
    this.hits = 0;
    this.misses = 0;
    this.evictions = 0;
  }

  /** Invalidate entries matching predicate */
  invalidate(predicate: (key: string, value: T) => boolean): number {
    let count = 0;
    for (const [key, entry] of this.cache.entries()) {
      if (predicate(key, entry.value)) {
        this.cache.delete(key);
        count++;
      }
    }
    return count;
  }

  /** Get cache statistics */
  getStats(): CacheStats {
    const total = this.hits + this.misses;
    return {
      size: this.cache.size,
      maxSize: this.options.maxSize ?? 1000,
      hits: this.hits,
      misses: this.misses,
      hitRate: total > 0 ? this.hits / total : 0,
      evictions: this.evictions,
    };
  }

  /** Get all keys (for debugging) */
  keys(): string[] {
    return Array.from(this.cache.keys());
  }

  private evictLRU(): void {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;

    for (const [key, entry] of this.cache.entries()) {
      if (entry.lastAccessedAt < oldestTime) {
        oldestTime = entry.lastAccessedAt;
        oldestKey = key;
      }
    }

    if (oldestKey) {
      const entry = this.cache.get(oldestKey);
      if (entry) {
        this.options.onEvict?.(oldestKey, entry.value);
      }
      this.cache.delete(oldestKey);
      this.evictions++;
    }
  }

  private cleanup(): void {
    const now = Date.now();
    let cleaned = 0;
    for (const [key, entry] of this.cache.entries()) {
      if (now > entry.expiresAt) {
        this.cache.delete(key);
        cleaned++;
      }
    }
    if (cleaned > 0) {
      logger.debug('Cache cleanup', { cache: this.name, cleaned, remaining: this.cache.size });
    }
  }
}

/**
 * Cache-aside pattern helper
 */
export async function cacheAside<T>(
  cache: TTLCache<T>,
  key: string,
  fetcher: () => Promise<T>,
  ttlMs?: number
): Promise<T> {
  const cached = cache.get(key);
  if (cached !== undefined) {
    return cached;
  }

  const value = await fetcher();
  cache.set(key, value, ttlMs);
  return value;
}

/**
 * Multi-level cache (L1: memory, L2: external)
 */
export interface MultiLevelCacheOptions<T> {
  l1?: TTLCache<T>;
  l2?: {
    get: (key: string) => Promise<T | undefined>;
    set: (key: string, value: T, ttlMs?: number) => Promise<void>;
    delete: (key: string) => Promise<void>;
  };
}

export class MultiLevelCache<T> {
  constructor(name: string, options: MultiLevelCacheOptions<T>) {
    this.name = name;
    this.options = options;
  }

  private readonly name: string;
  private readonly options: MultiLevelCacheOptions<T>;

  async get(key: string): Promise<T | undefined> {
    // Try L1
    if (this.options.l1) {
      const l1Value = this.options.l1.get(key);
      if (l1Value !== undefined) return l1Value;
    }

    // Try L2
    if (this.options.l2) {
      const l2Value = await this.options.l2.get(key);
      if (l2Value !== undefined) {
        // Promote to L1
        this.options.l1?.set(key, l2Value);
        return l2Value;
      }
    }

    return undefined;
  }

  async set(key: string, value: T, ttlMs?: number): Promise<void> {
    if (this.options.l1) {
      this.options.l1.set(key, value, ttlMs);
    }
    if (this.options.l2) {
      await this.options.l2.set(key, value, ttlMs);
    }
  }

  async delete(key: string): Promise<void> {
    if (this.options.l1) {
      this.options.l1.delete(key);
    }
    if (this.options.l2) {
      await this.options.l2.delete(key);
    }
  }
}

/** Global cache registry */
const globalCaches = new Map<string, TTLCache<unknown>>();

export function getGlobalCache<T>(name: string, options?: CacheOptions<T>): TTLCache<T> {
  if (!globalCaches.has(name)) {
    const cache = new TTLCache(name, options);
    globalCaches.set(name, cache as TTLCache<unknown>);
  }
  return globalCaches.get(name) as TTLCache<T>;
}

export function deleteGlobalCache(name: string): boolean {
  return globalCaches.delete(name);
}

export function clearAllCaches(): void {
  for (const cache of globalCaches.values()) {
    cache.destroy();
  }
  globalCaches.clear();
}
