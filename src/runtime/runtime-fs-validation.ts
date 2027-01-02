/**
 * Runtime Fs Validation — filesystem target validation extracted from Runtime class.
 * Handles both real (targetKey/displayPath) and legacy (path/kind) FsTarget shapes.
 * Re-exported from runtime.ts for backward compatibility.
 */

import { ValidationError, detectPathTraversal } from './runtime-validation.ts';

/** Filesystem target validation — richer than runtime-validation.ts: handles
 * both real (targetKey/displayPath) and legacy (path) FsTarget shapes. */
export function validateFsTarget(
  value: unknown,
  paramName: string
): { path: string; kind?: string } {
  if (!value || typeof value !== 'object') {
    throw new ValidationError(`${paramName} must be an object`);
  }
  const target = value as Record<string, unknown>;
  if (isRealFsTarget(target)) return validateRealFsTarget(target, paramName);
  return validateLegacyFsTarget(target, paramName);
}

function isRealFsTarget(target: Record<string, unknown>): boolean {
  return target['targetKey'] !== undefined && target['displayPath'] !== undefined;
}

function validateRealFsTarget(
  target: Record<string, unknown>,
  paramName: string
): { path: string; kind?: string } {
  if (typeof target['displayPath'] !== 'string') {
    throw new ValidationError(`${paramName}.displayPath must be a string`);
  }
  return { path: target['displayPath'], kind: target['kind'] as string | undefined };
}

function validateLegacyFsTarget(
  target: Record<string, unknown>,
  paramName: string
): { path: string; kind?: string } {
  if (
    target['path'] === undefined ||
    target['path'] === null ||
    typeof target['path'] !== 'string'
  ) {
    throw new ValidationError(`${paramName}.path must be a string`);
  }
  if (target['kind'] !== undefined && typeof target['kind'] !== 'string') {
    throw new ValidationError(`${paramName}.kind must be a string if provided`);
  }
  return { path: target['path'], kind: target['kind'] };
}

/** Validate move file operation. */
export function validateMoveFile(source: unknown, destination: unknown): void {
  const src = validateFsTarget(source, 'source');
  const dst = validateFsTarget(destination, 'destination');
  if (src.path === dst.path) {
    throw new ValidationError('source and destination must be different');
  }
  if (detectPathTraversal(src.path) || detectPathTraversal(dst.path)) {
    throw new ValidationError('Path traversal detected');
  }
}
