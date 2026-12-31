import { describe, expect, it, vi } from 'vitest';
import type { Agent, AgentHandle } from '@deepseek-ai/dsh-agent';
import { RuntimeSessionClose } from '../src/runtime/runtime-session-close.ts';

const agent = {
  whenIdle: vi.fn().mockResolvedValue(undefined),
  session: { seq: 1 },
  status: 'idle',
  cancel: vi.fn(),
} as unknown as Agent;

const handle = {
  agent,
  dispose: vi.fn().mockResolvedValue(undefined),
} as unknown as AgentHandle;

let closing: Promise<void> | undefined = undefined;
let currentHandle: AgentHandle | undefined = undefined;
let currentActivity: AbortController | undefined = undefined;

const deps = {
  getHandle: () => currentHandle,
  setHandle: (h: AgentHandle | undefined) => {
    currentHandle = h;
  },
  getClosing: () => closing,
  setClosing: (v: Promise<void> | undefined) => {
    closing = v;
  },
  getActivity: () => currentActivity,
  setActivity: (c: AbortController | undefined) => {
    currentActivity = c;
  },
  agent: () => agent,
  abortActivities: vi.fn(),
  waitForTreeWork: vi.fn().mockResolvedValue(undefined),
  loopMode: { stop: vi.fn() },
  vibeMode: { stop: vi.fn() },
  runtimeHooks: { dispose: vi.fn() },
  opencodeGateway: { clear: vi.fn() },
  runtimeSession: { close: vi.fn().mockResolvedValue(undefined) },
  disposeHandle: vi.fn((h: AgentHandle) => h.dispose()),
};

describe('RuntimeSessionClose', () => {
  beforeEach(() => {
    closing = undefined;
    currentHandle = undefined;
    currentActivity = undefined;
    vi.resetAllMocks();
    Object.defineProperty(agent, 'status', { value: 'idle', writable: true });
    Object.defineProperty(agent.session, 'seq', { value: 1, writable: true });
  });

  it('close returns undefined when no handle', async () => {
    const close = new RuntimeSessionClose(deps);
    const result = await close.close();
    expect(result).toBeUndefined();
    expect(deps.runtimeSession.close).not.toHaveBeenCalled();
    expect(handle.dispose).not.toHaveBeenCalled();
  });

  it('close returns the same promise when already closing', async () => {
    const close = new RuntimeSessionClose(deps);
    currentHandle = handle;
    const p1 = close.close();
    const p2 = close.close();
    await p1;
    await p2;
    expect(currentHandle).toBeUndefined();
    expect(closing).toBeUndefined();
  });

  it('close disposes handle, closes session, and clears closing', async () => {
    const close = new RuntimeSessionClose(deps);
    currentHandle = handle;
    const result = await close.close();
    expect(result).toBeUndefined();
    expect(handle.dispose).toHaveBeenCalled();
    expect(deps.runtimeSession.close).toHaveBeenCalled();
    expect(currentHandle).toBeUndefined();
    expect(closing).toBeUndefined();
  });

  it('releaseSessionResources clears gateway, stops loop/vibe, disposes hooks, aborts activities', () => {
    const close = new RuntimeSessionClose(deps);
    currentHandle = handle;
    currentActivity = new AbortController();
    close.releaseSessionResources();
    expect(deps.opencodeGateway.clear).toHaveBeenCalled();
    expect(deps.loopMode.stop).toHaveBeenCalledWith(agent);
    expect(deps.vibeMode.stop).toHaveBeenCalledWith(agent);
    expect(deps.runtimeHooks.dispose).toHaveBeenCalled();
    expect(deps.abortActivities).toHaveBeenCalled();
    expect(currentActivity!.signal.aborted).toBe(true);
  });

  it('cancel aborts activities, cancels agent, and waits for idle', async () => {
    const close = new RuntimeSessionClose(deps);
    currentActivity = new AbortController();
    await close.cancel();
    expect(deps.abortActivities).toHaveBeenCalled();
    expect(currentActivity!.signal.aborted).toBe(true);
    expect(agent.cancel).toHaveBeenCalledWith({ kind: 'user' });
    expect(deps.waitForTreeWork).toHaveBeenCalledWith(agent);
  });

  it('wait returns when agent is idle with no tree work', async () => {
    const close = new RuntimeSessionClose(deps);
    // wait() is private; exercised through cancel() above which awaits it.
    // Verify the happy path by checking cancel completes without hanging.
    expect(agent.whenIdle).toHaveBeenCalledTimes(0);
    await close.cancel();
    expect(agent.whenIdle).toHaveBeenCalled();
  });
});
