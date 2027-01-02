import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { vi } from 'vitest';
import { Context } from '@deepseek-ai/cordis';
import { CompactionId, CompactionEngine, type CompactionResult } from '@deepseek-ai/dsh-compaction';
import {
  SessionId,
  SessionLogOffset,
  SessionSeq,
  SESSION_FORMAT_VERSION,
} from '@deepseek-ai/dsh-session';
import type { Session } from '@deepseek-ai/dsh-session';
import type { Agent } from '@deepseek-ai/dsh-agent';
import { ActivitySet } from '../src/runtime/activities.ts';
import { RuntimeCompaction } from '../src/runtime/runtime-compaction.ts';

function sessionStub(): Session {
  return {
    id: SessionId('session-a'),
    surface: { nodes: [], systemNodes: [], replaceGeneration: 0, contentGeneration: 0 },
    header: {
      version: SESSION_FORMAT_VERSION,
      id: SessionId('session-a'),
      createdAt: 0,
      isSeeded: false,
    },
    inheritedEventCount: SessionLogOffset(0),
    firstLiveSeq: SessionLogOffset(0),
    firstLifecycleSeq: SessionLogOffset(0),
    eventAt: () => undefined,
    snapshotEvents: () => [],
    readEvents: async () => [],
    ownEvents: () => [],
    isOwnSeq: () => false,
    seq: SessionLogOffset(0),
    currentBatchPublication: undefined,
    append: () => [],
    requestHeader: () => undefined,
    requestContext: () => undefined,
    toolHistory: () => ({ tools: [], updates: [] }),
    deriveMessages: () => [],
    deriveEventMessage: () => null,
  };
}

function agentStub(): Agent {
  return {
    id: SessionId('session-a'),
    session: sessionStub(),
    model: {
      current: () => ({ provider: 'p-1', model: 'm-1' }),
      select: () => undefined,
    },
  };
}

const regionResult: CompactionResult = {
  compactionId: CompactionId('cid-1'),
  startSeq: SessionSeq(1),
  summarySeq: SessionSeq(2),
  endSeq: SessionSeq(3),
  summary: [],
  shadowedRange: { start: SessionSeq(1), end: SessionSeq(1) },
  shadowedSeqs: [],
  shadowedTokenCount: 0,
};

function compactionEngineStub(ctx: Context): CompactionEngine & {
  compactNow: ReturnType<typeof vi.fn>;
  compactIfNeeded: ReturnType<typeof vi.fn>;
} {
  class Stub extends CompactionEngine {
    compactIfNeeded = vi.fn().mockResolvedValue(null);
    // Simulate a real engine: it invokes the manual context's runMaintenance
    // before summarizing, so the RuntimeCompaction wiring is exercised.
    compactNow = vi.fn(
      async (
        agent: {
          runMaintenance?: (task: (s: AbortSignal) => Promise<unknown>) => Promise<unknown>;
        },
        signal: AbortSignal
      ) => {
        if (agent.runMaintenance) {
          await agent.runMaintenance(async (_s: AbortSignal) => {
            await new Promise((r) => setTimeout(r, 0));
            return 'maintenance-done';
          }, signal);
        }
        return regionResult;
      }
    );
    compactRegion = vi.fn().mockResolvedValue(regionResult);
    constructor(c: Context) {
      super(c, 'compaction');
    }
  }
  return new Stub(ctx);
}

test('getEngine returns a usable compaction service from ctx', async () => {
  const ctx = new Context();
  const engine = compactionEngineStub(ctx); // Service constructor registers 'compaction'
  const rc = new RuntimeCompaction(ctx);

  // getEngine() must hand back a service whose compactIfNeeded is callable.
  const retrieved = rc.getEngine();
  assert.equal(typeof retrieved.compactIfNeeded, 'function');
  const result = await retrieved.compactIfNeeded(
    { session: sessionStub(), options: {} },
    'pressure',
    new AbortController().signal
  );
  assert.equal(result, null);
  // The returned service is the same stub instance (delegation is live).
  assert.equal(engine.compactIfNeeded.mock.calls.length, 1);
});

