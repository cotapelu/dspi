/**
 * Resilience Patterns: Retry, Circuit Breaker, Timeout
 *
 * Provides standardized resilience patterns for external I/O operations.
 */

import { logger } from './logger.js';

// Constants for magic numbers
const DEFAULT_CIRCUIT_TIMEOUT_MS = 60000;
const DEFAULT_MIN_HALF_OPEN_DURATION_MS = 30000;
const DEFAULT_SYNC_TIMEOUT_MS = 5000;

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  jitter?: boolean;
  retryableErrors?: (error: Error) => boolean;
  onRetry?: (error: Error, attempt: number) => void;
}

export interface CircuitBreakerOptions {
  failureThreshold?: number;
  successThreshold?: number;
  timeoutMs?: number;
  /** Minimum time in half-open state before allowing re-open (prevents thrashing). Default: 30s. */
  minHalfOpenDurationMs?: number;
  onStateChange?: (state: CircuitState) => void;
}

export type CircuitState = 'closed' | 'open' | 'half-open';

export interface TimeoutOptions {
  timeoutMs: number;
  message?: string;
}

/**
 * Retry with exponential backoff and jitter
 */
export async function withRetry<T>(fn: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  return runWithRetry(fn, options);
}

async function runWithRetry<T>(fn: () => Promise<T>, options: RetryOptions): Promise<T> {
  const {
    maxAttempts = 3,
    baseDelayMs = 1000,
    maxDelayMs = 30000,
    jitter = true,
    retryableErrors = () => true,
    onRetry,
  } = options;
  let lastError: Error | undefined;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (attempt === maxAttempts || !retryableErrors(lastError)) throw lastError;
      await sleep(computeRetryDelay(baseDelayMs, maxDelayMs, jitter, attempt - 1));
      logRetry(attempt, maxAttempts, lastError);
      onRetry?.(lastError, attempt);
    }
  }
  throw lastError!;
}

function logRetry(attempt: number, maxAttempts: number, error: Error): void {
  logger.warn('Operation failed, retrying', { attempt, maxAttempts, error: error.message });
}

function computeRetryDelay(
  baseDelayMs: number,
  maxDelayMs: number,
  jitter: boolean,
  attempt: number
): number {
  const delay = Math.min(baseDelayMs * Math.pow(2, attempt), maxDelayMs);
  return jitter ? delay * (0.5 + Math.random() * 0.5) : delay;
}

/**
 * Circuit Breaker Implementation
 */
export class CircuitBreaker {
  private state: CircuitState = 'closed';
  private failureCount = 0;
  private successCount = 0;
  private lastFailureTime = 0;
  private halfOpenEnterTime = 0;
  private readonly name: string;
  private readonly options: CircuitBreakerOptions;

  constructor(name: string, options: CircuitBreakerOptions = {}) {
    this.name = name;
    this.options = options;
  }

  getState(): CircuitState {
    if (this.state === 'open') {
      const { timeoutMs = DEFAULT_CIRCUIT_TIMEOUT_MS } = this.options;
      if (Date.now() - this.lastFailureTime >= timeoutMs) {
        this.transitionTo('half-open');
      }
    }
    return this.state;
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    const state = this.getState();

    if (state === 'open') {
      throw new Error(`Circuit breaker "${this.name}" is OPEN`);
    }

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      throw error;
    }
  }

  private onSuccess(): void {
    this.failureCount = 0;

    if (this.state === 'half-open') {
      this.successCount++;
      const { successThreshold = 3 } = this.options; // Increased default to 3
      // Prevent thrashing: require minimum time in half-open before closing
      const { minHalfOpenDurationMs = DEFAULT_MIN_HALF_OPEN_DURATION_MS } = this.options;
      if (
        this.successCount >= successThreshold &&
        Date.now() - this.halfOpenEnterTime >= minHalfOpenDurationMs
      ) {
        this.transitionTo('closed');
      }
    }
  }

  private onFailure(): void {
    this.failureCount++;
    this.lastFailureTime = Date.now();

    if (this.state === 'half-open') {
      // Prevent thrashing: require minimum time in half-open before re-opening
      const { minHalfOpenDurationMs = DEFAULT_MIN_HALF_OPEN_DURATION_MS } = this.options;
      if (Date.now() - this.halfOpenEnterTime >= minHalfOpenDurationMs) {
        this.transitionTo('open');
      }
      // If min duration not met, stay in half-open but record failure
      return;
    }

    const { failureThreshold = 5 } = this.options;
    if (this.failureCount >= failureThreshold) {
      this.transitionTo('open');
    }
  }

  private transitionTo(newState: CircuitState): void {
    const oldState = this.state;
    this.state = newState;
    this.successCount = 0;

    if (newState === 'half-open') {
      this.halfOpenEnterTime = Date.now();
    }

    logger.warn('Circuit breaker state change', {
      name: this.name,
      from: oldState,
      to: newState,
    });

    this.options.onStateChange?.(newState);
  }

  reset(): void {
    this.state = 'closed';
    this.failureCount = 0;
    this.successCount = 0;
    this.halfOpenEnterTime = 0;
  }
}

