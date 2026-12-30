/**
 * Session and miscellaneous panels (todo, subagent, tree, import, reload,
 * model pickers, sign in/out, session picker) extracted from `ui-panels.ts`.
 */
import { dismissPanel } from './panel-stack.ts';
import { TodoPanelComponent } from './todo-hud.ts';
import { SubagentPanelComponent, refreshSubagents } from './subagent-hud.ts';
import { treeEntries } from './history.ts';
import { TreeSelectorComponent } from './components/tree-selector.ts';
import { SessionSelector } from './session-selector.ts';
import { toSessionRecords } from './ui-helpers.ts';
import {
  pickModel as pickModelFn,
  pickProviderModel as pickProviderModelFn,
} from './model-picker.ts';
import { signIn as signInFn, signOut as signOutFn } from './auth-flow.ts';
import type { UIContext } from './ui-types.ts';

/**
 * Todo panel — the session's current checklist. The list is session-owned
 * state (latest `todo/write` snapshot held by the footer data provider), so
 * the panel renders a read-only view and never mutates it.
 */
export async function openTodoPanel(ctx: UIContext): Promise<void> {
  const panel = new TodoPanelComponent({
    todos: ctx.footerDataProvider.getTodos(),
    tui: ctx.tui,
    onCancel: () => dismissPanel(ctx),
  });
  ctx.showPanel(panel);
}

/**
 * Subagent panel — this session's descendant catalog walk. `r` (or Enter)
 * re-walks through `Runtime.subagents()` and updates the footer count too.
 */
export async function openSubagentPanel(ctx: UIContext): Promise<void> {
  const panel = new SubagentPanelComponent({
    subagents: ctx.footerDataProvider.getSubagents(),
    tui: ctx.tui,
    onCancel: () => dismissPanel(ctx),
    onRefresh: async () => {
      const subagents = await refreshSubagents({
        runtime: ctx.runtime,
        provider: ctx.footerDataProvider,
        tui: ctx.tui,
      });
      panel.setSubagents(subagents);
    },
  });
  ctx.showPanel(panel);
}

/**
 * Session tree selector — projects the active session's event log through
 * `history.treeEntries` onto the `TreeSelectorComponent`'s entry model.
 * Selecting a row prints the entry id; cancelling restores the editor.
 */
export async function openTreeSelector(ctx: UIContext): Promise<void> {
  if (!ctx.runtime.session) {
    ctx.add('Error', 'No active session. Run /resume or start a new conversation.');
    return;
  }
  const rows = treeEntries(await ctx.runtime.history());
  if (rows.length === 0) {
    ctx.add('Tree', 'This session has no entries yet.');
    return;
  }
  const selector = new TreeSelectorComponent(
    rows.map((row) => ({
      entry: {
        id: row.id,
        type: row.type,
        ...(row.message === undefined ? {} : { message: row.message }),
        ...(row.summary === undefined ? {} : { summary: row.summary }),
        ...(row.name === undefined ? {} : { name: row.name }),
        ...(row.modelId === undefined ? {} : { modelId: row.modelId }),
        ...(row.thinkingLevel === undefined ? {} : { thinkingLevel: row.thinkingLevel }),
        ...(row.tokensBefore === undefined ? {} : { tokensBefore: row.tokensBefore }),
      },
      children: [],
    })),
    // The tree's ids are `evt-<index>` positions; the session seq lives in a
    // different id space, so passing it as `currentLeafId` never matched a
    // row and silently broke the current-leaf anchor. There is no leaf
    // mapping in this projection, so no row is marked current.
    null,
    ctx.tui.terminal.rows,
    {
      onSelect: (entryId: string) => {
        ctx.dismissPanel();
        ctx.add('Tree', `Entry ${entryId}`);
      },
      onCancel: () => ctx.dismissPanel(),
    }
  );
  ctx.showPanel(selector);
}