test('compactIfNeeded builds the agent context and delegates to the engine', async () => {
  const ctx = new Context();
  const engine = compactionEngineStub(ctx); // Service constructor registers 'compaction'
  const rc = new RuntimeCompaction(ctx);
  const agent = agentStub();
  const signal = new AbortController().signal;

  const result = await rc.compactIfNeeded(agent, 'pressure', signal);

  assert.equal(result, null);
  assert.equal(engine.compactIfNeeded.mock.calls.length, 1);
  const [ctxArg, trigger, sig] = engine.compactIfNeeded.mock.calls[0]!;
  assert.equal(ctxArg.session, agent.session);
  assert.equal(ctxArg.options.provider, 'p-1');
  assert.equal(ctxArg.options.model, 'm-1');
  assert.equal(trigger, 'pressure');
  assert.equal(sig, signal);
});

test('compactIfNeeded throws when the compaction service is not attached', async () => {
  const ctx = new Context(); // no compaction service provided
  const rc = new RuntimeCompaction(ctx);
  const agent = agentStub();
  const signal = new AbortController().signal;
  await assert.rejects(
    rc.compactIfNeeded(agent, 'pressure', signal),
    /Compaction service unavailable/
  );
});

test('compactNow passes the manual context and a CommandId when sourceCommandId is given', async () => {
  const ctx = new Context();
  const engine = compactionEngineStub(ctx); // Service constructor registers 'compaction'
  ctx.provide('activities', new ActivitySet());
  const rc = new RuntimeCompaction(ctx);
  const agent = agentStub();
  const signal = new AbortController().signal;

  const result = await rc.compactNow(agent, signal, 'cmd-42');

  // The engine invoked runMaintenance (lines 76-83) and returned its region result.
  assert.equal(result, regionResult);
  assert.equal(engine.compactNow.mock.calls.length, 1);
  const [ctxArg, sig, cmdId] = engine.compactNow.mock.calls[0]!;
  assert.equal(ctxArg.session, agent.session);
  assert.equal(ctxArg.options.provider, 'p-1');
  assert.equal(ctxArg.options.model, 'm-1');
  assert.equal(sig, signal);
  // CommandId('cmd-42') is a branded string; at runtime it is 'cmd-42'.
  assert.equal(cmdId, 'cmd-42');
  // runMaintenance is wired into the manual context.
  assert.equal(typeof ctxArg.runMaintenance, 'function');
});

test('compactNow passes undefined command id when sourceCommandId is absent', async () => {
  const ctx = new Context();
  const engine = compactionEngineStub(ctx); // Service constructor registers 'compaction'
  ctx.provide('activities', new ActivitySet());
  const rc = new RuntimeCompaction(ctx);
  const agent = agentStub();
  const signal = new AbortController().signal;

  const result = await rc.compactNow(agent, signal);

  assert.equal(result, regionResult);
  const [, , cmdId] = engine.compactNow.mock.calls[0]!;
  assert.equal(cmdId, undefined);
});

test('compactNow throws when the activities service is not attached', async () => {
  const ctx = new Context(); // no activities service provided
  const engine = compactionEngineStub(ctx); // Service constructor registers 'compaction'
  const rc = new RuntimeCompaction(ctx);
  const agent = agentStub();
  const signal = new AbortController().signal;
  await assert.rejects(rc.compactNow(agent, signal), /ActivitySet unavailable/);
});

test('ActivitySet tracks and deletes activities (runMaintenance lifecycle)', () => {
  const activities = new ActivitySet();
  assert.equal(activities.size, 0);

  const controller = new AbortController();
  const returned = activities.add(controller);
  assert.equal(returned, controller);
  assert.equal(activities.size, 1);

  activities.delete(controller);
  assert.equal(activities.size, 0);

  activities.add(new AbortController());
  activities.add(new AbortController());
  assert.equal(activities.size, 2);
  activities.abortAll();
  assert.equal(activities.size, 0);
});
