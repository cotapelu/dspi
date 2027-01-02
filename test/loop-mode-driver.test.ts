import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { Agent, PreStepDecision } from '@deepseek-ai/dsh-agent';
import type { Context } from '@deepseek-ai/cordis';
import type { Session, SessionEvent, UserMessage } from '@deepseek-ai/dsh-session';
import { createUserMessage } from '@deepseek-ai/dsh-llm/message';

vi.mock('@deepseek-ai/dsh-session-store', () => ({
  appendPluginRecord: vi.fn(() => 1),
  pluginRecordOf: vi.fn(
    (event: {
      ignorable?: boolean;
      type?: string;
      seq?: number;
      time?: number;
      data?: unknown;
    }) => {
      if (event.ignorable === true && event.type === 'plugin:dspi/loop-mode') {
        return { type: event.type, seq: event.seq ?? 0, time: event.time ?? 0, data: event.data };
      }
      return undefined;
    }
  ),
}));

import { appendPluginRecord } from '@deepseek-ai/dsh-session-store';
import { LOOP_RECORD_TYPE, LoopMode, renderLoopPrompt } from '../src/runtime/loop-mode.ts';
import type { LoopConfig } from '../src/runtime/loop-mode.ts';

const mockAppend = vi.mocked(appendPluginRecord);

interface FakeAgent {
  id: string;
  status: 'idle' | 'running';
  session: { id: string; snapshotEvents: () => SessionEvent[] };
  inbox: {
    nextStep: UserMessage[];
    nextTurn: UserMessage[];
    remove: ReturnType<typeof vi.fn>;
    prepend: ReturnType<typeof vi.fn>;
  };
  followup: ReturnType<typeof vi.fn>;
}

interface Harness {
  agent: FakeAgent;
  asAgent: Agent;
  session: Session;
  ctx: {
    fiber: { state: number };
    logger: { info: ReturnType<typeof vi.fn>; warn: ReturnType<typeof vi.fn> } | undefined;
    agents: {
      get: ReturnType<typeof vi.fn>;
      withoutInitiator: ReturnType<typeof vi.fn>;
    };
    on: ReturnType<typeof vi.fn>;
  };
  mode: LoopMode;
  listeners: Map<string, unknown>;
}

function makeHarness(events: SessionEvent[] = []): Harness {
  const session = { id: 'agent-1', snapshotEvents: vi.fn(() => events) };
  const agent: FakeAgent = {
    id: 'agent-1',
    status: 'idle',
    session,
    inbox: { nextStep: [], nextTurn: [], remove: vi.fn(), prepend: vi.fn() },
    followup: vi.fn(),
  };
  const listeners = new Map<string, unknown>();
  const ctx = {
    fiber: { state: 2 },
    logger: { info: vi.fn(), warn: vi.fn() },
    agents: {
      get: vi.fn((id: string) => (id === agent.id ? agent : undefined)),
      withoutInitiator: vi.fn((fn: () => unknown) => fn()),
    },
    on: vi.fn((name: string, handler: unknown) => {
      listeners.set(name, handler);
      return () => {
        listeners.delete(name);
      };
    }),
  };
  const mode = new LoopMode(ctx as unknown as Context);
  return {
    agent,
    asAgent: agent as unknown as Agent,
    session: session as unknown as Session,
    ctx,
    mode,
    listeners,
  };
}

function humanMessage(text = 'hi'): UserMessage {
  return createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } });
}

function loopRecord(config: LoopConfig): SessionEvent {
  return {
    type: LOOP_RECORD_TYPE,
    seq: 1,
    time: 1,
    ignorable: true,
    data: { enabled: true, config },
  } as unknown as SessionEvent;
}

function userEvent(round: number): SessionEvent {
  return {
    type: 'user/message',
    data: { content: [], source: { kind: 'dspi-loop', round } },
  } as unknown as SessionEvent;
}

function turnEndEvent(kind: 'completed' | 'error' | 'cancelled'): SessionEvent {
  return { type: 'turn/end', data: { reason: { kind } } } as unknown as SessionEvent;
}