/**
 * Timeout wrapper with AbortController
 */
export function withTimeout<T>(promise: Promise<T>, options: TimeoutOptions): Promise<T> {
  const { timeoutMs, message = `Operation timed out after ${timeoutMs}ms` } = options;

  return new Promise<T>((resolve, reject) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort();
      reject(new TimeoutError(message));
    }, timeoutMs);

    Promise.resolve(promise)
      .then((result) => {
        clearTimeout(timeoutId);
        resolve(result);
      })
      .catch((error) => {
        clearTimeout(timeoutId);
        if (error.name === 'AbortError') {
          reject(new TimeoutError(message));
        } else {
          reject(error);
        }
      });
  });
}

export class TimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TimeoutError';
  }
}

export function isTimeoutError(error: unknown): error is TimeoutError {
  return error instanceof TimeoutError;
}

/**
 * Combined resilience wrapper: timeout + retry + circuit breaker
 */
export interface ResilienceOptions {
  timeout?: TimeoutOptions;
  retry?: RetryOptions;
  circuitBreaker?: CircuitBreaker;
}

export async function withResilience<T>(
  fn: () => Promise<T>,
  options: ResilienceOptions = {}
): Promise<T> {
  const { timeout, retry, circuitBreaker } = options;

  const execute = async (): Promise<T> => {
    if (timeout) {
      return withTimeout(fn(), timeout);
    }
    return fn();
  };

  if (circuitBreaker) {
    return circuitBreaker.execute(() => withRetry(execute, retry));
  }

  return withRetry(execute, retry);
}

/** Sleep utility */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Wrap synchronous I/O in a timeout-enabled promise.
 * Runs the sync function in a microtask and applies timeout.
 * Note: Cannot truly interrupt sync I/O, but provides timeout guard.
 */
export function withSyncTimeout<T>(
  fn: () => T,
  options: TimeoutOptions = { timeoutMs: DEFAULT_SYNC_TIMEOUT_MS }
): Promise<T> {
  const { timeoutMs, message = `Sync I/O timed out after ${timeoutMs}ms` } = options;

  return new Promise<T>((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      reject(new TimeoutError(message));
    }, timeoutMs);

    try {
      const result = fn();
      clearTimeout(timeoutId);
      resolve(result);
    } catch (error) {
      clearTimeout(timeoutId);
      reject(error);
    }
  });
}

/**
 * Retry wrapper for synchronous functions with timeout.
 */
export async function withSyncRetry<T>(
  fn: () => T,
  retryOptions: RetryOptions = {},
  timeoutOptions: TimeoutOptions = { timeoutMs: 5000 }
): Promise<T> {
  return withRetry(() => withSyncTimeout(fn, timeoutOptions), retryOptions);
}

/**
 * Bulkhead pattern - limit concurrent executions
 */
export class Bulkhead {
  private running = 0;
  private readonly queue: Array<() => void> = [];
  private readonly maxConcurrent: number;

  constructor(maxConcurrent: number) {
    this.maxConcurrent = maxConcurrent;
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    if (this.running >= this.maxConcurrent) {
      await this.waitForSlot();
    }

    this.running++;
    try {
      return await fn();
    } finally {
      this.running--;
      this.processQueue();
    }
  }

  private waitForSlot(): Promise<void> {
    return new Promise((resolve) => {
      this.queue.push(resolve);
    });
  }

  private processQueue(): void {
    if (this.queue.length > 0 && this.running < this.maxConcurrent) {
      const next = this.queue.shift()!;
      next();
    }
  }

  getRunning(): number {
    return this.running;
  }

  getQueued(): number {
    return this.queue.length;
  }
}
