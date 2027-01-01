/**
 * Runtime Sessions — extracted from Runtime class.
 * Handles session listing, titles, forking, and management.
 */

import type { Context } from '@deepseek-ai/cordis';
import type { Agent, AgentHandle } from '@deepseek-ai/dsh-agent';
import '@deepseek-ai/dsh-session-data';
import { SessionId, SessionSeq, type SessionEvent, type Session } from '@deepseek-ai/dsh-session';
import { randomUUID } from 'node:crypto';
import { mapWithConcurrency } from './runtime-utils.ts';
const SESSION_LIST_READ_CONCURRENCY = 8;
import type { SessionSummary, ForkPoint, SessionId as SessionIdType } from './contract.ts';

/** The user prompt text that started the turn at `seq`, as fork-point metadata. */
function turnPromptText(events: readonly SessionEvent[], seq: number): string {
  const prompt = events.findLast(
    (item) => item.seq < seq && item.type === 'user/message' && item.data.source?.kind === 'user'
  );
  return prompt?.type === 'user/message'
    ? prompt.data.content
        .filter((part) => part.type === 'text')
        .map((part) => part.text)
        .join(' ')
    : '';
}

export class RuntimeSessions {
  private readonly ctx: Context;
  private handle?: AgentHandle;
  private readonly messageCounts = new Map<string, number>();
  private readonly _getHandle: () => AgentHandle | undefined;
  private readonly _close: () => Promise<void>;

  constructor(ctx: Context, getHandle: () => AgentHandle | undefined, close: () => Promise<void>) {
    this.ctx = ctx;
    this._getHandle = getHandle;
    this._close = close;
  }

  private getHandle(): AgentHandle | undefined {
    return this._getHandle();
  }

  /** Get the RuntimeSessions' own handle (set after forking). */
  getOwnHandle(): AgentHandle | undefined {
    return this.handle;
  }

  private get agent(): Agent {
    const handle = this.getHandle();
    if (!handle) throw new Error('No model selected. Run /model.');
    return handle.agent;
  }

  private get session(): Session | undefined {
    return this.getHandle()?.agent.session;
  }

  private async cd(path?: string): Promise<string> {
    return path === undefined
      ? this.ctx.workingDirectory.ensure(this.agent)
      : this.ctx.workingDirectory.set(this.agent, path);
  }

  /** List all saved sessions with titles, counts, and metadata. */
  async sessions(): Promise<SessionSummary[]> {
    const query = this.ctx.get('sessionQuery');
    if (!query) throw new Error('Session history is unavailable.');
    const workspace = this.ctx.get('workspaceRegistry');
    const records = (await query.listSessions()).filter(
      (record) => record.persisted && record.header.origin !== 'subagent'
    );
    const titles = await this.sessionTitles(records);
    const messageCounts = await this.sessionMessageCounts(
      records,
      query as { readSession(id: SessionId): Promise<SessionLogSnapshot> }
    );
    return this.mapRecordsToSummaries(records, titles, messageCounts, workspace);
  }

  private mapRecordsToSummaries(
    records: readonly { header: { id: SessionId; cwd?: string; createdAt: number } }[],
    titles: Map<string, string>,
    messageCounts: Map<string, number>,
    workspace: { archivedSessionIds: SessionId[]; pinnedSessionIds: SessionId[] } | undefined
  ): SessionSummary[] {
    return records.map((record): SessionSummary => ({
      id: record.header.id,
      title: titles.get(record.header.id) ?? record.header.id,
      directory: record.header.cwd,
      archived: workspace?.archivedSessionIds.includes(record.header.id) ?? false,
      pinned: workspace?.pinnedSessionIds.includes(record.header.id) ?? false,
      modified: record.header.createdAt,
      messageCount: messageCounts.get(record.header.id) ?? 0,
    }));
  }

