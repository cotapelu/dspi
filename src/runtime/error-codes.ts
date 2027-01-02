/**
 * Standard runtime error codes (Cycle 7b L1).
 *
 * Every error the runtime layer raises for a known failure carries a stable
 * `code` so callers branch on the code instead of parsing messages.
 */

export const RUNTIME_ERROR_CODES = {
  Validation: 'ERR_VALIDATION',
  NotFound: 'ERR_NOT_FOUND',
  Conflict: 'ERR_CONFLICT',
  Permission: 'ERR_PERMISSION',
  Unavailable: 'ERR_UNAVAILABLE',
  Timeout: 'ERR_TIMEOUT',
  Internal: 'ERR_INTERNAL',
} as const;

export type RuntimeErrorCode = (typeof RUNTIME_ERROR_CODES)[keyof typeof RUNTIME_ERROR_CODES];

/** A runtime-layer error with a stable machine-readable code. */
export class RuntimeError extends Error {
  readonly code: RuntimeErrorCode;

  constructor(code: RuntimeErrorCode, message: string) {
    super(message);
    this.name = 'RuntimeError';
    this.code = code;
  }
}

/** Create a runtime error with a standardized code. */
export function createRuntimeError(code: RuntimeErrorCode, message: string): RuntimeError {
  return new RuntimeError(code, message);
}

/** Type guard: is the value a runtime-layer error? */
export function isRuntimeError(error: unknown): error is RuntimeError {
  return error instanceof RuntimeError;
}
