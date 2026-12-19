/**
 * Validation guards for Runtime public delegate methods.
 * Tests for audit finding M3: Missing Input Validation on Public Delegate Methods.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Agent, AgentHandle } from '@deepseek-ai/dsh-agent';
import type { Context } from '@deepseek-ai/cordis';
import { Runtime, ValidationError } from '../src/runtime/runtime.ts';
import type { FsTargetKey } from '@deepseek-ai/dsh-fs';

// Mock fs/promises and path for attach() tests
vi.mock('node:fs/promises', () => ({
  stat: vi.fn().mockResolvedValue({ isFile: () => true, size: 100 }),
  readFile: vi.fn().mockResolvedValue(Buffer.from('test')),
}));
vi.mock('node:path', () => ({
  resolve: vi.fn((...args) => args.join('/')),
  basename: vi.fn((p) => p.split('/').pop()),
}));
vi.mock('node:fs', () => ({}));

// Mock context and agent
function createMockRuntime(): Runtime {
  const mockAgent = {
    model: { current: vi.fn().mockReturnValue({ provider: 'test', model: 'test-model' }) },
    session: { id: 'test-session', seq: 1 },
    status: 'idle',
    cancel: vi.fn(),
    whenIdle: vi.fn().mockResolvedValue(undefined),
  } as unknown as Agent;

  const mockHandle = { agent: mockAgent } as AgentHandle;

  const mockCtx = {
    get: vi.fn(),
    on: vi.fn(),
    effect: vi.fn(),
    workingDirectory: {
      ensure: vi.fn().mockResolvedValue('/tmp'),
      set: vi.fn().mockResolvedValue('/tmp'),
    },
    commands: { list: vi.fn().mockReturnValue([]) },
    llm: {
      resolveModelInfo: vi.fn().mockResolvedValue({
        reasoning: {
          defaultEffort: 'medium',
          efforts: [{ id: 'low' }, { id: 'medium' }, { id: 'high' }],
        },
      }),
    },
    sessionProjections: {
      snapshot: vi.fn().mockReturnValue({
        values: { contextPressure: { contextWindow: 100000, projectedTokens: 50000 } },
      }),
    },
    attachments: {
      admitPromptContent: vi.fn().mockResolvedValue([{ type: 'file', attachment: 'test' }]),
      admitEncodedFile: vi.fn().mockResolvedValue('test'),
    },
  } as unknown as Context;

  const runtime = new Runtime(mockCtx);
  // Bypass handle check for testing
  Object.defineProperty(runtime, 'handle', {
    value: mockHandle,
    writable: true,
    configurable: true,
  });

  return runtime;
}

describe('Runtime Validation Guards', () => {
  let runtime: Runtime;

  beforeEach(() => {
    runtime = createMockRuntime();
  });

  describe('cd()', () => {
    it('should accept valid path', async () => {
      const result = await runtime.cd('/valid/path');
      expect(typeof result).toBe('string');
    });

    it('should accept undefined (use cwd)', async () => {
      const result = await runtime.cd(undefined);
      expect(typeof result).toBe('string');
    });

    it('should reject null', async () => {
      await expect(runtime.cd(null as any)).rejects.toThrow(ValidationError);
    });

    it('should reject empty string', async () => {
      await expect(runtime.cd('')).rejects.toThrow(ValidationError);
    });

    it('should reject whitespace-only string', async () => {
      await expect(runtime.cd('   ')).rejects.toThrow(ValidationError);
    });
  });

  describe('shell()', () => {
    it('should accept valid command', async () => {
      // Mock the shell service
      const mockShell = {
        shell: vi.fn().mockResolvedValue({ exitCode: 0, stdout: '', stderr: '', truncated: false }),
      };
      (runtime as any).runtimeShell = mockShell;

      const result = await runtime.shell('echo hello');
      expect(result.exitCode).toBe(0);
    });

    it('should reject empty command', async () => {
      await expect(runtime.shell('')).rejects.toThrow(ValidationError);
    });

    it('should reject whitespace-only command', async () => {
      await expect(runtime.shell('   ')).rejects.toThrow(ValidationError);
    });

    it('should reject null command', async () => {
      await expect(runtime.shell(null as any)).rejects.toThrow(ValidationError);
    });

    it('should reject invalid timeoutMs (negative)', async () => {
      await expect(runtime.shell('echo test', { timeoutMs: -1 })).rejects.toThrow(ValidationError);
    });

    it('should reject invalid timeoutMs (non-number)', async () => {
      await expect(runtime.shell('echo test', { timeoutMs: 'invalid' as any })).rejects.toThrow(
        ValidationError,
      );
    });

    it('should reject invalid signal (not AbortSignal)', async () => {
      await expect(runtime.shell('echo test', { signal: 'invalid' as any })).rejects.toThrow(
        ValidationError,
      );
    });
  });

  describe('attach()', () => {
    it('should accept valid path (validation only)', async () => {
      const testRuntime = createMockRuntime();
      await expect(testRuntime.attach('/valid/path.txt')).resolves.toBeDefined();
    });

    it('should reject empty path', async () => {
      await expect(runtime.attach('')).rejects.toThrow(ValidationError);
    });

    it('should reject null path', async () => {
      await expect(runtime.attach(null as any)).rejects.toThrow(ValidationError);
    });

    it('should reject path traversal attempts', async () => {
      await expect(runtime.attach('../../../etc/passwd')).rejects.toThrow(ValidationError);
    });
  });

  describe('FsTarget validation (delegate methods)', () => {
    const validTarget = { path: '/test/file.txt', kind: 'file' as const } as any;

    it('should reject null target', async () => {
      await expect(runtime.readTextFs(null as any)).rejects.toThrow(ValidationError);
      await expect(runtime.statFs(null as any)).rejects.toThrow(ValidationError);
      await expect(runtime.writeTextFs(null as any, 'content')).rejects.toThrow(ValidationError);
    });

    it('should reject undefined target', async () => {
      await expect(runtime.readTextFs(undefined as any)).rejects.toThrow(ValidationError);
      await expect(runtime.statFs(undefined as any)).rejects.toThrow(ValidationError);
    });

    it('should reject target without path', async () => {
      await expect(runtime.readTextFs({ kind: 'file' } as any)).rejects.toThrow(ValidationError);
    });

    it('should reject invalid signal (not AbortSignal)', async () => {
      await expect(runtime.readTextFs(validTarget, 'invalid' as any)).rejects.toThrow(
        ValidationError,
      );
      await expect(runtime.statFs(validTarget, 'invalid' as any)).rejects.toThrow(ValidationError);
    });
  });

  describe('writeTextFs/editTextFs/patchTextFs/deleteFileFs/moveFileFs validation', () => {
    const validTarget = {
      targetKey: 'test-key' as FsTargetKey,
      displayPath: '/test/file.txt',
    };

    it('should reject negative maxBytes', async () => {
      await expect(runtime.readBytesFs(validTarget, undefined, -1)).rejects.toThrow(
        ValidationError,
      );
    });

    it('should reject invalid range (negative offset)', async () => {
      await expect(
        runtime.readByteRangeFs(validTarget, { offset: -1, length: 10 }),
      ).rejects.toThrow(ValidationError);
    });

    it('should reject invalid range (negative length)', async () => {
      await expect(runtime.readByteRangeFs(validTarget, { offset: 0, length: -1 })).rejects.toThrow(
        ValidationError,
      );
    });

    it('should reject moveFileFs with same source and destination', async () => {
      await expect(runtime.moveFileFs(validTarget, validTarget, {})).rejects.toThrow(
        ValidationError,
      );
    });
  });
});
