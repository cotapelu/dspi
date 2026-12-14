import { describe, expect, it } from 'vitest';
import { readVibeRecord, renderVibePrompt } from '../src/runtime/vibe-mode.ts';
import type { SessionEvent } from '@deepseek-ai/dsh-session';

describe('renderVibePrompt', () => {
  it('names its own level, so the model can see which latitude it has', () => {
    expect(renderVibePrompt('explore')).toContain('explore');
    expect(renderVibePrompt('build')).toContain('build');
    expect(renderVibePrompt('anything')).toContain('anything');
  });

  it('gives a distinct instruction per level', () => {
    const levels = ['explore', 'build', 'anything'] as const;
    const texts = levels.map(renderVibePrompt);
    expect(new Set(texts).size).toBe(3);
  });

  it('mentions delegation at every level, which is the whole point of the mode', () => {
    for (const level of ['explore', 'build', 'anything'] as const) {
      expect(renderVibePrompt(level)).toMatch(/subagent|delegate/i);
    }
  });
});

describe('readVibeRecord', () => {
  function record(data: unknown, ignorable?: true): SessionEvent {
    return {
      type: 'plugin:dspi/vibe-mode',
      seq: 0,
      time: 1,
      data,
      ignorable,
    } as unknown as SessionEvent;
  }

  it('reads its own record back', () => {
    expect(readVibeRecord(record({ enabled: true, level: 'explore' }, true))).toEqual({
      enabled: true,
      level: 'explore',
    });
  });

  it('refuses an event that is not marked ignorable', () => {
    expect(readVibeRecord(record({ enabled: true, level: 'build' }))).toBeUndefined();
  });

  it('refuses another plugin record type', () => {
    expect(
      readVibeRecord({
        type: 'plugin:dspi/loop-mode',
        seq: 1,
        time: 1,
        data: {},
        ignorable: true,
      } as unknown as SessionEvent),
    ).toBeUndefined();
  });

  it('falls back to the default level when the recorded one is unknown', () => {
    expect(readVibeRecord(record({ enabled: true, level: 'wild' }, true))).toEqual({
      enabled: true,
      level: 'build',
    });
  });

  it('reports disarmed for a record that says so', () => {
    expect(readVibeRecord(record({ enabled: false, level: 'anything' }, true))?.enabled).toBe(
      false,
    );
  });
});
