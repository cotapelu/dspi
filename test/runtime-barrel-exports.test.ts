import { describe, expect, it } from 'vitest';

/**
 * Contract tests for the barrel/re-export surface under src/runtime/.
 *
 * These modules contain no logic of their own — they re-export the public API
 * so consumers can import from `./runtime.ts`. The contract is: every named
 * export that exists today must keep existing (identity + defined). Deep
 * behavior lives in the source modules and is covered by their own suites.
 *
 * NO tests just for coverage: this file pins the public export surface, which
 * is a real contract the TUI and plugins depend on.
 */

import {
  FIBER_STATE_ACTIVE,
  LOOP_RECORD_TYPE,
  LOOP_ITERATION_DELAY_MS,
  formatLoopStatus,
  isLoopSource,
  loopLimitReached,
  normalizeConfig,
  readLoopRecord,
  renderLoopPrompt,
  LoopMode,
} from '../src/runtime/loop-mode.ts';
import {
  builtinProviders,
  getBuiltinModels,
  getBuiltinProviders,
} from '../src/runtime/provider-catalog.ts';
import {
  authPromptDisplay,
  parseArguments,
  imageMediaType,
  latestFailure,
  lastEventOf,
  authMethodOptions,
  rememberSelection,
  isProbeDelta,
  mapWithConcurrency,
  toolEventFromSessionEvent,
  ValidationError,
  validateNonEmptyString,
  validateOptionalString,
  validateSignal,
  validatePositiveNumber,
  validateRange,
  detectPathTraversal,
  validateFsTarget,
  validateMoveFile,
  CUSTOM_AUTH_PROVIDERS,
} from '../src/runtime/runtime-exports.ts';

describe('loop-mode barrel exports', () => {
  it('defines every named export', () => {
    expect(FIBER_STATE_ACTIVE).toBeDefined();
    expect(LOOP_RECORD_TYPE).toBeDefined();
    expect(LOOP_ITERATION_DELAY_MS).toBeDefined();
    expect(typeof formatLoopStatus).toBe('function');
    expect(typeof isLoopSource).toBe('function');
    expect(typeof loopLimitReached).toBe('function');
    expect(typeof normalizeConfig).toBe('function');
    expect(typeof readLoopRecord).toBe('function');
    expect(typeof renderLoopPrompt).toBe('function');
    expect(typeof LoopMode).toBe('function'); // class
  });
});

describe('provider-catalog barrel exports', () => {
  it('defines every named export', () => {
    expect(builtinProviders).toBeDefined();
    expect(typeof getBuiltinModels).toBe('function');
    expect(typeof getBuiltinProviders).toBe('function');
  });
});

describe('runtime-exports barrel exports', () => {
  it('defines every named export', () => {
    expect(typeof authPromptDisplay).toBe('function');
    expect(typeof parseArguments).toBe('function');
    expect(typeof imageMediaType).toBe('function');
    expect(typeof latestFailure).toBe('function');
    expect(typeof lastEventOf).toBe('function');
    expect(typeof authMethodOptions).toBe('function');
    expect(typeof rememberSelection).toBe('function');
    expect(typeof isProbeDelta).toBe('function');
    expect(typeof mapWithConcurrency).toBe('function');
    expect(typeof toolEventFromSessionEvent).toBe('function');
    expect(typeof ValidationError).toBe('function'); // class
    expect(typeof validateNonEmptyString).toBe('function');
    expect(typeof validateOptionalString).toBe('function');
    expect(typeof validateSignal).toBe('function');
    expect(typeof validatePositiveNumber).toBe('function');
    expect(typeof validateRange).toBe('function');
    expect(typeof detectPathTraversal).toBe('function');
    expect(typeof validateFsTarget).toBe('function');
    expect(typeof validateMoveFile).toBe('function');
    expect(CUSTOM_AUTH_PROVIDERS).toBeDefined();
  });
});
