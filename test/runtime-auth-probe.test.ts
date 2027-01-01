import { describe, expect, it, vi } from 'vitest';
import type { Context } from '@deepseek-ai/cordis';
import type { ActivitySet } from '../src/runtime/activities.ts';
import { RuntimeAuthProbe, type ProbeHost } from '../src/runtime/runtime-auth-probe.ts';

/**
 * Mock-boundary host: the guard tests below never reach the network, so the
 * activity set only needs add/delete pass-through and authenticate is inert.
 */
function makeHost(agentHandle: () => unknown): ProbeHost {
  return {
    ctx: {} as unknown as Context,
    options: {},
    agentHandle: agentHandle as ProbeHost['agentHandle'],
    activities: {
      add: (controller: AbortController) => controller,
      delete: () => {},
    } as unknown as ActivitySet,
    setAuthFailed: vi.fn(),
    authenticate: vi.fn().mockResolvedValue(undefined),
  };
}

describe('RuntimeAuthProbe connection guards', () => {
  it('refuses the connection probe when no handle is attached', async () => {
    const probe = new RuntimeAuthProbe(makeHost(() => undefined));
    await expect(probe.probeConnection()).rejects.toThrow('No model selected. Run /model.');
  });

  it('refuses the connection probe when the current model is cleared', async () => {
    const handle = { agent: { model: { current: () => undefined }, session: { id: 's-1' } } };
    const probe = new RuntimeAuthProbe(makeHost(() => handle));
    await expect(probe.probeConnection()).rejects.toThrow('No model selected. Run /model.');
  });

  it('releases the tracked activity when the probe refuses', async () => {
    const removed: AbortController[] = [];
    const host: ProbeHost = {
      ctx: {} as unknown as Context,
      options: {},
      agentHandle: () => undefined,
      activities: {
        add: (controller: AbortController) => controller,
        delete: (activity: AbortController) => {
          removed.push(activity);
        },
      } as unknown as ActivitySet,
      setAuthFailed: vi.fn(),
      authenticate: vi.fn().mockResolvedValue(undefined),
    };
    const probe = new RuntimeAuthProbe(host);
    await expect(probe.probeConnection()).rejects.toThrow('No model selected.');
    expect(removed).toHaveLength(1);
  });
});
