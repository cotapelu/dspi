/**
 * The loop driver's hook declaration — the manifest and its listener builders,
 * split out of ./loop-mode.ts. The builders close over a host (the driver
 * instance), so DSH dispatches them with its own `this`, which never reaches
 * the driver's state.
 */

import type { Agent, PreStepDecision } from '@deepseek-ai/dsh-agent';
import type { HookListeners, HookManifest } from './hook-manifest.ts';
import { LOOP_RECORD_TYPE } from './loop-mode-core.ts';
import type { Session, SessionEvent, UserMessage } from '@deepseek-ai/dsh-session';

/** What the manifest needs from the driver: the public event handlers. */
export interface LoopModeHost {
  onAgentCreated(agent: Agent): void;
  onAgentDisposed(agent: Agent): void;
  onAgentError(agent: Agent): void;
  onAgentStatus(agent: Agent, status: 'idle' | 'running'): void;
  onInboxInserted(agent: Agent, message: UserMessage): void;
  onInboxClaimed(agent: Agent, message: UserMessage): void;
  onInboxDiscarded(agent: Agent, message: UserMessage): void;
  onSessionEvent(session: Session, event: SessionEvent): void;
  onPreStep(
    payload: { agent: Agent; messages: UserMessage[]; signal: AbortSignal },
    next: () => Promise<PreStepDecision>
  ): Promise<PreStepDecision>;
}

/**
 * The hook declaration for this driver.
 *
 * Returns the manifest rather than registering anything, so the host owns
 * registration, ordering, and teardown. Handler identity is the class method,
 * which keeps `audit` accurate and lets a second consumer reference the same
 * behaviour without duplicating it.
 */
export function buildLoopManifest(host: LoopModeHost): HookManifest {
  // Arrow functions, so each handler closes over the driver instance that
  // produced the manifest; DSH dispatches them with its own `this`, which
  // must not reach the driver's state. Each handler is typed by the event's
  // own declaration through `HookListeners`, so a DSH signature change fails
  // here rather than at dispatch.
  return {
    on: {
      ...buildAgentListeners(host),
      ...buildInboxListeners(host),
      'session/event': (session, event) => host.onSessionEvent(session, event),
      'agent/pre-step': (payload, next) => host.onPreStep(payload, next),
    },
    records: {
      [LOOP_RECORD_TYPE]: { enabled: false, config: {} },
    },
  };
}

function buildAgentListeners(host: LoopModeHost) {
  const onAgentCreated: NonNullable<HookListeners['agent/created']> = (payload) => {
    host.onAgentCreated(payload.agent);
  };
  const onAgentDisposed: NonNullable<HookListeners['agent/disposed']> = (payload) => {
    host.onAgentDisposed(payload.agent);
  };
  const onAgentError: NonNullable<HookListeners['agent/error']> = (payload) => {
    host.onAgentError(payload.agent);
  };
  const onAgentStatus: NonNullable<HookListeners['agent/status']> = (payload) => {
    host.onAgentStatus(payload.agent, payload.status);
  };
  return {
    'agent/created': onAgentCreated,
    'agent/disposed': onAgentDisposed,
    'agent/error': onAgentError,
    'agent/status': onAgentStatus,
  };
}

function buildInboxListeners(host: LoopModeHost) {
  const onInboxInserted: NonNullable<HookListeners['agent/inbox/inserted']> = (payload) => {
    host.onInboxInserted(payload.agent, payload.message);
  };
  const onInboxClaimed: NonNullable<HookListeners['agent/inbox/claimed']> = (payload) => {
    host.onInboxClaimed(payload.agent, payload.message);
  };
  const onInboxDiscarded: NonNullable<HookListeners['agent/inbox/discarded']> = (payload) => {
    host.onInboxDiscarded(payload.agent, payload.message);
  };
  return {
    'agent/inbox/inserted': onInboxInserted,
    'agent/inbox/claimed': onInboxClaimed,
    'agent/inbox/discarded': onInboxDiscarded,
  };
}
