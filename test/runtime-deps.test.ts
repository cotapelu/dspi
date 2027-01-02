import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import type { Agent, AgentHandle } from '@deepseek-ai/dsh-agent';
import { Context } from '@deepseek-ai/cordis';
import { SessionId } from '@deepseek-ai/dsh-session';
import { ownsAgent, resolveAgent } from '../src/runtime/runtime-deps.ts';

const sessionA = SessionId('session-a');
const sessionB = SessionId('session-b');
const agentA: Agent = { id: sessionA };
const agentB: Agent = { id: sessionB };

function handleOf(agent: Agent | undefined): AgentHandle | undefined {
  if (agent === undefined) return undefined;
  return { agent, dispose: async () => undefined };
}

function getHandleOf(agent: Agent | undefined): () => AgentHandle | undefined {
  return () => handleOf(agent);
}

test('resolveAgent returns the handle agent when a handle exists', () => {
  assert.equal(resolveAgent(getHandleOf(agentA)), agentA);
});

test('resolveAgent throws the canonical error when no handle exists', () => {
  assert.throws(() => resolveAgent(getHandleOf(undefined)), /No model selected/);
});

test('ownsAgent returns true when agent is the handle own agent', () => {
  const ctx = new Context(); // get is never reached for the own-agent branch
  assert.equal(ownsAgent(agentA, ctx, getHandleOf(agentA)), true);
});

test('ownsAgent returns false when no handle exists', () => {
  const ctx = new Context(); // get is never reached for the no-handle branch
  assert.equal(ownsAgent(agentA, ctx, getHandleOf(undefined)), false);
});

test('ownsAgent returns false when handle exists but no subagents service', () => {
  const ctx = new Context(); // ctx.get('subagents') -> undefined
  assert.equal(ownsAgent(agentB, ctx, getHandleOf(agentA)), false);
});

function ctxWithSubagents(rootOf: (agent: Agent) => Agent): Context {
  const ctx = new Context();
  ctx.provide('subagents', { rootOf });
  return ctx;
}

test('ownsAgent returns true when agent is a subagent of the handle agent', () => {
  const ctx = ctxWithSubagents(() => agentA);
  assert.equal(ownsAgent(agentB, ctx, getHandleOf(agentA)), true);
});

test('ownsAgent returns false when agent is not a subagent of the handle agent', () => {
  const ctx = ctxWithSubagents(() => agentB);
  assert.equal(ownsAgent(agentB, ctx, getHandleOf(agentA)), false);
});

test('ownsAgent returns false when subagents.rootOf throws UNAUTHORIZED', () => {
  const ctx = ctxWithSubagents(() => {
    throw Object.assign(new Error('unauthorized'), { code: 'UNAUTHORIZED' });
  });
  assert.equal(ownsAgent(agentB, ctx, getHandleOf(agentA)), false);
});

test('ownsAgent rethrows non-UNAUTHORIZED errors from subagents.rootOf', () => {
  const ctx = ctxWithSubagents(() => {
    throw new Error('boom');
  });
  assert.throws(() => ownsAgent(agentB, ctx, getHandleOf(agentA)), /boom/);
});
