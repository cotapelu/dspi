import { describe, expect, it, vi } from 'vitest';
import type { Agent, AgentHandle } from '@deepseek-ai/dsh-agent';
import type { Context } from '@deepseek-ai/cordis';
import type { Session } from '@deepseek-ai/dsh-session';
import type { AccountLimits } from '../src/utils/limits.ts';
import type { Callbacks, Route, RuntimeOptions } from '../src/runtime/contract.ts';
import type { RuntimeSession } from '../src/runtime/runtime-session.ts';
import { RuntimeSessionOpen } from '../src/runtime/runtime-session-open.ts';

const route: Route = { provider: 'p-1', model: 'm-1' };
const callbacks: Callbacks = {};

const agent = {
  session: { id: 'sess-1' },
} as unknown as Agent;

const session = { id: 'sess-1' } as unknown as Session;

const runtimeSession = {
  switchModel: vi.fn(),
  assertResumeAllowed: vi.fn().mockResolvedValue(undefined),
  open: vi.fn().mockResolvedValue({} as never),
  setHandle: vi.fn(),
  setCallbacks: vi.fn(),
  setLimits: vi.fn(),
};

let connectionFacts: unknown = undefined;
let limits: AccountLimits | undefined = undefined;
let authFailed = false;
let handle: AgentHandle | undefined = undefined;

const deps = {
  ctx: {} as unknown as Context,
  agent: () => agent,
  session: () => session,
  options: { reasoningEffort: undefined } as unknown as RuntimeOptions,
  runtimeSession: runtimeSession as unknown as RuntimeSession,
  getCallbacks: () => callbacks,
  setCallbacks: (c: Callbacks) => {
    Object.assign(callbacks, c);
  },
  getConnectionFacts: () => connectionFacts,
  setConnectionFacts: (v: unknown) => {
    connectionFacts = v;
  },
  getLimits: () => limits,
  setLimits: (v: AccountLimits | undefined) => {
    limits = v;
  },
  getAuthFailed: () => authFailed,
  setAuthFailed: (v: boolean) => {
    authFailed = v;
  },
  getHandle: () => handle,
  setHandle: vi.fn(),
  close: vi.fn().mockResolvedValue(undefined),
  selectModel: vi.fn(),
};

describe('RuntimeSessionOpen', () => {
  beforeEach(() => {
    connectionFacts = undefined;
    limits = undefined;
    authFailed = false;
    handle = undefined;
    vi.resetAllMocks();
    runtimeSession.open.mockResolvedValue({} as never);
    runtimeSession.switchModel.mockReturnValue(undefined);
    runtimeSession.assertResumeAllowed.mockResolvedValue(undefined);
  });

  it('opens a new session and returns its id', async () => {
    const open = new RuntimeSessionOpen(deps);
    const id = await open.open(route, callbacks);
    expect(id).toBe('sess-1');
    expect(deps.close).toHaveBeenCalledTimes(1);
    expect(runtimeSession.open).toHaveBeenCalledWith(route, callbacks, deps.options);
    expect(deps.setHandle).toHaveBeenCalled();
    expect(runtimeSession.setHandle).toHaveBeenCalled();
    expect(runtimeSession.setCallbacks).toHaveBeenCalledWith(callbacks);
    expect(connectionFacts).toBeUndefined();
    expect(limits).toBeUndefined();
    expect(authFailed).toBe(false);
  });

  it('switches model when resuming the same session', async () => {
    const open = new RuntimeSessionOpen(deps);
    const id = await open.open(route, { ...callbacks, resume: 'sess-1' });
    expect(id).toBe('sess-1');
    expect(runtimeSession.switchModel).toHaveBeenCalledWith(route, undefined);
    expect(deps.close).not.toHaveBeenCalled();
    expect(runtimeSession.open).not.toHaveBeenCalled();
  });

  it('asserts resume allowed before opening a resumed session', async () => {
    const open = new RuntimeSessionOpen(deps);
    await open.open(route, { ...callbacks, resume: 'sess-2' });
    expect(runtimeSession.assertResumeAllowed).toHaveBeenCalledWith('sess-2');
  });

  it('passes limits to the session after open', async () => {
    const open = new RuntimeSessionOpen(deps);
    await open.open(route, callbacks);
    expect(runtimeSession.setLimits).toHaveBeenCalledWith(undefined);
  });
});
