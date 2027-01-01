import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  cmdGoal,
  cmdGndsp,
  cmdLoop,
  cmdSimpleActions,
  cmdVibe,
} from '../src/interactive-mode/commands-modes.ts';
import { HANDLED } from '../src/interactive-mode/commands-core.ts';
import type { UIContext } from '../src/interactive-mode/ui-types.ts';

let tempHome: string | undefined;

async function makeTempHome(): Promise<string> {
  tempHome = await mkdtemp(join(tmpdir(), 'dspi-modes-'));
  return tempHome;
}

afterEach(async () => {
  vi.useRealTimers();
  vi.clearAllTimers();
  if (tempHome !== undefined) {
    await rm(tempHome, { recursive: true, force: true });
    tempHome = undefined;
  }
});

function makeCtx(
  overrides: {
    gndspOn?: boolean;
    running?: boolean;
    vibeLevel?: string;
    vibeStatus?: { enabled: boolean; level?: string };
    loopStatus?: { enabled: boolean; iteration: number; maxIterations?: number; active: boolean };
  } = {}
) {
  const raw = {
    gndspOn: overrides.gndspOn ?? false,
    gndspTimer: undefined as ReturnType<typeof setTimeout> | undefined,
    running: overrides.running ?? false,
    closing: false,
    stopping: false,
    uiSettings: { vibeLevel: overrides.vibeLevel },
    runtime: {
      vibeStatus: vi.fn().mockReturnValue(overrides.vibeStatus ?? { enabled: false }),
      stopVibe: vi.fn(),
      startVibe: vi.fn(),
      loopStatus: vi
        .fn()
        .mockReturnValue(overrides.loopStatus ?? { enabled: false, iteration: 0, active: false }),
      stopLoop: vi.fn(),
      startLoop: vi.fn(),
    },
    add: vi.fn(),
    openLoopPanel: vi.fn(),
    reloadResources: vi.fn(),
    pickModel: vi.fn(),
    openThinkingSelector: vi.fn(),
    startNewConversation: vi.fn(),
    options: { cwd: '/nonexistent-goal-dir' },
  };
  return { ctx: raw as unknown as UIContext, raw };
}

describe('cmdGndsp', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('ignores other commands', async () => {
    const { ctx } = makeCtx();
    expect(await cmdGndsp(ctx, '/goal')).toBeUndefined();
  });

  it('arms the auto-continue timer on the first toggle', async () => {
    const { ctx, raw } = makeCtx();
    const result = await cmdGndsp(ctx, '/gndsp');
    expect(result).toBe(HANDLED);
    expect(ctx.gndspOn).toBe(true);
    expect(ctx.gndspTimer).toBeDefined();
    expect(raw.add).toHaveBeenCalledWith(
      'Goal',
      'Auto-continue on — after each completed turn, GNDSP.md is submitted as a prompt 45s later.'
    );
  });

  it('disarms and clears the timer on the second toggle', async () => {
    const { ctx, raw } = makeCtx({ gndspOn: true });
    ctx.gndspTimer = setTimeout(() => {}, 45_000);
    await cmdGndsp(ctx, '/gndsp');
    expect(ctx.gndspOn).toBe(false);
    expect(ctx.gndspTimer).toBeUndefined();
    expect(raw.add).toHaveBeenCalledWith('Goal', 'Auto-continue off.');
  });

  it('does not arm mid-turn but still flips the flag', async () => {
    const { ctx, raw } = makeCtx({ running: true });
    await cmdGndsp(ctx, '/gndsp');
    expect(ctx.gndspOn).toBe(true);
    expect(ctx.gndspTimer).toBeUndefined();
    expect(raw.add).toHaveBeenCalledWith(
      'Goal',
      'Auto-continue on — after each completed turn, GNDSP.md is submitted as a prompt 45s later.'
    );
  });
});

