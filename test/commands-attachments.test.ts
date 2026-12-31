import { describe, expect, it, vi } from 'vitest';
import {
  ValidationError,
  validateTrustAction,
  validateTrustCwd,
  isWorkspaceRegistry,
  cmdTrustApply,
} from '../src/interactive-mode/commands-attachments.ts';
import type { UIContext } from '../src/interactive-mode/ui-types.ts';

const ctx = {
  add: vi.fn(),
  runtime: {
    ctx: {
      get: vi.fn(),
    },
  },
} as unknown as UIContext;

describe('validateTrustAction', () => {
  it('accepts trust', () => {
    expect(validateTrustAction('trust')).toBe('trust');
  });

  it('accepts distrust', () => {
    expect(validateTrustAction('distrust')).toBe('distrust');
  });

  it('rejects invalid action', () => {
    expect(() => validateTrustAction('allow')).toThrow(ValidationError);
    expect(() => validateTrustAction('')).toThrow(ValidationError);
    expect(() => validateTrustAction(undefined)).toThrow(ValidationError);
  });
});

describe('validateTrustCwd', () => {
  it('accepts valid cwd', () => {
    expect(validateTrustCwd('/home/user/project')).toBe('/home/user/project');
    expect(validateTrustCwd('./src')).toBe('./src');
  });

  it('rejects empty/whitespace cwd', () => {
    expect(() => validateTrustCwd('')).toThrow(ValidationError);
    expect(() => validateTrustCwd('   ')).toThrow(ValidationError);
  });

  it('rejects path traversal', () => {
    expect(() => validateTrustCwd('../etc/passwd')).toThrow(ValidationError);
    expect(() => validateTrustCwd('src/../../etc')).toThrow(ValidationError);
    expect(() => validateTrustCwd('..\\etc')).toThrow(ValidationError);
  });
});

describe('isWorkspaceRegistry', () => {
  it('accepts object with set function', () => {
    expect(isWorkspaceRegistry({ set: () => {} })).toBe(true);
  });

  it('rejects object without set', () => {
    expect(isWorkspaceRegistry({ get: () => {} })).toBe(false);
    expect(isWorkspaceRegistry({})).toBe(false);
  });

  it('rejects non-object', () => {
    expect(isWorkspaceRegistry(null)).toBe(false);
    expect(isWorkspaceRegistry(undefined)).toBe(false);
    expect(isWorkspaceRegistry('string')).toBe(false);
    expect(isWorkspaceRegistry(42)).toBe(false);
  });
});

describe('cmdTrustApply', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('ignores non-trust-apply commands', async () => {
    const result = await cmdTrustApply(ctx, '/trust something');
    expect(result).toBeUndefined();
    expect(ctx.add).not.toHaveBeenCalled();
  });

  it('trusts a valid cwd and reports success', async () => {
    const set = vi.fn();
    ctx.runtime.ctx.get = vi.fn().mockReturnValue({ set });
    await cmdTrustApply(ctx, '/trust-apply trust /home/project');
    expect(set).toHaveBeenCalledWith('/home/project', { trusted: true });
    expect(ctx.add).toHaveBeenCalledWith('Trust', 'Dự án được tin tưởng');
  });

  it('distrusts a valid cwd and reports success', async () => {
    const set = vi.fn();
    ctx.runtime.ctx.get = vi.fn().mockReturnValue({ set });
    await cmdTrustApply(ctx, '/trust-apply distrust /home/project');
    expect(set).toHaveBeenCalledWith('/home/project', { trusted: false });
    expect(ctx.add).toHaveBeenCalledWith('Trust', 'Dự án bỏ tin tưởng');
  });

  it('rejects invalid action', async () => {
    await cmdTrustApply(ctx, '/trust-apply allow /home/project');
    expect(ctx.add).toHaveBeenCalledWith(
      'Error',
      expect.stringContaining('Hành động không hợp lệ')
    );
  });

  it('rejects path traversal cwd', async () => {
    await cmdTrustApply(ctx, '/trust-apply trust ../etc');
    expect(ctx.add).toHaveBeenCalledWith('Error', expect.stringContaining('path traversal'));
  });

  it('reports error when workspaceRegistry unavailable', async () => {
    ctx.runtime.ctx.get = vi.fn().mockReturnValue(undefined);
    await cmdTrustApply(ctx, '/trust-apply trust /home/project');
    expect(ctx.add).toHaveBeenCalledWith(
      'Error',
      'Dịch vụ workspace registry chưa sẵn sàng — không thể ghi quyết định trust.'
    );
  });

  it('rejects empty cwd', async () => {
    const set = vi.fn();
    ctx.runtime.ctx.get = vi.fn().mockReturnValue({ set });
    await cmdTrustApply(ctx, '/trust-apply trust   ');
    expect(set).not.toHaveBeenCalled();
    expect(ctx.add).toHaveBeenCalledWith('Error', expect.stringContaining('cwd'));
  });
});