  /**
   * Title per session: cached projection first, authoritative log for the
   * sessions the cache cannot answer, and the connected Session's projection
   * over both — a checkpoint can lag the live log (e.g. right after a rename).
   */
  private async sessionTitles(
    records: readonly { header: { id: SessionIdType } }[]
  ): Promise<Map<string, string>> {
    const query = this.ctx.get('sessionQuery')!;
    const scan = this.scanCachedTitles(records);
    for (const [id, title] of await this.readAuthoritativeTitles(query, scan.missing))
      scan.titles.set(id, title);
    // A checkpoint can lag the live log (e.g. right after a rename); the
    // connected Session's projection supersedes the cached value.
    const current = this.session;
    const liveTitle = current ? this.ctx.get('sessionTitle')?.get(current)?.title : undefined;
    if (current && liveTitle) scan.titles.set(current.id, liveTitle);
    return scan.titles;
  }

  /** Titles the projection cache can answer, plus the ids it cannot. */
  private scanCachedTitles(records: readonly { header: { id: SessionIdType } }[]): {
    titles: Map<string, string>;
    missing: SessionIdType[];
  } {
    // DSH 0.3.0-rc.3 renamed the projection-cache read API
    // (cachedSnapshot → checkpointRowsForHeader) and changed the row shape.
    // Reading titles through the new cache requires session-data decoding that
    // isn't worth the complexity here; treat every record as missing and let
    // readAuthoritativeTitles fetch them from the log.
    const titles = new Map<string, string>();
    const missing: SessionIdType[] = [];
    for (const record of records) missing.push(record.header.id);
    return { titles, missing };
  }

  /** Titles for the sessions the cache could not answer, read from the log. */
  private async readAuthoritativeTitles(
    query: {
      readTitleSnapshots(
        ids: readonly SessionId[]
      ): Promise<
        readonly { status: string; sessionId: SessionId; value?: { title?: { title: string } } }[]
      >;
    },
    missing: readonly SessionId[]
  ): Promise<Map<string, string>> {
    const titles = new Map<string, string>();
    if (missing.length === 0) return titles;
    for (const snapshot of await query.readTitleSnapshots(missing))
      if (snapshot.status === 'fulfilled' && snapshot.value?.title)
        titles.set(snapshot.sessionId, snapshot.value.title.title);
    return titles;
  }

  /** User-message count per session, from the event log, memoized per Runtime. */
  private async sessionMessageCounts(
    records: readonly { header: { id: SessionId } }[],
    query: { readSession(id: SessionId): Promise<SessionLogSnapshot> }
  ): Promise<Map<string, number>> {
    const messageCounts = new Map<string, number>();
    await mapWithConcurrency(
      records,
      SESSION_LIST_READ_CONCURRENCY,
      this.processRecordForMessageCounts.bind(this, query, messageCounts)
    );
    return messageCounts;
  }

  private async processRecordForMessageCounts(
    query: { readSession(id: SessionId): Promise<SessionLogSnapshot> },
    messageCounts: Map<string, number>,
    record: { header: { id: SessionId } }
  ): Promise<void> {
    const cached = this.messageCounts.get(record.header.id);
    if (cached !== undefined) {
      messageCounts.set(record.header.id, cached);
      return;
    }
    const count = await this.countUserMessages(record.header.id, query);
    this.messageCounts.set(record.header.id, count);
    messageCounts.set(record.header.id, count);
  }

  /** User messages in one session log; an unreadable log counts as empty. */
  private async countUserMessages(
    id: SessionId,
    query: { readSession(id: SessionId): Promise<SessionLogSnapshot> }
  ): Promise<number> {
    try {
      const snapshot = await query.readSession(id);
      return snapshot.events.filter(
        (event) => event.type === 'user/message' && event.data?.source?.kind === 'user'
      ).length;
    } catch {
      return 0;
    }
  }

  /** The effective directory recorded by a saved session, including later `/cd` changes. */
  async sessionDirectory(id: string): Promise<string | undefined> {
    const query = this.ctx.get('sessionQuery');
    if (!query) return undefined;
    const snapshot = await query.readSession(SessionId(id));
    let directory = snapshot.session.cwd;
    for (const event of snapshot.events)
      if (event.type === 'working-directory/change') directory = event.data.cwd;
    return directory;
  }