/** Arm the loop while the agent is busy, then wake it: one round is reserved. */
function armedReservation(h: Harness, config: LoopConfig = {}): UserMessage {
  h.agent.status = 'running';
  h.mode.start(h.asAgent, config);
  h.agent.status = 'idle';
  h.mode.onAgentStatus(h.asAgent, 'idle');
  const message = h.agent.followup.mock.calls.at(-1)?.[0] as UserMessage;
  return message;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('LoopMode install / dispose', () => {
  it('wires every manifest listener once and returns the same disposer', () => {
    const h = makeHarness();
    const first = h.mode.install();
    const second = h.mode.install();
    expect(second).toBe(first);
    expect(h.listeners.size).toBe(9);
    expect(h.listeners.has('agent/pre-step')).toBe(true);
    expect(h.listeners.has('session/event')).toBe(true);
    first();
    expect(h.listeners.size).toBe(0);
  });

  it('dispose drops installed listeners and per-agent state', () => {
    const h = makeHarness();
    h.agent.status = 'running';
    h.mode.start(h.asAgent);
    h.mode.dispose();
    expect(h.listeners.size).toBe(0);
    expect(h.mode.status(h.asAgent)).toEqual({
      enabled: false,
      iteration: 0,
      maxIterations: undefined,
      elapsedMs: undefined,
      active: false,
    });
  });

  it('can be installed again after dispose', () => {
    const h = makeHarness();
    h.mode.install()();
    h.mode.install();
    expect(h.listeners.size).toBe(9);
  });
});

describe('LoopMode start', () => {
  it('persists the enabled config and queues round 1 when the agent is idle', () => {
    const h = makeHarness();
    h.mode.start(h.asAgent, { maxIterations: 3 });
    expect(mockAppend).toHaveBeenCalledWith(h.session, LOOP_RECORD_TYPE, {
      enabled: true,
      config: { maxIterations: 3 },
    });
    const message = h.agent.followup.mock.calls[0]?.[0] as UserMessage;
    expect(message.source).toEqual({ kind: 'dspi-loop', round: 1 });
    expect(message.content).toEqual([{ type: 'text', text: renderLoopPrompt(1) }]);
    const status = h.mode.status(h.asAgent);
    expect(status.enabled).toBe(true);
    expect(status.iteration).toBe(0);
    expect(status.maxIterations).toBe(3);
    expect(status.active).toBe(true);
    expect(typeof status.elapsedMs).toBe('number');
  });

  it('does not queue a round while the agent is running', () => {
    const h = makeHarness();
    h.agent.status = 'running';
    h.mode.start(h.asAgent, { maxIterations: 3 });
    expect(h.agent.followup).not.toHaveBeenCalled();
    expect(h.mode.status(h.asAgent).active).toBe(false);
  });

  it('re-arming restarts the round budget', () => {
    const h = makeHarness();
    h.mode.start(h.asAgent, { maxIterations: 3 });
    h.mode.onSessionEvent(h.session, userEvent(2));
    expect(h.mode.status(h.asAgent).iteration).toBe(2);
    h.agent.status = 'running';
    h.mode.start(h.asAgent, { maxIterations: 3 });
    expect(h.mode.status(h.asAgent).iteration).toBe(0);
  });

  it('warns and keeps the loop armed when queuing throws', () => {
    const h = makeHarness();
    h.agent.followup.mockImplementation(() => {
      throw new Error('inbox full');
    });
    h.mode.start(h.asAgent);
    expect(h.ctx.logger?.warn).toHaveBeenCalledWith(
      expect.stringContaining('could not queue round 1')
    );
    expect(h.mode.status(h.asAgent).enabled).toBe(true);
    expect(h.mode.status(h.asAgent).active).toBe(false);
  });

  it('warns and disarms when the driver task cannot start', () => {
    const h = makeHarness();
    h.ctx.agents.withoutInitiator.mockImplementation(() => {
      throw new Error('no initiator');
    });
    h.mode.start(h.asAgent);
    expect(h.ctx.logger?.warn).toHaveBeenCalledWith(
      expect.stringContaining('could not start its driver')
    );
    expect(h.mode.status(h.asAgent).enabled).toBe(false);
    expect(h.agent.followup).not.toHaveBeenCalled();
  });

  it('skips drive when the fiber is not active', () => {
    const h = makeHarness();
    h.ctx.fiber.state = 0;
    h.mode.start(h.asAgent);
    expect(h.agent.followup).not.toHaveBeenCalled();
  });

  it('skips drive when the agent is no longer live', () => {
    const h = makeHarness();
    h.ctx.agents.get.mockReturnValue(undefined);
    h.mode.start(h.asAgent);
    expect(h.agent.followup).not.toHaveBeenCalled();
  });
});

describe('LoopMode stop', () => {
  it('stopping an unknown agent does not persist anything', () => {
    const h = makeHarness();
    h.mode.stop(h.asAgent);
    expect(mockAppend).not.toHaveBeenCalled();
  });

  it('disarms and persists the disabled state for an armed agent without a reservation', () => {
    const h = makeHarness();
    h.agent.status = 'running';
    h.mode.start(h.asAgent, { maxIterations: 4 });
    h.mode.stop(h.asAgent);
    expect(h.mode.status(h.asAgent).enabled).toBe(false);
    expect(mockAppend).toHaveBeenLastCalledWith(h.session, LOOP_RECORD_TYPE, {
      enabled: false,
      config: { maxIterations: 4 },
    });
  });

  it('withdraws a queued reservation from the inbox', () => {
    const h = makeHarness();
    const message = armedReservation(h);
    h.mode.stop(h.asAgent);
    expect(h.agent.inbox.remove).toHaveBeenCalledWith(message.id);
    expect(h.mode.status(h.asAgent).active).toBe(false);
  });

  it('tolerates an inbox that cannot withdraw the reservation', () => {
    const h = makeHarness();
    armedReservation(h);
    h.agent.inbox.remove.mockImplementation(() => {
      throw new Error('already consumed');
    });
    expect(() => h.mode.stop(h.asAgent)).not.toThrow();
    expect(h.mode.status(h.asAgent).enabled).toBe(false);
  });
});

describe('LoopMode durable session facts', () => {
  it('onAgentCreated reads the newest durable config and stays disarmed', () => {
    const h = makeHarness([loopRecord({ maxIterations: 7, stopOnError: true })]);
    h.mode.start(h.asAgent, { maxIterations: 9 });
    h.mode.onAgentCreated(h.asAgent);
    const status = h.mode.status(h.asAgent);
    expect(status.maxIterations).toBe(7);
    expect(status.enabled).toBe(false);
    expect(status.iteration).toBe(0);
  });

  it('onAgentCreated tolerates an unreadable session and keeps the prior config', () => {
    const h = makeHarness();
    h.agent.status = 'running';
    h.mode.start(h.asAgent, { maxIterations: 5 });
    h.agent.session.snapshotEvents.mockImplementation(() => {
      throw new Error('unentered');
    });
    h.mode.onAgentCreated(h.asAgent);
    expect(h.mode.status(h.asAgent).maxIterations).toBe(5);
    expect(h.mode.status(h.asAgent).enabled).toBe(false);
  });

  it('onAgentDisposed drops state and tolerates unknown agents', () => {
    const h = makeHarness();
    h.agent.status = 'running';
    h.mode.start(h.asAgent, { maxIterations: 2 });
    h.mode.onAgentDisposed(h.asAgent);
    expect(h.mode.status(h.asAgent).maxIterations).toBeUndefined();
    expect(() => h.mode.onAgentDisposed(h.asAgent)).not.toThrow();
  });

  it('onAgentError disarms only when stopOnError is armed', () => {
    const h = makeHarness();
    h.agent.status = 'running';
    h.mode.start(h.asAgent, { stopOnError: true });
    h.mode.onAgentError(h.asAgent);
    expect(h.mode.status(h.asAgent).enabled).toBe(false);
    expect(h.ctx.logger?.info).toHaveBeenCalledWith('loop mode stopped: its turn ended in error');
  });

  it('onAgentError leaves the loop armed when stopOnError is absent', () => {
    const h = makeHarness();
    h.agent.status = 'running';
    h.mode.start(h.asAgent, { maxIterations: 3 });
    h.mode.onAgentError(h.asAgent);
    expect(h.mode.status(h.asAgent).enabled).toBe(true);
  });

  it('onAgentError on an unseen agent creates a disarmed state without logging', () => {
    const h = makeHarness();
    h.mode.onAgentError(h.asAgent);
    expect(h.mode.status(h.asAgent).enabled).toBe(false);
    expect(h.ctx.logger?.info).not.toHaveBeenCalled();
  });
});

describe('LoopMode inbox events', () => {
  it('onAgentStatus ignores a running status', () => {
    const h = makeHarness();
    h.agent.status = 'running';
    h.mode.start(h.asAgent);
    h.mode.onAgentStatus(h.asAgent, 'running');
    expect(h.agent.followup).not.toHaveBeenCalled();
  });

  it('onAgentStatus idle withdraws a competing queued round before driving again', async () => {
    const h = makeHarness();
    const reserved = armedReservation(h);
    const human = humanMessage();
    h.agent.inbox.nextTurn.push(human);
    h.mode.onInboxInserted(h.asAgent, human);
    h.agent.status = 'idle';
    h.mode.onAgentStatus(h.asAgent, 'idle');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(h.agent.inbox.remove).toHaveBeenCalledWith(reserved.id);
    expect(h.agent.followup).toHaveBeenCalledTimes(2);
  });

  it('onAgentStatus tolerates a failed withdrawal of the competing round', () => {
    const h = makeHarness();
    armedReservation(h);
    const human = humanMessage();
    h.agent.inbox.nextTurn.push(human);
    h.mode.onInboxInserted(h.asAgent, human);
    h.agent.inbox.remove.mockImplementation(() => {
      throw new Error('gone');
    });
    expect(() => h.mode.onAgentStatus(h.asAgent, 'idle')).not.toThrow();
  });

  it('onInboxInserted ignores a message that is not in the next turn', async () => {
    const h = makeHarness();
    const reserved = armedReservation(h);
    h.mode.onInboxInserted(h.asAgent, humanMessage());
    h.mode.onInboxClaimed(h.asAgent, reserved);
    const decision = await h.mode.onPreStep(
      { agent: h.asAgent, messages: [reserved], signal: new AbortController().signal },
      async () => ({ kind: 'enter', messages: [reserved] })
    );
    expect(decision).toEqual({ kind: 'enter', messages: [reserved], startsRequestSeries: true });
  });

  it('onInboxInserted ignores a loop-source message', async () => {
    const h = makeHarness();
    const reserved = armedReservation(h);
    h.agent.inbox.nextTurn.push(reserved);
    h.mode.onInboxInserted(h.asAgent, reserved);
    // A loop message is not a competing human prompt: the reservation stays fresh.
    h.mode.onInboxClaimed(h.asAgent, reserved);
    const decision = await h.mode.onPreStep(
      { agent: h.asAgent, messages: [reserved], signal: new AbortController().signal },
      async () => ({ kind: 'enter', messages: [reserved] })
    );
    expect(decision.kind).toBe('enter');
  });

  it('onInboxInserted marks a queued reservation stale when a human prompt arrives', async () => {
    const h = makeHarness();
    const reserved = armedReservation(h);
    const human = humanMessage();
    h.agent.inbox.nextTurn.push(human);
    h.mode.onInboxInserted(h.asAgent, human);
    h.mode.onInboxClaimed(h.asAgent, reserved);
    const next = vi.fn(async (): Promise<PreStepDecision> => ({
      kind: 'enter',
      messages: [reserved],
    }));
    const decision = await h.mode.onPreStep(
      { agent: h.asAgent, messages: [reserved], signal: new AbortController().signal },
      next
    );
    expect(decision).toEqual({ kind: 'reject' });
  });

  it('onInboxClaimed returns quietly for an unknown agent or a missing reservation', () => {
    const h = makeHarness();
    const stranger = { ...h.agent } as unknown as Agent;
    expect(() => h.mode.onInboxClaimed(stranger, humanMessage())).not.toThrow();
    h.agent.status = 'running';
    h.mode.start(h.asAgent);
    expect(() => h.mode.onInboxClaimed(h.asAgent, humanMessage())).not.toThrow();
  });

  it('onInboxClaimed leaves a non-matching message queued', async () => {
    const h = makeHarness();
    const reserved = armedReservation(h);
    const other = createUserMessage({
      content: [{ type: 'text', text: 'not the reservation' }],
      source: { kind: 'dspi-loop', round: 1 } as never,
    });
    h.mode.onInboxClaimed(h.asAgent, other);
    const decision = await h.mode.onPreStep(
      { agent: h.asAgent, messages: [reserved], signal: new AbortController().signal },
      async () => ({ kind: 'enter', messages: [reserved] })
    );
    expect(decision).toEqual({ kind: 'reject' });
  });

  it('onInboxDiscarded marks a matching reservation cancelled', async () => {
    const h = makeHarness();
    const reserved = armedReservation(h);
    h.mode.onInboxClaimed(h.asAgent, reserved);
    h.mode.onInboxDiscarded(h.asAgent, reserved);
    const decision = await h.mode.onPreStep(
      { agent: h.asAgent, messages: [reserved], signal: new AbortController().signal },
      async () => ({ kind: 'enter', messages: [reserved] })
    );
    expect(decision).toEqual({ kind: 'reject' });
  });

  it('onInboxDiscarded ignores unknown agents and unmatched messages', () => {
    const h = makeHarness();
    const stranger = { ...h.agent } as unknown as Agent;
    expect(() => h.mode.onInboxDiscarded(stranger, humanMessage())).not.toThrow();
    h.agent.status = 'running';
    h.mode.start(h.asAgent);
    expect(() => h.mode.onInboxDiscarded(h.asAgent, humanMessage())).not.toThrow();
    const reserved = armedReservation(h);
    expect(() => h.mode.onInboxDiscarded(h.asAgent, humanMessage())).not.toThrow();
    expect(reserved.id).toBeTruthy();
  });
});

describe('LoopMode session events', () => {
  it('ignores events for an unknown agent or a foreign session', () => {
    const h = makeHarness();
    h.ctx.agents.get.mockReturnValue(undefined);
    h.mode.onSessionEvent(h.session, turnEndEvent('completed'));
    const foreign = { id: 'agent-1' } as unknown as Session;
    h.ctx.agents.get.mockReturnValue(h.agent);
    h.mode.onSessionEvent(foreign, turnEndEvent('completed'));
    expect(h.mode.status(h.asAgent).enabled).toBe(false);
  });

  it('records the delivered round and clears the reservation', () => {
    const h = makeHarness();
    armedReservation(h);
    h.mode.onSessionEvent(h.session, userEvent(3));
    const status = h.mode.status(h.asAgent);
    expect(status.iteration).toBe(3);
    expect(status.active).toBe(false);
  });

  it('stops on an errored turn when stopOnError is armed', () => {
    const h = makeHarness();
    h.agent.status = 'running';
    h.mode.start(h.asAgent, { stopOnError: true });
    h.mode.onSessionEvent(h.session, turnEndEvent('error'));
    expect(h.mode.status(h.asAgent).enabled).toBe(false);
    expect(h.ctx.logger?.info).toHaveBeenCalledWith('loop mode stopped: its turn ended in error');
  });

  it('keeps running after an errored turn when stopOnError is not armed', () => {
    const h = makeHarness();
    h.agent.status = 'running';
    h.mode.start(h.asAgent, { maxIterations: 3 });
    h.mode.onSessionEvent(h.session, turnEndEvent('error'));
    expect(h.mode.status(h.asAgent).enabled).toBe(true);
  });

  it('stops on a completed turn when stopOnSuccess is armed', () => {
    const h = makeHarness();
    h.agent.status = 'running';
    h.mode.start(h.asAgent, { stopOnSuccess: true });
    h.mode.onSessionEvent(h.session, turnEndEvent('completed'));
    expect(h.mode.status(h.asAgent).enabled).toBe(false);
  });

  it('stays armed on a completed turn when stopOnSuccess is not armed', () => {
    const h = makeHarness();
    h.agent.status = 'running';
    h.mode.start(h.asAgent, { maxIterations: 3 });
    h.mode.onSessionEvent(h.session, turnEndEvent('completed'));
    expect(h.mode.status(h.asAgent).enabled).toBe(true);
  });

  it('ignores turn/end when the loop is disarmed', () => {
    const h = makeHarness();
    h.mode.onSessionEvent(h.session, turnEndEvent('completed'));
    expect(h.ctx.logger?.info).not.toHaveBeenCalled();
    expect(h.mode.status(h.asAgent).enabled).toBe(false);
  });

  it('ignores a turn/end reason it does not handle', () => {
    const h = makeHarness();
    h.agent.status = 'running';
    h.mode.start(h.asAgent, { stopOnError: true, stopOnSuccess: true });
    h.mode.onSessionEvent(h.session, turnEndEvent('cancelled'));
    expect(h.mode.status(h.asAgent).enabled).toBe(true);
  });
});

describe('LoopMode drive limits', () => {
  it('does not queue a second round while a reservation exists', () => {
    const h = makeHarness();
    armedReservation(h);
    h.mode.onAgentStatus(h.asAgent, 'idle');
    expect(h.agent.followup).toHaveBeenCalledTimes(1);
  });

  it('stops and disarms when the round budget is spent at the drive boundary', async () => {
    const h = makeHarness();
    armedReservation(h, { maxIterations: 1 });
    h.mode.onSessionEvent(h.session, userEvent(1));
    h.mode.onAgentStatus(h.asAgent, 'idle');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(h.mode.status(h.asAgent).enabled).toBe(false);
    expect(h.ctx.logger?.info).toHaveBeenCalledWith(
      expect.stringContaining('reached its limit of 1 rounds')
    );
  });

  it('tolerates a missing logger on the stop path', async () => {
    const h = makeHarness();
    h.ctx.logger = undefined;
    armedReservation(h, { maxIterations: 1 });
    h.mode.onSessionEvent(h.session, userEvent(1));
    expect(() => h.mode.onAgentStatus(h.asAgent, 'idle')).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(h.mode.status(h.asAgent).enabled).toBe(false);
  });
});

describe('LoopMode pre-step fence', () => {
  it('passes the decision through when no loop message is proposed', async () => {
    const h = makeHarness();
    const decision: PreStepDecision = { kind: 'enter', messages: [humanMessage()] };
    const next = vi.fn(async () => decision);
    const result = await h.mode.onPreStep(
      { agent: h.asAgent, messages: [humanMessage()], signal: new AbortController().signal },
      next
    );
    expect(next).toHaveBeenCalledTimes(1);
    expect(result).toBe(decision);
  });

  it('rejects an unknown reservation and restores other user messages ahead of it', async () => {
    const h = makeHarness();
    const stranger = { ...h.agent, inbox: h.agent.inbox } as unknown as Agent;
    const submitted = createUserMessage({
      content: [{ type: 'text', text: renderLoopPrompt(1) }],
      source: { kind: 'dspi-loop', round: 1 } as never,
    });
    const human = humanMessage('keep me');
    const queued = humanMessage('already queued');
    h.agent.inbox.nextStep.push(queued);
    const next = vi.fn(async (): Promise<PreStepDecision> => ({ kind: 'enter', messages: [] }));
    const decision = await h.mode.onPreStep(
      {
        agent: stranger,
        messages: [submitted, human, queued],
        signal: new AbortController().signal,
      },
      next
    );
    expect(decision).toEqual({ kind: 'reject' });
    expect(next).not.toHaveBeenCalled();
    expect(h.agent.inbox.prepend).toHaveBeenCalledWith('next-step', human);
  });

  it('admits the exact round it reserved', async () => {
    const h = makeHarness();
    const reserved = armedReservation(h);
    h.mode.onInboxClaimed(h.asAgent, reserved);
    const next = vi.fn(async (): Promise<PreStepDecision> => ({
      kind: 'enter',
      messages: [reserved],
    }));
    const decision = await h.mode.onPreStep(
      { agent: h.asAgent, messages: [reserved], signal: new AbortController().signal },
      next
    );
    expect(decision).toEqual({ kind: 'enter', messages: [reserved], startsRequestSeries: true });
  });

  it('rejects a mismatched reservation and re-queues afterwards', async () => {
    const h = makeHarness();
    armedReservation(h);
    const foreign = createUserMessage({
      content: [{ type: 'text', text: renderLoopPrompt(1) }],
      source: { kind: 'dspi-loop', round: 1 } as never,
    });
    const next = vi.fn(async (): Promise<PreStepDecision> => ({ kind: 'enter', messages: [] }));
    const decision = await h.mode.onPreStep(
      { agent: h.asAgent, messages: [foreign], signal: new AbortController().signal },
      next
    );
    expect(decision).toEqual({ kind: 'reject' });
    expect(h.agent.followup).toHaveBeenCalledTimes(2);
  });

  it('rethrows a fence failure and abandons the reservation', async () => {
    const h = makeHarness();
    const reserved = armedReservation(h);
    h.mode.onInboxClaimed(h.asAgent, reserved);
    const next = vi.fn(async (): Promise<PreStepDecision> => {
      throw new Error('fence failed');
    });
    await expect(
      h.mode.onPreStep(
        { agent: h.asAgent, messages: [reserved], signal: new AbortController().signal },
        next
      )
    ).rejects.toThrow('fence failed');
  });

  it('returns the decision untouched when the step was already aborted', async () => {
    const h = makeHarness();
    const reserved = armedReservation(h);
    const human = humanMessage('restore');
    const decision: PreStepDecision = { kind: 'enter', messages: [reserved, human] };
    const result = await h.mode.onPreStep(
      { agent: h.asAgent, messages: [reserved], signal: AbortSignal.abort() },
      async () => decision
    );
    expect(result).toBe(decision);
    expect(h.agent.inbox.prepend).toHaveBeenCalledWith('next-step', human);
  });

  it('returns a reject decision untouched when already aborted', async () => {
    const h = makeHarness();
    const reserved = armedReservation(h);
    const decision: PreStepDecision = { kind: 'reject' };
    const result = await h.mode.onPreStep(
      { agent: h.asAgent, messages: [reserved], signal: AbortSignal.abort() },
      async () => decision
    );
    expect(result).toBe(decision);
  });

  it('rejects when the fence itself rejects the step', async () => {
    const h = makeHarness();
    const reserved = armedReservation(h);
    h.mode.onInboxClaimed(h.asAgent, reserved);
    const decision: PreStepDecision = { kind: 'reject' };
    const result = await h.mode.onPreStep(
      { agent: h.asAgent, messages: [reserved], signal: new AbortController().signal },
      async () => decision
    );
    expect(result).toBe(decision);
  });

  it('rejects a round whose budget was spent while it waited in the inbox', async () => {
    vi.useFakeTimers();
    try {
      const h = makeHarness();
      const reserved = armedReservation(h, { maxDurationMs: 1_000 });
      h.mode.onInboxClaimed(h.asAgent, reserved);
      vi.advanceTimersByTime(2_000);
      const next = vi.fn(async (): Promise<PreStepDecision> => ({
        kind: 'enter',
        messages: [reserved],
      }));
      const decision = await h.mode.onPreStep(
        { agent: h.asAgent, messages: [reserved], signal: new AbortController().signal },
        next
      );
      expect(decision).toEqual({ kind: 'reject' });
      expect(next).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
