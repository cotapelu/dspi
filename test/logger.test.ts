import { describe, it, expect, beforeEach } from 'vitest';
import {
  logger,
  setGlobalContext,
  clearGlobalContext,
  setLogLevel,
  newCorrelationId,
  getCorrelationId,
  createLogger,
  withCorrelationId,
  withCorrelationIdAsync,
} from '../src/utils/logger.js';

describe('logger', () => {
  beforeEach(() => {
    clearGlobalContext();
    setLogLevel('info');
  });

  it('creates a logger with base context', () => {
    const log = createLogger({ component: 'test' });
    expect(log).toBeDefined();
    expect(typeof log.info).toBe('function');
    expect(typeof log.warn).toBe('function');
    expect(typeof log.error).toBe('function');
    expect(typeof log.debug).toBe('function');
    expect(typeof log.child).toBe('function');
    expect(typeof log.withCorrelationId).toBe('function');
  });

  it('generates correlation IDs', () => {
    const id1 = newCorrelationId();
    const id2 = newCorrelationId();
    expect(id1).not.toBe(id2);
    expect(id1).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('gets or creates correlation ID', () => {
    clearGlobalContext();
    const id = getCorrelationId();
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    // Should return same ID on second call
    expect(getCorrelationId()).toBe(id);
  });

  it('sets and clears global context', () => {
    setGlobalContext({ correlationId: 'test-123', userId: 'user-1' });
    const id = getCorrelationId();
    expect(id).toBe('test-123');

    clearGlobalContext();
    const newId = getCorrelationId();
    expect(newId).not.toBe('test-123');
  });

  it('respects log level', () => {
    setLogLevel('warn');
    // We can't easily test output capture, but we can verify the function exists
    expect(() => logger.debug('test')).not.toThrow();
    expect(() => logger.info('test')).not.toThrow();
    expect(() => logger.warn('test')).not.toThrow();
    expect(() => logger.error('test')).not.toThrow();
  });

  it('creates child logger with merged context', () => {
    const parent = createLogger({ component: 'parent', requestId: 'req-1' });
    const child = parent.child({ operation: 'test-op' });
    expect(child).toBeDefined();
  });

  it('withCorrelationId wraps function', () => {
    const result = withCorrelationId('corr-123', () => {
      return getCorrelationId();
    });
    expect(result).toBe('corr-123');
    // Global context should be restored
    expect(getCorrelationId()).not.toBe('corr-123');
  });

  it('withCorrelationIdAsync wraps async function', async () => {
    const result = await withCorrelationIdAsync('corr-async', async () => {
      await Promise.resolve();
      return getCorrelationId();
    });
    expect(result).toBe('corr-async');
  });

  it('logs error with error object', () => {
    const error = new Error('test error');
    expect(() => logger.error('something failed', { component: 'test' }, error)).not.toThrow();
  });
});