  async renameSession(id: string, title: string): Promise<string> {
    const titles = this.ctx.get('sessionTitle');
    if (!titles) throw new Error('Session titles are unavailable.');
    if (id === this.session?.id) return titles.rename(this.agent.session, title).title;
    const saved = await this.ctx.get('sessionPersistence')?.stat(SessionId(id));
    if (!saved || saved.header.origin === 'subagent')
      throw new Error('Choose a saved root session.');
    const current = this.agent.model.current();
    if (!current) throw new Error('No model selected. Run /model.');
    const handle = await this.ctx.agents.resume({
      resumeSessionId: SessionId(id),
      agentOptions: current,
    });
    try {
      return titles.rename(handle.agent.session, title).title;
    } finally {
      await handle.dispose();
    }
  }

  async manageSession(id: string, action: 'archive' | 'restore' | 'pin' | 'unpin'): Promise<void> {
    const workspace = this.ctx.get('workspaceRegistry');
    if (!workspace) throw new Error('Session management is unavailable.');
    const sessionId = SessionId(id);
    if (action === 'archive') await workspace.archiveSession(sessionId);
    else if (action === 'restore') await workspace.unarchiveSession(sessionId);
    else if (action === 'pin') await workspace.pinSession(sessionId);
    else await workspace.unpinSession(sessionId);
  }

  forkPoints(): ForkPoint[] {
    const events = this.agent.session.snapshotEvents();
    return events
      .filter((event) => event.type === 'turn/end')
      .map((event) => ({
        value: String(event.seq),
        label: `Turn ${event.data.turn}`,
        description: turnPromptText(events, event.seq),
      }));
  }

  async forkSession(boundary: number): Promise<string> {
    this.assertForkable(boundary);
    const child = await this.createForkedAgent(boundary, await this.cd());
    await this.adoptForkedChild(child);
    return child.agent.session.id;
  }

  /** Close the old session and take the forked child's handle as the live one. */
  private async adoptForkedChild(child: { dispose(): Promise<void> }): Promise<void> {
    try {
      await this._close();
    } catch (error) {
      // A failed close must not leak the child we just created.
      await child.dispose();
      throw error;
    }
    this.handle = child as typeof this.handle;
  }

  /** A fork needs an idle agent and a completed turn to fork from. */
  private assertForkable(boundary: number): void {
    if (this.agent.status === 'running') throw new Error('Stop the response before forking.');
    if (!this.forkPoints().some((point) => point.value === String(boundary)))
      throw new Error('Choose a completed turn.');
  }

  /**
   * The forked child agent for a fork boundary, shared by both fork paths:
   * the source session's data is forked at the boundary (the child inherits
   * events [0..boundary]) and the child is composed from that data with the
   * active model options inherited unchanged.
   */
  private async createForkedAgent(boundary: number, cwd: string) {
    const agentOptions = this.agent.model.current();
    if (!agentOptions) throw new Error('No model selected. Run /model.');
    const childId = SessionId('session-' + randomUUID().replaceAll('-', ''));
    const childData = await this.agent.session.readonlyView().fork(childId, {
      at: SessionSeq(boundary),
      meta: { cwd },
    });
    return this.ctx.agents.createFromData(childData, { agentOptions });
  }

  /**
   * Fork the session at a boundary and switch to the forked session,
   * handling cwd mismatch by offering to change to the forked session's cwd.
   */
  async switchToForkedSession(
    boundary: number
  ): Promise<{ sessionId: string; cwdChanged: boolean; newCwd?: string }> {
    this.assertForkable(boundary);
    const currentCwd = await this.cd();
    const child = await this.createForkedAgent(boundary, currentCwd);
    await this.adoptForkedChild(child);
    // The child session already has its own cwd from the fork; the TUI is told
    // about the change so it can offer to follow, it does not follow itself.
    const childCwd = await this.cd();
    const cwdChanged = childCwd !== currentCwd;
    return {
      sessionId: child.agent.session.id,
      cwdChanged,
      newCwd: cwdChanged ? childCwd : undefined,
    };
  }

  setHandle(handle: AgentHandle): void {
    this.handle = handle;
  }
}

export interface SessionLogSnapshot {
  session: { cwd: string };
  events: SessionEvent[];
}
