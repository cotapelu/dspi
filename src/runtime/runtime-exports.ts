/**
 * Re-exported standalone utilities extracted from runtime.ts.
 *
 * Kept here so `runtime.ts` stays a thin orchestrator: it only imports and
 * re-exports this file, while consumers can still import from `./runtime.ts`
 * for backward compatibility.
 */

export { authPromptDisplay } from './runtime-auth.ts';
export {
  parseArguments,
  imageMediaType,
  latestFailure,
  lastEventOf,
  authMethodOptions,
  rememberSelection,
  isProbeDelta,
  mapWithConcurrency,
  toolEventFromSessionEvent,
} from './runtime-utils.ts';
export type { AuthPrompt, AuthPromptState, ProbeState } from './runtime-utils.ts';

export {
  ValidationError,
  validateNonEmptyString,
  validateOptionalString,
  validateSignal,
  validatePositiveNumber,
  validateRange,
  detectPathTraversal,
} from './runtime-validation.ts';
export { validateFsTarget, validateMoveFile } from './runtime-fs-validation.ts';
export { CUSTOM_AUTH_PROVIDERS } from './runtime-fetch-lanes.ts';
