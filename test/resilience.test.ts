import { describe, it, expect, vi } from 'vitest';
import {
  withRetry,
  CircuitBreaker,
  withTimeout,
  TimeoutError,
  isTimeoutError,
  withResilience,
  Bulkhead,
} from '../src/utils/resilience.js';

describe('resilience', () => {
  describe('withRetry', () => {
    it('succeeds on first attempt', async () => {
      const fn = vi.fn().mockResolvedValue('success');
      const result = await withRetry(fn, { maxAttempts: 3 });
      expect(result).toBe('success');
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('retries on failure and succeeds', async () => {
      const fn = vi
        .fn()
        .mockRejectedValueOnce(new Error('fail 1'))
        .mockRejectedValueOnce(new Error('fail 2'))
        .mockResolvedValue('success');
      const result = await withRetry(fn, { maxAttempts: 3, baseDelayMs: 10 });
      expect(result).toBe('success');
      expect(fn).toHaveBeenCalledTimes(3);
    });

    it('throws after max attempts', async () => {
      const fn = vi.fn().mockRejectedValue(new Error('always fails'));
      await expect(withRetry(fn, { maxAttempts: 3, baseDelayMs: 10 })).rejects.toThrow(
        'always fails',
      );
      expect(fn).toHaveBeenCalledTimes(3);
    });

    it('uses retryableErrors filter', async () => {
      const fn = vi.fn().mockRejectedValue(new Error('permanent failure'));
      await expect(
        withRetry(fn, {
          maxAttempts: 3,
          baseDelayMs: 10,
          retryableErrors: (e) => e.message.includes('retryable'),
        }),
      ).rejects.toThrow('permanent failure');
      // retryableErrors returns false on first attempt, should throw immediately
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('calls onRetry callback', async () => {
      const onRetry = vi.fn();
      const fn = vi.fn().mockRejectedValueOnce(new Error('fail')).mockResolvedValue('success');
      await withRetry(fn, { maxAttempts: 3, baseDelayMs: 10, onRetry });
      expect(onRetry).toHaveBeenCalledTimes(1);
      expect(onRetry).toHaveBeenCalledWith(expect.any(Error), 1);
    });
  });

  describe('CircuitBreaker', () => {
    it('starts in closed state', () => {
      const cb = new CircuitBreaker('test');
      expect(cb.getState()).toBe('closed');
    });

    it('opens after failure threshold', async () => {
      const cb = new CircuitBreaker('test', { failureThreshold: 3 });
      const fn = vi.fn().mockRejectedValue(new Error('fail'));

      for (let i = 0; i < 3; i++) {
        try {
          await cb.execute(fn);
        } catch {
          // expected
        }
      }

      expect(cb.getState()).toBe('open');
    });

    it('rejects immediately when open', async () => {
      const cb = new CircuitBreaker('test', { failureThreshold: 1 });
      const fn = vi.fn().mockRejectedValue(new Error('fail'));

      await expect(cb.execute(fn)).rejects.toThrow('fail');
      await expect(cb.execute(fn)).rejects.toThrow('Circuit breaker "test" is OPEN');
    });

    it('transitions to half-open after timeout', async () => {
      const cb = new CircuitBreaker('test', { failureThreshold: 1, timeoutMs: 50 });
      const fn = vi.fn().mockRejectedValue(new Error('fail'));

      await expect(cb.execute(fn)).rejects.toThrow('fail');
      expect(cb.getState()).toBe('open');

      await new Promise((r) => setTimeout(r, 60));
      expect(cb.getState()).toBe('half-open');
    });

    it('closes after success threshold in half-open', async () => {
      const cb = new CircuitBreaker('test', {
        failureThreshold: 1,
        successThreshold: 2,
        timeoutMs: 50,
        minHalfOpenDurationMs: 0, // Disable min duration for test
      });
      let shouldFail = true;
      const fn = vi.fn().mockImplementation(() => {
        if (shouldFail) throw new Error('fail');
        return Promise.resolve('success');
      });

      await expect(cb.execute(fn)).rejects.toThrow('fail');
      await new Promise((r) => setTimeout(r, 60));
      expect(cb.getState()).toBe('half-open');

      shouldFail = false;
      await cb.execute(fn);
      expect(cb.getState()).toBe('half-open');
      await cb.execute(fn);
      expect(cb.getState()).toBe('closed');
    });

    it('reopens on failure in half-open', async () => {
      const cb = new CircuitBreaker('test', {
        failureThreshold: 1,
        timeoutMs: 50,
        minHalfOpenDurationMs: 0,
      });
      const fn = vi.fn().mockRejectedValue(new Error('fail'));

      await expect(cb.execute(fn)).rejects.toThrow('fail');
      await new Promise((r) => setTimeout(r, 60));
      expect(cb.getState()).toBe('half-open');

      await expect(cb.execute(fn)).rejects.toThrow('fail');
      expect(cb.getState()).toBe('open');
    });

    it('calls onStateChange callback', async () => {
      const onStateChange = vi.fn();
      const cb = new CircuitBreaker('test', { failureThreshold: 1, onStateChange });
      const fn = vi.fn().mockRejectedValue(new Error('fail'));

      await cb.execute(fn).catch(() => {});
      expect(onStateChange).toHaveBeenCalledWith('open');
    });

    it('resets to closed', async () => {
      const cb = new CircuitBreaker('test', { failureThreshold: 1 });
      const fn = vi.fn().mockRejectedValue(new Error('fail'));

      await expect(cb.execute(fn)).rejects.toThrow('fail');
      expect(cb.getState()).toBe('open');

      cb.reset();
      expect(cb.getState()).toBe('closed');
    });
  });

  describe('withTimeout', () => {
    it('resolves if promise completes in time', async () => {
      const result = await withTimeout(Promise.resolve('success'), { timeoutMs: 1000 });
      expect(result).toBe('success');
    });

    it('rejects with TimeoutError if promise times out', async () => {
      const slowPromise = new Promise((resolve) => setTimeout(() => resolve('slow'), 200));
      await expect(withTimeout(slowPromise, { timeoutMs: 50 })).rejects.toThrow(TimeoutError);
    });

    it('uses custom timeout message', async () => {
      const slowPromise = new Promise((resolve) => setTimeout(() => resolve('slow'), 200));
      await expect(
        withTimeout(slowPromise, { timeoutMs: 50, message: 'Custom timeout' }),
      ).rejects.toThrow('Custom timeout');
    });

    it('isTimeoutError identifies timeout errors', () => {
      expect(isTimeoutError(new TimeoutError('test'))).toBe(true);
      expect(isTimeoutError(new Error('regular'))).toBe(false);
    });
  });

  describe('withResilience', () => {
    it('combines timeout, retry, and circuit breaker', async () => {
      const cb = new CircuitBreaker('test', { failureThreshold: 5 });
      const fn = vi.fn().mockResolvedValue('success');

      const result = await withResilience(fn, {
        timeout: { timeoutMs: 1000 },
        retry: { maxAttempts: 3, baseDelayMs: 10 },
        circuitBreaker: cb,
      });

      expect(result).toBe('success');
    });

    it('works with just retry', async () => {
      const fn = vi.fn().mockRejectedValueOnce(new Error('fail')).mockResolvedValue('success');

      const result = await withResilience(fn, {
        retry: { maxAttempts: 3, baseDelayMs: 10 },
      });

      expect(result).toBe('success');
    });
  });

  describe('Bulkhead', () => {
    it('limits concurrent executions', async () => {
      const bulkhead = new Bulkhead(2);
      let running = 0;
      let maxRunning = 0;

      const fn = async () => {
        running++;
        maxRunning = Math.max(maxRunning, running);
        await new Promise((r) => setTimeout(r, 50));
        running--;
      };

      await Promise.all([
        bulkhead.execute(fn),
        bulkhead.execute(fn),
        bulkhead.execute(fn),
        bulkhead.execute(fn),
      ]);
      expect(maxRunning).toBeLessThanOrEqual(2);
    });

    it('reports running and queued counts', async () => {
      const bulkhead = new Bulkhead(1);
      const fn = async () => {
        await new Promise((r) => setTimeout(r, 50));
      };

      const p1 = bulkhead.execute(fn);
      expect(bulkhead.getRunning()).toBe(1);
      expect(bulkhead.getQueued()).toBe(0);

      const p2 = bulkhead.execute(fn);
      expect(bulkhead.getQueued()).toBe(1);

      await Promise.all([p1, p2]);
      expect(bulkhead.getRunning()).toBe(0);
    });
  });
});