/** Parse a session JSONL file: one event per non-empty line, bad lines skipped. */
async function parseSessionFile(path: string): Promise<unknown[]> {
  const { readFile } = await import('node:fs/promises');
  const raw = await readFile(path, 'utf8');
  return raw
    .split('\n')
    .map((line: string) => line.trim())
    .filter((line: string) => line !== '')
    .flatMap((line: string) => {
      try {
        return [JSON.parse(line) as unknown];
      } catch {
        return [];
      }
    });
}

/** Write the parsed events into a fresh session, then close it. */
async function importSessionEvents(
  persistence: {
    create(session: { version: number; id: string; createdAt: number; cwd: string }): Promise<{
      append(events: readonly unknown[]): Promise<void>;
      flush(): Promise<void>;
      close(): Promise<void>;
    }>;
  },
  events: unknown[],
  cwd: string
): Promise<void> {
  const { SessionId, SESSION_FORMAT_VERSION } = await import('../runtime/contract.ts');
  const now = Date.now();
  const handle = await persistence.create({
    version: SESSION_FORMAT_VERSION,
    id: SessionId('session-' + now.toString(36) + Math.random().toString(36).slice(2, 8)),
    createdAt: now,
    cwd,
  });
  try {
    await handle.append(events);
    await handle.flush();
  } finally {
    await handle.close();
  }
}

/**
 * Import a session from a JSONL event log: read the file, parse each line as
 * a session event, create a fresh session through DSH's persistence service
 * and append the parsed events so it shows up in `/resume`.
 */
export async function openImportSession(ctx: UIContext): Promise<void> {
  const persistence = ctx.runtime.ctx.get('sessionPersistence') as
    | {
        create(session: { version: number; id: string; createdAt: number; cwd: string }): Promise<{
          append(events: readonly unknown[]): Promise<void>;
          flush(): Promise<void>;
          close(): Promise<void>;
        }>;
      }
    | undefined;
  if (persistence === undefined) {
    ctx.add('Import', 'Session import unavailable — the persistence service is not loaded yet.');
    return;
  }
  const path = await ctx.ask('Path to the session JSONL file (Esc to cancel)');
  if (path === null || path.trim() === '') return;
  await ctx.runBusy(async () => {
    // Note: node:fs/promises and runtime/contract.ts are kept as dynamic imports
    // because they are only used in this import session path.
    const events = await parseSessionFile(path.trim());
    if (events.length === 0) {
      ctx.add('Import', 'No events could be parsed from that file.');
      return;
    }
    await importSessionEvents(persistence, events, ctx.options.cwd);
    ctx.add('Import', `Imported ${events.length} events from ${path.trim()}`);
  });
}

/**
 * Reload extension resources — refreshes the profile's package table so a
 * newly installed plugin becomes addressable without restarting. Errors are
 * surfaced as a row rather than a silent no-op.
 */
export async function reloadResources(ctx: UIContext): Promise<void> {
  const packages = ctx.runtime.ctx.get('pluginPackages') as
    | { refresh(): Promise<void> }
    | undefined;
  if (packages === undefined) {
    ctx.add('Reload', 'Resource reload unavailable — package resolution is not loaded yet.');
    return;
  }
  await ctx.runBusy(async () => {
    await packages.refresh();
    ctx.add('Reload', 'Plugin packages refreshed.');
  });
}

/** Model selector (Ctrl+L / /model). */
export async function pickModel(ctx: UIContext): Promise<void> {
  return pickModelFn(ctx.modelPickerHost);
}

/** Model selector pre-scoped to one provider. */
export async function pickProviderModel(
  ctx: UIContext,
  provider: string,
  sessionId?: string
): Promise<void> {
  return pickProviderModelFn(ctx.modelPickerHost, provider, sessionId);
}

/** Login flow (/login). */
export async function signIn(ctx: UIContext, provider?: string): Promise<void> {
  return signInFn(ctx.authHost, provider);
}

/** Logout flow (/logout). */
export async function signOut(ctx: UIContext, provider?: string): Promise<void> {
  return signOutFn(ctx.authHost, provider);
}

/**
 * DSH-native session picker (resume/archive), shared by `/resume` and its
 * keybinding. Fills its items asynchronously and only while it is on screen.
 */