describe('cmdVibe', () => {
  it('ignores lookalike commands', async () => {
    const { ctx } = makeCtx();
    expect(await cmdVibe(ctx, '/vibeXYZ')).toBeUndefined();
    expect(await cmdVibe(ctx, '/viber')).toBeUndefined();
  });

  it('reports the off status for a bare /vibe', async () => {
    const { ctx, raw } = makeCtx();
    const result = await cmdVibe(ctx, '/vibe');
    expect(result).toBe(HANDLED);
    expect(raw.add).toHaveBeenCalledWith('Vibe', 'Off.');
  });

  it('reports the enabled status with the level', async () => {
    const { ctx, raw } = makeCtx({ vibeStatus: { enabled: true, level: 'explore' } });
    await cmdVibe(ctx, '/vibe status');
    expect(raw.add).toHaveBeenCalledWith('Vibe', 'On — level explore.');
  });

  it('stops the loop-vibe for off and stop', async () => {
    const off = makeCtx();
    await cmdVibe(off.ctx, '/vibe off');
    expect(off.raw.runtime.stopVibe).toHaveBeenCalled();
    expect(off.raw.add).toHaveBeenCalledWith('Vibe', 'Off.');

    const stop = makeCtx();
    await cmdVibe(stop.ctx, '/vibe stop');
    expect(stop.raw.runtime.stopVibe).toHaveBeenCalled();
  });

  it('persists and starts a remembered level', async () => {
    const dir = await makeTempHome();
    const previousXdg = process.env.XDG_CONFIG_HOME;
    process.env.XDG_CONFIG_HOME = dir;
    try {
      const { ctx, raw } = makeCtx();
      await cmdVibe(ctx, '/vibe build');
      expect(raw.runtime.startVibe).toHaveBeenCalledWith('build');
      expect(ctx.uiSettings.vibeLevel).toBe('build');
      const saved = JSON.parse(await readFile(join(dir, 'dspi', 'settings.json'), 'utf8')) as {
        vibeLevel?: string;
      };
      expect(saved.vibeLevel).toBe('build');
      expect(raw.add).toHaveBeenCalledWith('Vibe', 'On — level build.');
    } finally {
      if (previousXdg === undefined) delete process.env.XDG_CONFIG_HOME;
      else process.env.XDG_CONFIG_HOME = previousXdg;
    }
  });

  it('re-arms the remembered level for a bare /vibe on', async () => {
    const { ctx, raw } = makeCtx({ vibeLevel: 'anything' });
    await cmdVibe(ctx, '/vibe on');
    expect(raw.runtime.startVibe).toHaveBeenCalledWith('anything');
    expect(raw.add).toHaveBeenCalledWith('Vibe', 'On — level anything.');
  });

  it('defaults to build when no level was ever remembered', async () => {
    const { ctx, raw } = makeCtx();
    await cmdVibe(ctx, '/vibe on');
    expect(raw.runtime.startVibe).toHaveBeenCalledWith('build');
  });

  it('shows usage for an unknown token', async () => {
    const { ctx, raw } = makeCtx();
    const result = await cmdVibe(ctx, '/vibe bogus');
    expect(result).toBe(HANDLED);
    expect(raw.add).toHaveBeenCalledWith(
      'Vibe',
      'Usage: /vibe explore | build | anything | on | off.'
    );
  });
});

