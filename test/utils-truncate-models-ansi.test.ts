import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MAX_BYTES,
  DEFAULT_MAX_LINES,
  truncateTail,
} from '../src/interactive-mode/utils/truncate.ts';
import { modelsAreEqual } from '../src/interactive-mode/utils/models-are-equal.ts';
import { stripAnsi, stripAnsiExceptSgr } from '../src/interactive-mode/utils/ansi.ts';
import { generateShareLink } from '../src/interactive-mode/session-share.ts';
import type { Runtime } from '../src/runtime/runtime.ts';
import type { RuntimeOptions } from '../src/runtime/contract.ts';

describe('truncateTail', () => {
  it('keeps short text intact', () => {
    const text = 'a\nb\nc';
    const result = truncateTail(text, { maxLines: DEFAULT_MAX_LINES, maxBytes: DEFAULT_MAX_BYTES });
    expect(result).toEqual({ content: text, truncated: false });
  });

  it('truncates by line count, keeping the tail', () => {
    const text = ['1', '2', '3', '4', '5'].join('\n');
    const result = truncateTail(text, { maxLines: 2, maxBytes: DEFAULT_MAX_BYTES });
    expect(result.truncated).toBe(true);
    expect(result.content).toBe('4\n5');
  });

  it('truncates by byte budget when lines fit', () => {
    const text = 'x'.repeat(10);
    const result = truncateTail(text, { maxLines: DEFAULT_MAX_LINES, maxBytes: 4 });
    expect(result.truncated).toBe(true);
    expect(Buffer.byteLength(result.content, 'utf-8')).toBeLessThanOrEqual(4);
  });
});

describe('modelsAreEqual', () => {
  it('is false when the first model is undefined', () => {
    expect(modelsAreEqual(undefined, { provider: 'p', id: 'i' })).toBe(false);
  });

  it('is true for the same provider and id', () => {
    expect(modelsAreEqual({ provider: 'p', id: 'i' }, { provider: 'p', id: 'i' })).toBe(true);
  });

  it('is false for a different provider or id', () => {
    expect(modelsAreEqual({ provider: 'p', id: 'i' }, { provider: 'q', id: 'i' })).toBe(false);
    expect(modelsAreEqual({ provider: 'p', id: 'i' }, { provider: 'p', id: 'j' })).toBe(false);
  });
});

describe('stripAnsi', () => {
  it('removes CSI and OSC sequences but keeps visible text', () => {
    expect(stripAnsi('\u001b[31mred\u001b[0m\n\u001b]8;;http://x\u0007link\u001b]8;;\u0007')).toBe(
      'red\nlink'
    );
  });
});

describe('stripAnsiExceptSgr', () => {
  it('removes escape sequences, leaving visible text', () => {
    expect(stripAnsiExceptSgr('a\u001b[2Kb')).toBe('ab');
  });
});

describe('generateShareLink', () => {
  const options: RuntimeOptions & { cwd: string } = { cwd: '/tmp' };
  const fakeRuntime = { session: { id: 'sess-1' } } as unknown as Runtime;

  it('uses the explicit session id', async () => {
    const url = await generateShareLink(fakeRuntime, options, 'sess-2');
    expect(url).toContain('#sess-2');
  });

  it('falls back to the runtime session id', async () => {
    const url = await generateShareLink(fakeRuntime, options);
    expect(url).toContain('#sess-1');
  });

  it('throws when there is no session', async () => {
    const noSession = {} as unknown as Runtime;
    await expect(generateShareLink(noSession, options)).rejects.toThrow(
      'No session to share. Run /resume or start a conversation first.'
    );
  });
});
