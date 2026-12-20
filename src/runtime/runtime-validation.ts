/**
 * Runtime Validation — validation helpers extracted from Runtime class.
 * Re-exported from runtime.ts for backward compatibility.
 */

/** Validation error for input validation failures. */
export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

/** Validate a string is non-empty and not whitespace-only. */
export function validateNonEmptyString(value: unknown, paramName: string): string {
  if (value === null || value === undefined) {
    throw new ValidationError(`${paramName} is required`);
  }
  if (typeof value !== 'string') {
    throw new ValidationError(`${paramName} must be a string`);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new ValidationError(`${paramName} cannot be empty or whitespace-only`);
  }
  return trimmed;
}

/** Validate an optional string (can be undefined, but not null/empty if provided). */
export function validateOptionalString(value: unknown, paramName: string): string | undefined {
  if (value === undefined) return undefined;
  if (value === null) {
    throw new ValidationError(`${paramName} cannot be null`);
  }
  if (typeof value !== 'string') {
    throw new ValidationError(`${paramName} must be a string`);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new ValidationError(`${paramName} cannot be empty or whitespace-only`);
  }
  return trimmed;
}

/** Validate AbortSignal or undefined. */
export function validateSignal(value: unknown, paramName: string): AbortSignal | undefined {
  if (value === undefined) return undefined;
  if (value === null) {
    throw new ValidationError(`${paramName} cannot be null`);
  }
  if (!(value instanceof AbortSignal)) {
    throw new ValidationError(`${paramName} must be an AbortSignal`);
  }
  return value;
}

/** Validate FsTarget object. */
export function validateFsTarget(
  value: unknown,
  paramName: string
): { path: string; kind?: string } {
  if (!value || typeof value !== 'object') {
    throw new ValidationError(`${paramName} must be an object`);
  }
  const target = value as Record<string, unknown>;
  // Only validate kind if present, allow empty path (service validates)
  if (typeof target.path !== 'string') {
    throw new ValidationError(`${paramName}.path must be a string`);
  }
  if (target.kind !== undefined && typeof target.kind !== 'string') {
    throw new ValidationError(`${paramName}.kind must be a string if provided`);
  }
  return { path: target.path, kind: target.kind as string | undefined };
}

/** Validate positive number. */
export function validatePositiveNumber(value: unknown, paramName: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new ValidationError(`${paramName} must be a positive number`);
  }
  return value;
}

/** Validate non-negative number. */
export function validateNonNegativeNumber(value: unknown, paramName: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new ValidationError(`${paramName} must be a non-negative number`);
  }
  return value;
}

/** Validate range object { offset, length }. */
export function validateRange(
  value: unknown,
  paramName: string
): { offset: number; length: number } {
  if (!value || typeof value !== 'object') {
    throw new ValidationError(`${paramName} must be an object with offset and length`);
  }
  const range = value as Record<string, unknown>;
  if (typeof range.offset !== 'number' || !Number.isFinite(range.offset) || range.offset < 0) {
    throw new ValidationError(`${paramName}.offset must be a non-negative number`);
  }
  if (typeof range.length !== 'number' || !Number.isFinite(range.length) || range.length <= 0) {
    throw new ValidationError(`${paramName}.length must be a positive number`);
  }
  return { offset: range.offset, length: range.length };
}

/** Detect path traversal attempts. */
export function detectPathTraversal(path: string): boolean {
  const normalized = path.replace(/\\/g, '/');
  return normalized.includes('../') || normalized.startsWith('../') || normalized.includes('..\\');
}