describe('cmdLoop', () => {
  it('ignores lookalike commands', async () => {
    const { ctx } = makeCtx();
    expect(await cmdLoop(ctx, '/loopx')).toBeUndefined();
  });

  it('prints the off status', async () => {
    const { ctx, raw } = makeCtx();
    const result = await cmdLoop(ctx, '/loop');
    expect(result).toBe(HANDLED);
    expect(raw.add).toHaveBeenCalledWith('Loop', 'Off.');
  });

  it('prints round counts and the queued marker', async () => {
    const { ctx, raw } = makeCtx({
      loopStatus: { enabled: true, iteration: 3, maxIterations: 20, active: true },
    });
    await cmdLoop(ctx, '/loop status');
    expect(raw.add).toHaveBeenCalledWith('Loop', 'On — round 3/20 (round queued).');
  });

  it('omits the budget when no max was set', async () => {
    const { ctx, raw } = makeCtx({ loopStatus: { enabled: true, iteration: 5, active: false } });
    await cmdLoop(ctx, '/loop');
    expect(raw.add).toHaveBeenCalledWith('Loop', 'On — round 5.');
  });

  it('stops the loop for off and stop', async () => {
    const { ctx, raw } = makeCtx();
    await cmdLoop(ctx, '/loop off');
    expect(raw.runtime.stopLoop).toHaveBeenCalled();
    expect(raw.add).toHaveBeenCalledWith('Loop', 'Off.');

    const stop = makeCtx();
    await cmdLoop(stop.ctx, '/loop stop');
    expect(stop.raw.runtime.stopLoop).toHaveBeenCalled();
  });

  it('opens the budget panel for config and setup', async () => {
    const { ctx, raw } = makeCtx();
    await cmdLoop(ctx, '/loop config');
    expect(raw.openLoopPanel).toHaveBeenCalled();

    const setup = makeCtx();
    await cmdLoop(setup.ctx, '/loop setup');
    expect(setup.raw.openLoopPanel).toHaveBeenCalled();
  });

  it('arms a round budget', async () => {
    const { ctx, raw } = makeCtx();
    await cmdLoop(ctx, '/loop 20');
    expect(raw.runtime.startLoop).toHaveBeenCalledWith({ maxIterations: 20 });
    expect(raw.add).toHaveBeenCalledWith('Loop', 'On — 20 rounds.');
  });

  it('arms a wall-clock budget', async () => {
    const { ctx, raw } = makeCtx();
    await cmdLoop(ctx, '/loop 5m');
    expect(raw.runtime.startLoop).toHaveBeenCalledWith({ maxDurationMs: 300_000 });
    expect(raw.add).toHaveBeenCalledWith('Loop', 'On — 300s.');
  });

  it('arms both budgets together', async () => {
    const { ctx, raw } = makeCtx();
    await cmdLoop(ctx, '/loop 20 5m');
    expect(raw.runtime.startLoop).toHaveBeenCalledWith({
      maxIterations: 20,
      maxDurationMs: 300_000,
    });
    expect(raw.add).toHaveBeenCalledWith('Loop', 'On — 20 rounds or 300s.');
  });

  it('shows usage for unparseable budgets', async () => {
    const { ctx, raw } = makeCtx();
    const result = await cmdLoop(ctx, '/loop abc');
    expect(result).toBe(HANDLED);
    expect(raw.add).toHaveBeenCalledWith(
      'Loop',
      'Usage: /loop [rounds] [duration] — e.g. `/loop 20 5m`, `/loop 10`, `/loop 5m`, off.'
    );
  });
});

describe('cmdSimpleActions', () => {
  it('fires each mapped action', async () => {
    const reload = makeCtx();
    expect(await cmdSimpleActions(reload.ctx, '/reload')).toBe(HANDLED);
    expect(reload.raw.reloadResources).toHaveBeenCalled();

    const model = makeCtx();
    expect(await cmdSimpleActions(model.ctx, '/model')).toBe(HANDLED);
    expect(model.raw.pickModel).toHaveBeenCalled();

    const effort = makeCtx();
    expect(await cmdSimpleActions(effort.ctx, '/effort')).toBe(HANDLED);
    expect(effort.raw.openThinkingSelector).toHaveBeenCalled();

    const fresh = makeCtx();
    expect(await cmdSimpleActions(fresh.ctx, '/new')).toBe(HANDLED);
    expect(fresh.raw.startNewConversation).toHaveBeenCalledWith(false);
  });

  it('ignores unknown commands', async () => {
    const { ctx } = makeCtx();
    expect(await cmdSimpleActions(ctx, '/nope')).toBeUndefined();
  });
});

describe('cmdGoal', () => {
  it('reports when no goal file exists', async () => {
    const dir = await makeTempHome();
    const previous = process.cwd();
    process.chdir(dir);
    try {
      const { ctx, raw } = makeCtx();
      const result = await cmdGoal(ctx, '/goaldsp');
      expect(result).toBe(HANDLED);
      expect(raw.add).toHaveBeenCalledWith('Goal', 'Không có nội dung mục tiêu nào.');
    } finally {
      process.chdir(previous);
    }
  });

  it('refuses a goal file that starts with a slash', async () => {
    const dir = await makeTempHome();
    await writeFile(join(dir, 'GOAL.md'), '/etc/passwd');
    const previous = process.cwd();
    process.chdir(dir);
    try {
      const { ctx, raw } = makeCtx();
      const result = await cmdGoal(ctx, '/goaldsp');
      expect(result).toBe(HANDLED);
      expect(raw.add).toHaveBeenCalledWith(
        'Error',
        'Goal file must not start with "/" — it would run as a slash command.'
      );
    } finally {
      process.chdir(previous);
    }
  });

  // [NOT TESTABLE HERE: the submit branch calls the real handleSubmit, which
  // needs the full orchestrator ctx harness — that path is covered by
  // test/credential-probe.test.ts's handleSubmit wiring, not by a command
  // dispatcher unit test.]
});
