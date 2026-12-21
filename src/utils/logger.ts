/**
 * Structured JSON Logger with Correlation IDs
 *
 * Provides consistent, machine-parseable logging across the application.
 * Includes correlation ID propagation for request tracing.
 */

import { randomUUID } from 'node:crypto';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogContext {
  correlationId?: string;
  component?: string;
  operation?: string;
  userId?: string;
  sessionId?: string;
  requestId?: string;
  [key: string]: unknown;
}

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  context: LogContext;
  error?: {
    name: string;
    message: string;
    stack?: string;
  };
}

export type LogOutput = 'stdout' | 'stderr' | NodeJS.WritableStream;

let globalContext: LogContext = {};
let minLevel: LogLevel = 'info';
let logOutput: LogOutput = 'stdout';
const levelOrder: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };

/** Set global context (e.g., correlationId for a request) */
export function setGlobalContext(ctx: LogContext): void {
  globalContext = { ...globalContext, ...ctx };
}

/** Clear global context (e.g., after request completes) */
export function clearGlobalContext(): void {
  globalContext = {};
}

/** Set minimum log level */
export function setLogLevel(level: LogLevel): void {
  minLevel = level;
}

/** Set log output destination (stdout, stderr, or custom WritableStream) */
export function setLogOutput(output: LogOutput): void {
  logOutput = output;
}

/** Get current log output destination */
export function getLogOutput(): LogOutput {
  return logOutput;
}

/** Generate a new correlation ID */
export function newCorrelationId(): string {
  return randomUUID();
}

/** Get current correlation ID or generate one */
export function getCorrelationId(): string {
  if (!globalContext.correlationId) {
    globalContext.correlationId = newCorrelationId();
  }
  return globalContext.correlationId;
}

/** Create a child logger with additional context */
export function createLogger(baseContext: LogContext = {}) {
  return {
    debug: (message: string, context: LogContext = {}) =>
      log('debug', message, { ...baseContext, ...context }),
    info: (message: string, context: LogContext = {}) =>
      log('info', message, { ...baseContext, ...context }),
    warn: (message: string, context: LogContext = {}) =>
      log('warn', message, { ...baseContext, ...context }),
    error: (message: string, context: LogContext = {}, error?: Error) =>
      log('error', message, { ...baseContext, ...context }, error),
    child: (context: LogContext) => createLogger({ ...baseContext, ...context }),
    withCorrelationId: (correlationId: string) => createLogger({ ...baseContext, correlationId }),
  };
}

function shouldLog(level: LogLevel): boolean {
  return levelOrder[level] >= levelOrder[minLevel];
}

function log(level: LogLevel, message: string, context: LogContext = {}, error?: Error): void {
  if (!shouldLog(level)) return;
  const entry = buildLogEntry(level, message, context, error);
  getOutputStream().write(JSON.stringify(entry) + '\n');
}

function buildLogEntry(
  level: LogLevel,
  message: string,
  context: LogContext,
  error?: Error
): LogEntry {
  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    context: { ...globalContext, ...context },
  };
  if (error) {
    entry.error = { name: error.name, message: error.message, stack: error.stack };
  }
  return entry;
}

function getOutputStream(): NodeJS.WritableStream {
  return logOutput === 'stdout'
    ? process.stdout
    : logOutput === 'stderr'
      ? process.stderr
      : logOutput;
}

/** Default logger instance */
export const logger = createLogger({ component: 'dspi' });

/** Express-style middleware helper for correlation ID propagation */
export function withCorrelationId<T>(correlationId: string, fn: () => T): T {
  const prev = globalContext.correlationId;
  globalContext.correlationId = correlationId;
  try {
    return fn();
  } finally {
    if (prev) globalContext.correlationId = prev;
    else delete globalContext.correlationId;
  }
}

/** Async wrapper with correlation ID */
export async function withCorrelationIdAsync<T>(
  correlationId: string,
  fn: () => Promise<T>
): Promise<T> {
  const prev = globalContext.correlationId;
  globalContext.correlationId = correlationId;
  try {
    return await fn();
  } finally {
    if (prev) globalContext.correlationId = prev;
    else delete globalContext.correlationId;
  }
}
