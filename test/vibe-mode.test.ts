import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { SessionEvent } from '@deepseek-ai/dsh-session';

vi.mock('@deepseek-ai/dsh-session-store', () => ({
  appendPluginRecord: vi.fn(),
  pluginRecordOf: vi.fn(),
}));
import { appendPluginRecord, pluginRecordOf } from '@deepseek-ai/dsh-session-store';
const mockAppendPluginRecord = vi.mocked(appendPluginRecord);
const mockPluginRecordOf = vi.mocked(pluginRecordOf);

vi.mock('../src/runtime/hook-host.ts', () => {
  const HookHost = vi.fn(function HookHost(_ctx: unknown) {
    this.grant = vi.fn(() => ({ dispose: vi.fn() }));
  });
  return { HookHost };
});
import { HookHost } from '../src/runtime/hook-host.ts';
const mockHookHost = vi.mocked(HookHost);

import {
  VIBE_RECORD_TYPE,
  VibeLevel,
  renderVibePrompt,
  readVibeRecord,
  VibeMode,
} from '../src/runtime/vibe-mode.ts';

function makeAgent(sessionEvents: SessionEvent[] = []): Agent {
  return {
    session: { snapshotEvents: vi.fn(() => sessionEvents) },
  } as unknown as Agent;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('renderVibePrompt', () => {
  it.each([['explore'], ['build'], ['anything']] as [VibeLevel][])(
    'returns prompt text for %s',
    (level) => {
      const text = renderVibePrompt(level);
      expect(typeof text).toBe('string');
      expect(text.length).toBeGreaterThan(0);
    }
  );
});

describe('readVibeRecord', () => {
  it('undefined record → undefined', () => {
    mockPluginRecordOf.mockReturnValue(undefined);
    expect(readVibeRecord({ type: 'x' } as unknown as SessionEvent)).toBeUndefined();
  });

  it('wrong type → undefined', () => {
    mockPluginRecordOf.mockReturnValue({ type: 'other', data: {} });
    expect(readVibeRecord({ type: 'x' } as unknown as SessionEvent)).toBeUndefined();
  });

  it('null / non-object data → undefined', () => {
    mockPluginRecordOf.mockReturnValue({ type: VIBE_RECORD_TYPE, data: null });
    expect(readVibeRecord({ type: 'x' } as unknown as SessionEvent)).toBeUndefined();
    mockPluginRecordOf.mockReturnValue({ type: VIBE_RECORD_TYPE, data: 'string' });
    expect(readVibeRecord({ type: 'x' } as unknown as SessionEvent)).toBeUndefined();
  });

  it.each([['explore'], ['build'], ['anything']] as [VibeLevel][])(
    'valid %s record → parsed',
    (level) => {
      mockPluginRecordOf.mockReturnValue({
        type: VIBE_RECORD_TYPE,
        data: { enabled: true, level },
      });
      expect(readVibeRecord({ type: 'x' } as unknown as SessionEvent)).toEqual({
        enabled: true,
        level,
      });
    }
  );

  it('invalid level → defaults to build', () => {
    mockPluginRecordOf.mockReturnValue({
      type: VIBE_RECORD_TYPE,
      data: { enabled: true, level: 'bogus' as VibeLevel },
    });
    expect(readVibeRecord({ type: 'x' } as unknown as SessionEvent)).toEqual({
      enabled: true,
      level: 'build',
    });
  });

  it('enabled false → enabled false', () => {
    mockPluginRecordOf.mockReturnValue({
      type: VIBE_RECORD_TYPE,
      data: { enabled: false, level: 'build' },
    });
    expect(readVibeRecord({ type: 'x' } as unknown as SessionEvent)).toEqual({
      enabled: false,
      level: 'build',
    });
  });
});

describe('VibeMode', () => {
  it('install is idempotent and returns a disposer', () => {
    const ctx = {} as never;
    const mode = new VibeMode(ctx);
    const d1 = mode.install();
    const d2 = mode.install();
    expect(d1).toBe(d2);
    expect(typeof d1).toBe('function');
    expect(mockHookHost).toHaveBeenCalledTimes(1);
    mode.dispose();
  });

  it('start arms the mode for an agent', () => {
    const ctx = {} as never;
    const mode = new VibeMode(ctx);
    const agent = makeAgent();
    mode.start(agent, 'explore');
    expect(mode.status(agent)).toEqual({ enabled: true, level: 'explore' });
    mode.dispose();
  });

  it('start defaults level to build', () => {
    const ctx = {} as never;
    const mode = new VibeMode(ctx);
    const agent = makeAgent();
    mode.start(agent);
    expect(mode.status(agent)).toEqual({ enabled: true, level: 'build' });
    mode.dispose();
  });

  it('stop disarms the mode', () => {
    const ctx = {} as never;
    const mode = new VibeMode(ctx);
    const agent = makeAgent();
    mode.start(agent, 'anything');
    mode.stop(agent);
    expect(mode.status(agent)).toEqual({ enabled: false, level: 'anything' });
    mode.dispose();
  });

  it('status for unknown agent → disabled build', () => {
    const ctx = {} as never;
    const mode = new VibeMode(ctx);
    expect(mode.status(makeAgent())).toEqual({ enabled: false, level: 'build' });
    mode.dispose();
  });

  it('dispose resets installed so reinstall creates a new grant', () => {
    const ctx = {} as never;
    const mode = new VibeMode(ctx);
    mode.install();
    mode.dispose();
    mode.install();
    expect(mockHookHost).toHaveBeenCalledTimes(2);
    mode.dispose();
  });

  it('manifest declares on/agent lifecycle, contexts and records', () => {
    const ctx = {} as never;
    const mode = new VibeMode(ctx);
    const manifest = mode.manifest();
    expect(typeof manifest.on?.['agent/created']).toBe('function');
    expect(typeof manifest.on?.['agent/disposed']).toBe('function');
    expect(Array.isArray(manifest.contexts)).toBe(true);
    expect(manifest.contexts[0]?.name).toBe('dspi-vibe');
    expect(manifest.records?.[VIBE_RECORD_TYPE]).toEqual({
      enabled: false,
      level: 'build',
    });
    mode.dispose();
  });

  it('persist tolerates a session that cannot append records', () => {
    const ctx = {} as never;
    const mode = new VibeMode(ctx);
    const agent = makeAgent();
    mockAppendPluginRecord.mockImplementation(() => {
      throw new Error('store down');
    });
    expect(() => mode.start(agent, 'build')).not.toThrow();
    mode.dispose();
  });

  it('durableConfig tolerates a session without snapshotEvents', () => {
    const ctx = {} as never;
    const mode = new VibeMode(ctx);
    const agent = makeAgent();
    (agent.session as { snapshotEvents: unknown }).snapshotEvents =
      undefined as unknown as () => SessionEvent[];
    const manifest = mode.manifest();
    manifest.on?.['agent/created']?.({ agent });
    expect(mode.status(agent)).toEqual({ enabled: false, level: 'build' });
    mode.dispose();
  });
});