export function openSessionPicker(ctx: UIContext): void {
  const selector = new SessionSelector({
    currentSessionId: ctx.runtime.session?.id,
    currentDirectory: ctx.options.cwd,
    canMultiDelete: true,
    onSelect: (id: string) => {
      ctx.dismissPanel();
      void ctx.runBusy(() => ctx.applyResume(id));
    },
    onCancel: () => ctx.dismissPanel(),
    onDeleteMultiple: async (ids: string[]) => {
      for (const id of ids) await ctx.runtime.manageSession(id, 'archive');
      ctx.add('Sessions', `Archived ${ids.length} session${ids.length > 1 ? 's' : ''}`);
      void ctx.runtime
        .sessions()
        .then((records: import('../runtime/contract.ts').SessionSummary[]) => {
          selector.setSessions(toSessionRecords(records, ctx.options.cwd));
          ctx.tui.requestRender();
        });
    },
    requestRender: () => ctx.tui.requestRender(),
  });
  ctx.showPanel(selector);
  selector.setLoading();
  void ctx.runtime
    .sessions()
    .then((records: import('../runtime/contract.ts').SessionSummary[]) => {
      selector.setSessions(toSessionRecords(records, ctx.options.cwd));
      ctx.tui.requestRender();
    })
    .catch((error: unknown) => {
      selector.setStatus(
        { type: 'error', message: error instanceof Error ? error.message : String(error) },
        4000
      );
    });
}

/** Session management picker (archive/restore/pin/unpin). */
/** Which sessions an action can act on: archived ones for restore, the complement otherwise. */
function sessionsForAction(
  records: readonly import('../runtime/contract.ts').SessionSummary[],
  sessionAction: string
): import('../runtime/contract.ts').SessionSummary[] {
  return records.filter((record) =>
    sessionAction === 'restore'
      ? record.archived
      : !record.archived &&
        (sessionAction === 'pin'
          ? !record.pinned
          : sessionAction === 'unpin'
            ? record.pinned
            : true)
  );
}

/** Fill a session-action picker with the sessions the action can act on. */
function fillSessionActionPicker(
  ctx: UIContext,
  picker: { setItems(items: unknown[]): void },
  records: readonly import('../runtime/contract.ts').SessionSummary[]
): void {
  // `selecting` is true while a picker panel is open, so the items are
  // filled in only then; a dismissed picker is left untouched.
  if (!ctx.selecting) return;
  picker.setItems(
    records.map((record) => ({
      value: record.id,
      label: record.title,
      description: [record.id === ctx.runtime.session?.id ? 'Current' : '', record.directory]
        .filter(Boolean)
        .join(' · '),
    }))
  );
  ctx.tui.requestRender();
}

export function openSessionActionPicker(ctx: UIContext, sessionAction: string): void {
  const title = {
    archive: 'Archive conversation',
    restore: 'Restore conversation',
    pin: 'Pin conversation',
    unpin: 'Unpin conversation',
  }[sessionAction] as string;
  let records: import('../runtime/contract.ts').SessionSummary[] = [];
  const picker = ctx.select([], title, (id: string) => {
    void ctx.runBusy(async () => {
      await ctx.runtime.manageSession(id, sessionAction as 'archive' | 'restore' | 'pin' | 'unpin');
      if (sessionAction === 'archive' && ctx.runtime.session?.id === id)
        await ctx.connect(ctx.route as import('../runtime/contract.ts').Route);
      ctx.add(
        {
          archive: 'Archived',
          restore: 'Restored',
          pin: 'Pinned',
          unpin: 'Unpinned',
        }[sessionAction] as string,
        records.find((record) => record.id === id)?.title ?? id
      );
    });
  });
  picker.setLoading();
  void ctx.runtime
    .sessions()
    .then((next) => {
      records = sessionsForAction(next, sessionAction);
      fillSessionActionPicker(ctx, picker, records);
    })
    .catch((error: unknown) => {
      if (ctx.selecting) ctx.dismissPanel();
      ctx.add('Error', error instanceof Error ? error.message : String(error));
    });
}
