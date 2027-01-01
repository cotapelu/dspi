import { describe, expect, it, vi } from 'vitest';
import type { Agent, AgentHandle } from '@deepseek-ai/dsh-agent';
import type { Context } from '@deepseek-ai/cordis';
import { RuntimeSessions } from '../src/runtime/runtime-sessions.ts';
import type { SessionSummary } from '../src/runtime/contract.ts';

const now = Date.now();

function makeAgent(): any {
  return {
    session: { id: 'sess-1' },
    status: 'idle',
    model: {
      current: vi.fn(() => ({ provider: 'p-1', model: 'm-1', reasoningEffort: 'high' })),
    },
  };
}

function makeHandle(agent: any): AgentHandle {
  return {
    agent,
    dispose: vi.fn(),
  } as unknown as AgentHandle;
}

describe('RuntimeSessions', () => {
  const ctx = {
    get: vi.fn(),
    workingDirectory: {
      ensure: vi.fn(),
      set: vi.fn(),
    },
    agents: {
      resume: vi.fn(),
      create: vi.fn(),
    },
  } as any;

  const query = {
    listSessions: vi.fn(),
    readSession: vi.fn(),
    readTitleSnapshots: vi.fn(),
  };

  const workspace = {
    archivedSessionIds: [],
    pinnedSessionIds: [],
    archiveSession: vi.fn(),
    unarchiveSession: vi.fn(),
    pinSession: vi.fn(),
    unpinSession: vi.fn(),
  } as any;

  const sessionTitle = {
    rename: vi.fn().mockReturnValue({ title: 'New Title' }),
    get: vi.fn().mockReturnValue({ title: 'New Title' }),
  } as any;

  const handle = makeHandle(makeAgent());

  beforeEach(() => {
    vi.resetAllMocks();
    ctx.get.mockImplementation((key: string) => {
      if (key === 'sessionQuery') return query;
      if (key === 'workspaceRegistry') return workspace;
      if (key === 'sessionTitle') return sessionTitle;
      return undefined;
    });
    ctx.agents.resume.mockResolvedValue(handle);
    ctx.agents.create.mockResolvedValue(handle);
    query.listSessions.mockResolvedValue([
      { header: { id: 'sess-1', cwd: '/cwd1', createdAt: 1000 }, persisted: true },
      { header: { id: 'sess-2', cwd: '/cwd2', createdAt: 2000 }, persisted: true },
    ]);
    query.readSession.mockResolvedValue({
      session: { cwd: '/cwd1' },
      events: [],
    });
    query.readTitleSnapshots.mockResolvedValue([]);
    sessionTitle.rename.mockReturnValue({ title: 'New Title' });
  });

  describe('sessions', () => {
    it('lists persisted non-subagent sessions', async () => {
      const sessions = new RuntimeSessions(ctx, () => handle, vi.fn());
      const result = await sessions.sessions();
      expect(query.listSessions).toHaveBeenCalled();
      expect(result.length).toBe(2);
      expect(result[0].id).toBe('sess-1');
      expect(result[0].title).toBe('sess-1');
    });

    it('throws when sessionQuery unavailable', async () => {
      ctx.get.mockImplementation((key: string) => {
        if (key === 'sessionQuery') return undefined;
        if (key === 'workspaceRegistry') return workspace;
        return undefined;
      });
      const sessions = new RuntimeSessions(ctx, () => handle, vi.fn());
      await expect(sessions.sessions()).rejects.toThrow('Session history is unavailable.');
    });
  });

  describe('sessionDirectory', () => {
    it('returns directory from session log', async () => {
      const sessions = new RuntimeSessions(ctx, () => handle, vi.fn());
      const result = await sessions.sessionDirectory('sess-1');
      expect(query.readSession).toHaveBeenCalled();
      expect(result).toBe('/cwd1');
    });

    it('returns undefined when sessionQuery unavailable', async () => {
      ctx.get.mockImplementation((key: string) => {
        if (key === 'sessionQuery') return undefined;
        return undefined;
      });
      const sessions = new RuntimeSessions(ctx, () => handle, vi.fn());
      const result = await sessions.sessionDirectory('sess-1');
      expect(result).toBeUndefined();
    });
  });

  describe('renameSession', () => {
    it('renames current session via titles', async () => {
      const agentObj = makeAgent();
      const sessions = new RuntimeSessions(ctx, () => makeHandle(agentObj), vi.fn());
      const result = await sessions.renameSession('sess-1', 'New Title');
      expect(sessionTitle.rename).toHaveBeenCalledWith(agentObj.session, 'New Title');
      expect(result).toBe('New Title');
    });

    it('throws when sessionTitle unavailable', async () => {
      ctx.get.mockImplementation((key: string) => {
        if (key === 'sessionTitle') return undefined;
        if (key === 'workspaceRegistry') return workspace;
        if (key === 'sessionPersistence') return undefined;
        return undefined;
      });
      const sessions = new RuntimeSessions(ctx, () => handle, vi.fn());
      await expect(sessions.renameSession('sess-2', 'T')).rejects.toThrow(
        'Session titles are unavailable.'
      );
    });

    it('throws for archived or subagent saved session', async () => {
      ctx.get.mockImplementation((key: string) => {
        if (key === 'sessionTitle') return sessionTitle;
        if (key === 'sessionPersistence') {
          return {
            stat: vi.fn().mockResolvedValue({
              header: { origin: 'subagent' },
            }),
          };
        }
        if (key === 'workspaceRegistry') return workspace;
        return undefined;
      });
      const sessions = new RuntimeSessions(ctx, () => handle, vi.fn());
      await expect(sessions.renameSession('sess-2', 'T')).rejects.toThrow(
        'Choose a saved root session.'
      );
    });

    it('refuses to rename a saved session when no model is selected', async () => {
      ctx.get.mockImplementation((key: string) => {
        if (key === 'sessionTitle') return sessionTitle;
        if (key === 'sessionPersistence') {
          return {
            stat: vi.fn().mockResolvedValue({
              header: { origin: 'root' },
            }),
          };
        }
        return undefined;
      });
      const agentObj = makeAgent();
      agentObj.model.current.mockReturnValue(undefined);
      const sessions = new RuntimeSessions(ctx, () => makeHandle(agentObj), vi.fn());
      await expect(sessions.renameSession('sess-2', 'T')).rejects.toThrow('No model selected.');
    });
  });

  describe('manageSession', () => {
    it('archives a session', async () => {
      const sessions = new RuntimeSessions(ctx, () => handle, vi.fn());
      await sessions.manageSession('sess-1', 'archive');
      expect(workspace.archiveSession).toHaveBeenCalled();
    });

    it('restores a session', async () => {
      const sessions = new RuntimeSessions(ctx, () => handle, vi.fn());
      await sessions.manageSession('sess-1', 'restore');
      expect(workspace.unarchiveSession).toHaveBeenCalled();
    });

    it('pins a session', async () => {
      const sessions = new RuntimeSessions(ctx, () => handle, vi.fn());
      await sessions.manageSession('sess-1', 'pin');
      expect(workspace.pinSession).toHaveBeenCalled();
    });

    it('unpins a session', async () => {
      const sessions = new RuntimeSessions(ctx, () => handle, vi.fn());
      await sessions.manageSession('sess-1', 'unpin');
      expect(workspace.unpinSession).toHaveBeenCalled();
    });

    it('throws when workspaceRegistry unavailable', async () => {
      ctx.get.mockImplementation((key: string) => {
        if (key === 'workspaceRegistry') return undefined;
        return undefined;
      });
      const sessions = new RuntimeSessions(ctx, () => handle, vi.fn());
      await expect(sessions.manageSession('sess-1', 'archive')).rejects.toThrow(
        'Session management is unavailable.'
      );
    });
  });

  describe('forkPoints', () => {
    it('returns fork points from turn/end events', () => {
      const agentObj = makeAgent();
      agentObj.session.snapshotEvents = vi.fn().mockReturnValue([
        { type: 'turn/end', seq: 1, data: { turn: 1 }, time: now },
        { type: 'user/message', seq: 2, data: {}, time: now },
        { type: 'turn/end', seq: 3, data: { turn: 2 }, time: now },
      ]);
      const sessions = new RuntimeSessions(ctx, () => makeHandle(agentObj), vi.fn());
      const result = sessions.forkPoints();
      expect(result).toHaveLength(2);
      expect(result[0].value).toBe('1');
      expect(result[1].value).toBe('3');
    });

    it('refuses to fork when no model is selected', async () => {
      const agentObj = makeAgent();
      agentObj.session.snapshotEvents = vi
        .fn()
        .mockReturnValue([{ type: 'turn/end', seq: 1, data: { turn: 1 }, time: now }]);
      agentObj.model.current.mockReturnValue(undefined);
      const sessions = new RuntimeSessions(ctx, () => makeHandle(agentObj), vi.fn());
      await expect(sessions.forkSession(1)).rejects.toThrow('No model selected.');
    });
  });

  describe('getOwnHandle/setHandle', () => {
    it('getOwnHandle returns undefined initially', () => {
      const sessions = new RuntimeSessions(ctx, () => handle, vi.fn());
      expect(sessions.getOwnHandle()).toBeUndefined();
    });

    it('setHandle sets the handle', () => {
      const sessions = new RuntimeSessions(ctx, () => handle, vi.fn());
      sessions.setHandle(handle);
      expect(sessions.getOwnHandle()).toBe(handle);
    });
  });

  describe('mapRecordsToSummaries (private via sessions)', () => {
    it('maps records with archived/pinned from workspace', async () => {
      workspace.archivedSessionIds = ['sess-1'];
      workspace.pinnedSessionIds = ['sess-2'];
      const sessions = new RuntimeSessions(ctx, () => handle, vi.fn());
      const result = (await sessions.sessions()) as SessionSummary[];
      expect(result[0].id).toBe('sess-1');
      expect(result[0].archived).toBe(true);
      expect(result[0].pinned).toBe(false);
      expect(result[1].id).toBe('sess-2');
      expect(result[1].archived).toBe(false);
      expect(result[1].pinned).toBe(true);
    });
  });
});
