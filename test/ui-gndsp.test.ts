import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  GNDSP_DELAY_MS,
  armGndsp,
  clearGndspTimer,
  toggleGndsp,
} from '../src/interactive-mode/ui-gndsp.ts';
import type { UIContext } from '../src/interactive-mode/ui-types.ts';

let tempHome: string | undefined;

afterEach(async () => {
  vi.useRealTimers();
  vi.clearAllTimers();
  if (tempHome !== undefined) {
    await rm(tempHome, { recursive: true, force: true });
    tempHome = undefined;
  }
});

function makeCtx(
  overrides: { closing?: boolean; stopping?: boolean; running?: boolean; cwd?: string } = {}
) {
  const raw = {
    gndspOn: false,
    gndspTimer: undefined as ReturnType<typeof setTimeout> | undefined,
    closing: overrides.closing ?? false,
    stopping: overrides.stopping ?? false,
    running: overrides.running ?? false,
    options: { cwd: overrides.cwd ?? '/nonexistent-goal-dir' },
    add: vi.fn(),
  };
  return { ctx: raw as unknown as UIContext, raw };
}

describe('ui-gndsp', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('waits 45 seconds before firing', () => {
    expect(GNDSP_DELAY_MS).toBe(45_000);
  });

  it('clearGndspTimer cancels a pending timer', () => {
    const { ctx } = makeCtx();
    ctx.gndspTimer = setTimeout(() => {}, 1000);
    clearGndspTimer(ctx);
    expect(ctx.gndspTimer).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clearGndspTimer is a no-op without a timer', () => {
    const { ctx } = makeCtx();
    expect(() => clearGndspTimer(ctx)).not.toThrow();
    expect(ctx.gndspTimer).toBeUndefined();
  });

  it('armGndsp schedules the fire callback after the delay', () => {
    const { ctx } = makeCtx();
    armGndsp(ctx);
    expect(ctx.gndspTimer).toBeDefined();
    expect(vi.getTimerCount()).toBe(1);
  });

  it('armGndsp replaces a previously armed timer', () => {
    const { ctx } = makeCtx();
    armGndsp(ctx);
    armGndsp(ctx);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('toggle off clears the timer and reports false', () => {
    const { ctx } = makeCtx({});
    ctx.gndspOn = true;
    armGndsp(ctx);
    expect(toggleGndsp(ctx)).toBe(false);
    expect(ctx.gndspTimer).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('toggle on while idle arms the timer immediately', () => {
    const { ctx } = makeCtx();
    expect(toggleGndsp(ctx)).toBe(true);
    expect(ctx.gndspOn).toBe(true);
    expect(ctx.gndspTimer).toBeDefined();
  });

  it('toggle on mid-turn flips the flag without arming', () => {
    const { ctx } = makeCtx({ running: true });
    expect(toggleGndsp(ctx)).toBe(true);
    expect(ctx.gndspTimer).toBeUndefined();
  });

  it('does not fire while the UI is closing', async () => {
    const { ctx, raw } = makeCtx({ closing: true });
    armGndsp(ctx);
    await vi.advanceTimersByTimeAsync(GNDSP_DELAY_MS);
    expect(raw.add).not.toHaveBeenCalled();
    expect(ctx.gndspTimer).toBeUndefined();
  });

  it('reports a skipped round when no goal file exists', async () => {
    tempHome = await mkdtemp(join(tmpdir(), 'dspi-gndsp-'));
    const { ctx, raw } = makeCtx({ cwd: tempHome });
    armGndsp(ctx);
    await vi.advanceTimersByTimeAsync(GNDSP_DELAY_MS);
    expect(raw.add).toHaveBeenCalledWith(
      'Goal',
      'Auto-continue is on but GNDSP.md (or AUTO-CONTINUE.md) is missing — skipping this round.'
    );
  });

  it('refuses a goal file that starts with a slash', async () => {
    tempHome = await mkdtemp(join(tmpdir(), 'dspi-gndsp-'));
    await writeFile(join(tempHome, 'GNDSP.md'), '/rm -rf /');
    const { ctx, raw } = makeCtx({ cwd: tempHome });
    armGndsp(ctx);
    await vi.advanceTimersByTimeAsync(GNDSP_DELAY_MS);
    expect(raw.add).toHaveBeenCalledWith(
      'Goal',
      'GNDSP file must not start with "/" — it would run as a slash command.'
    );
  });

  // [NOT TESTABLE HERE: the valid-content branch calls the real handleSubmit,
  // which needs the full orchestrator ctx harness — covered by
  // test/credential-probe.test.ts's handleSubmit wiring, not by a timer unit
  // test. The AUTO-CONTINUE.md fallback read shares that terminal branch.]
});
