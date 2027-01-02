/**
 * Slash command dispatch — one ordered table of handlers.
 *
 * Extracted from editor.onSubmit in ui.ts, then (2026-12-16, Q-1) from a
 * 649-line if-chain into a table. The order of the table IS the semantics:
 * the gates (bash mode, mid-turn queueing, pending startup connection, the
 * no-session and auth-failure guards) must sit exactly where they sit, and
 * every handler returns the same `CommandResult`.
 *
 * `test/ui-commands-dispatch.test.ts` pins the contract that matters: a
 * dropped or reordered branch fails there, not in a user's session.
 */

import { reportBug } from './bug-report.ts';
import { generateShareLink } from './session-share.ts';
import { parseBashMode } from './bash-mode.ts';
import type { UIContext } from './ui-types.ts';
import { isSlashCommand, shouldQueueDuringTurn } from './ui-helpers.ts';
import { HANDLED, type CommandHandler, type CommandResult } from './commands-core.ts';
import { cmdSettings, cmdPanelOpeners } from './commands-settings.ts';
import { cmdGndsp, cmdVibe, cmdLoop, cmdGoal, cmdSimpleActions } from './commands-modes.ts';
import { cmdAuth } from './commands-auth.ts';
import { cmdJobControl } from './commands-jobs.ts';
import { cmdAuthFailedGuard, cmdSession, cmdStatus } from './commands-reads.ts';
import { cmdFile, cmdTrustApply, cmdDsh } from './commands-attachments.ts';

export type { CommandResult };
export { parseLoopArgs } from './commands-core.ts';

// ===== Gates (must stay first, in this order) =====

/** Bash mode: `!cmd` / `!!cmd` runs locally and joins (or skips) the prompt. */
async function cmdBashMode(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  const bashIntent = parseBashMode(trimmed);
  if (bashIntent === undefined) return undefined;
  ctx.editor.addToHistory(trimmed);
  if (ctx.editor.getText() === trimmed) ctx.editor.setText('');
  ctx.add('You', trimmed);
  void ctx.runBash(bashIntent);
  return HANDLED;
}

/**
 * While a turn runs, a command either applies now (reads and overlays only —
 * see `canRunDuringTurn`) or is queued — it is never refused. `handleSubmit`
 * already gates plain prompts and bash mode before we get here; this second
 * gate covers the re-dispatch paths (`/dsh <cmd>`, direct `ctx.` calls).
 * The queued form is announced so the user knows it lands after this response.
 */
async function cmdQueueGate(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (!ctx.running || !shouldQueueDuringTurn(trimmed)) return undefined;
  ctx.enqueue(trimmed);
  if (isSlashCommand(trimmed)) ctx.add('Queued', `${trimmed} — will run after this response`);
  return HANDLED;
}

/**
 * A pending startup connection (boot failed on auth): replay the line after
 * the deferred connect succeeds. The four recovery commands are exempt so the
 * user can still fix the cause.
 */
async function cmdPendingStartup(
  ctx: UIContext,
  trimmed: string
): Promise<CommandResult | undefined> {
  if (
    !ctx.pendingStartupConnection ||
    ctx.runtime.session ||
    /^\/(?:model|new|clear|quit)(?:\s|$)/.test(trimmed)
  )
    return undefined;
  const pending = ctx.pendingStartupConnection;
  void ctx.connect(pending.route, { sessionId: pending.sessionId, startup: true }).then(() => {
    if (!ctx.closing && ctx.runtime.session) ctx.editor.onSubmit?.(trimmed);
  });
  return HANDLED;
}

// ===== Simple commands =====

async function cmdClear(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/clear') return undefined;
  void ctx.startNewConversation(true);
  return HANDLED;
}

async function cmdQuit(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/quit') return undefined;
  void ctx.stop();
  return HANDLED;
}

async function cmdBug(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/bug') return undefined;
  void (async () => {
    const url = await reportBug(ctx.runtime, ctx.options, trimmed.slice(4).trim());
    ctx.add('Bug Report', `Opened GitHub issue: ${url}`);
  })();
  return HANDLED;
}

async function cmdShare(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/share') return undefined;
  void (async () => {
    const url = await generateShareLink(ctx.runtime, ctx.options);
    ctx.add('Share', `Session share link: ${url}`);
  })();
  return HANDLED;
}

async function cmdChangelog(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/changelog') return undefined;
  const { showChangelog } = await import('./show-changelog.ts');
  showChangelog(ctx.tui, ctx.showPanel, ctx.dismissPanel);
  return HANDLED;
}

async function cmdCompact(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/compact' && !trimmed.startsWith('/compact ')) return undefined;
  if (!ctx.runtime.session) {
    ctx.add('Error', 'No active session. Run /model first.');
    return HANDLED;
  }
  void ctx.runBusy(async () => {
    const signal = new AbortController().signal;
    const result = await ctx.runtime.compactNow(signal);
    if (result) {
      const summary = Array.isArray(result.summary)
        ? result.summary
            .filter((b) => b.type === 'text')
            .map((b) => b.text)
            .join('\n')
        : '';
      ctx.add('Compaction', `Completed: ${summary.substring(0, 200) ?? 'done'}`);
    } else {
      ctx.add('Compaction', 'No compaction needed (no safe range found)');
    }
  }, 'Compacting…');
  return HANDLED;
}

async function cmdDebug(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/debug') return undefined;
  const width = ctx.tui.terminal.columns;
  const allLines = ctx.tui.render(width);
  const debugText = [
    `Debug output at ${new Date().toISOString()}`,
    `Terminal: ${width}x${ctx.tui.terminal.rows}`,
    `Total lines: ${allLines.length}`,
    '',
    ...allLines.map((line: string, idx: number) => `[${idx}] ${line}`),
  ].join('\n');
  ctx.add('Debug', `Debug log: ${allLines.length} lines rendered`);
  process.stdout.write(`${debugText}\n`);
  return HANDLED;
}

async function cmdCopy(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/copy') return undefined;
  void ctx.copyLastMessage();
  return HANDLED;
}

async function cmdName(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/name' && !trimmed.startsWith('/name ')) return undefined;
  const title = trimmed.slice(6).trim() || (await ctx.ask('New session title (Esc to cancel)'));
  if (title !== null) {
    void ctx.runBusy(async () => {
      const id = ctx.runtime.session?.id;
      if (id) ctx.add('Renamed', await ctx.runtime.renameSession(id, title));
    });
  }
  return HANDLED;
}

async function cmdHotkeys(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/hotkeys') return undefined;
  const lines = [
    'Keyboard Shortcuts',
    '',
    'Navigation:',
    '  Up/Down/Left/Right  Move cursor',
    '  Ctrl+Left/Right  Move by word',
    '  Home/End  Start/end of line',
    '  PgUp/PgDn  Page up/down',
    '',
    'Editing:',
    '  Enter  Send message',
    '  Shift+Enter  New line',
    '  Ctrl+W  Delete word backward',
    '  Ctrl+Delete  Delete word forward',
    '  Ctrl+U  Delete to line start',
    '  Ctrl+K  Delete to line end',
    '  Ctrl+Y  Paste deleted text',
    '  Ctrl+_  Undo',
    '',
    'App:',
    '  Esc  Cancel/abort',
    '  Ctrl+C  Clear editor (first) / exit (second)',
    '  Ctrl+D  Exit (when empty)',
    '  Ctrl+Z  Suspend to background',
    '  Shift+Tab  Cycle thinking level',
    '  Ctrl+P / Shift+Ctrl+P  Cycle models',
    '  Ctrl+L  Open model selector',
    '  Ctrl+O  Toggle tool output',
    '  Ctrl+T  Toggle thinking blocks',
    '  Ctrl+G  External editor',
    '  Ctrl+X  Copy last message',
    '  Alt+Enter  Queue follow-up',
    '  Alt+Up  Restore queued messages',
    '  Ctrl+V  Paste from clipboard',
    '  /  Slash commands',
    '  !  Run bash command',
    '  !!  Run bash command (excluded from context)',
  ];
  ctx.add('Hotkeys', lines.join('\n'));
  return HANDLED;
}

// ===== Session-opening commands =====

/** Clone: `/fork` at the newest completed turn — the same seam, one fewer choice. */
async function cmdClone(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/clone') return undefined;
  const points = ctx.runtime.forkPoints();
  if (!points.length) {
    ctx.add('Error', 'Nothing to clone yet.');
    return HANDLED;
  }
  const boundary = Number(points.at(-1)?.value);
  void ctx.runBusy(async () => {
    const childId = await ctx.runtime.forkSession(boundary);
    await ctx.connect(ctx.route as import('../runtime/contract.ts').Route, {
      sessionId: childId,
    });
    ctx.add('Cloned', childId);
  });
  return HANDLED;
}

// ===== Guards (position is semantics: everything after these is blocked) =====

/** Commands from here on need a live session. */
async function cmdNoSessionGuard(
  ctx: UIContext,
  _trimmed: string
): Promise<CommandResult | undefined> {
  if (ctx.runtime.session) return undefined;
  ctx.add('Error', 'No model selected. Run /model.');
  return HANDLED;
}

// ===== Session-bound commands =====

async function cmdRename(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  const renameCommand = /^\/rename(?:\s+([\s\S]*))?$/.exec(trimmed);
  if (!renameCommand) return undefined;
  // The no-session guard has already refused this path without a session; the
  // optional id is belt-and-braces so a future reordering cannot throw here.
  const id = ctx.runtime.session?.id;
  void ctx.runBusy(async () => {
    const title = renameCommand[1]?.trim() || (await ctx.ask('New session title (Esc to cancel)'));
    if (title !== null && id !== undefined)
      ctx.add('Renamed', await ctx.runtime.renameSession(id, title));
  });
  return HANDLED;
}

async function cmdFork(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/fork') return undefined;
  const points = ctx.runtime.forkPoints().reverse();
  if (!points.length) {
    ctx.add('Error', 'No completed turns to fork from.');
    return HANDLED;
  }
  const messages = points.map((p: { value: string; description?: string; label?: string }) => ({
    id: p.value,
    text: p.description || p.label || '',
  }));
  const { UserMessageSelectorComponent } = await import('./components/user-message-selector.ts');
  const picker = new UserMessageSelectorComponent(
    messages,
    (id: string) => {
      void ctx.runBusy(async () => {
        const result = await ctx.runtime.switchToForkedSession(Number(id));
        await ctx.connect(ctx.route as import('../runtime/contract.ts').Route, {
          sessionId: result.sessionId,
        });
        if (result.cwdChanged && result.newCwd) {
          ctx.add('Forked', `${result.sessionId} (cwd changed to ${result.newCwd})`);
        } else {
          ctx.add('Forked', result.sessionId);
        }
      });
    },
    ctx.dismissPanel
  );
  ctx.showPanel(picker);
  return HANDLED;
}

/** Archive/restore/pin/unpin: one picker, four actions. */
async function cmdSessionAction(
  ctx: UIContext,
  trimmed: string
): Promise<CommandResult | undefined> {
  const sessionAction = /^\/(archive|restore|pin|unpin)$/.exec(trimmed)?.[1] as
    | 'archive'
    | 'restore'
    | 'pin'
    | 'unpin'
    | undefined;
  if (!sessionAction) return undefined;
  ctx.openSessionActionPicker(sessionAction);
  return HANDLED;
}

// ===== Resume / cd =====

/** Apply a resume or directory choice. */
async function applyChoice(ctx: UIContext, name: string, value: string): Promise<void> {
  if (name === 'resume') {
    await ctx.applyResume(value);
    return;
  }
  ctx.options.cwd = await ctx.runtime.cd(value);
  ctx.setAutocomplete();
  ctx.add('Directory', ctx.options.cwd);
}

/** The picker fallback when `/cd` names no directory. */
async function openDirectoryPicker(
  ctx: UIContext,
  kind: 'directories' | 'sessions',
  apply: (value: string) => Promise<void>
): Promise<void> {
  const { SearchPicker } = await import('./picker.ts');
  const picker = new SearchPicker(
    [],
    'Directories',
    Math.max(1, Math.min(6, ctx.tui.terminal.rows - 10)),
    undefined,
    true
  );
  picker.onSelect = (value) => {
    void ctx.runBusy(() => apply(value));
  };
  picker.setLoading();
  try {
    const choices = await ctx.runtime.choices(kind);
    if (ctx.selecting) picker.setItems(choices.options, choices.current);
  } catch (error) {
    if (ctx.selecting) ctx.dismissPanel();
    throw error;
  }
}

async function cmdResumeOrCd(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  const choiceCommand = /^\/(resume|cd)(?:\s+(.*))?$/.exec(trimmed);
  if (!choiceCommand) return undefined;
  const name = choiceCommand[1];
  if (!name) return undefined;
  const argument = choiceCommand[2]?.trim();
  const kind = name === 'resume' ? 'sessions' : 'directories';
  void ctx.runBusy(async () => {
    if (argument) await applyChoice(ctx, name, argument);
    else if (name === 'resume') ctx.openSessionPicker();
    else await openDirectoryPicker(ctx, kind, (value) => applyChoice(ctx, name, value));
  });
  return HANDLED;
}

/**
 * The dispatch table. Order is semantics — see the module comment and
 * `test/ui-commands-dispatch.test.ts`.
 */
const COMMAND_HANDLERS: readonly CommandHandler[] = [
  // Gates: they pre-empt every command below.
  cmdBashMode,
  cmdQueueGate,
  cmdPendingStartup,
  // Simple commands.
  cmdClear,
  cmdQuit,
  cmdBug,
  cmdShare,
  cmdChangelog,
  cmdCompact,
  cmdDebug,
  cmdCopy,
  cmdName,
  cmdHotkeys,
  // Session-opening commands.
  cmdClone,
  cmdSettings,
  cmdPanelOpeners,
  // Mode arming.
  cmdGndsp,
  cmdVibe,
  cmdLoop,
  cmdGoal,
  // Simple actions.
  cmdSimpleActions,
  // Auth.
  cmdAuth,
  // Guard: everything below needs a live session.
  cmdNoSessionGuard,
  // Session-bound commands.
  cmdRename,
  cmdFork,
  cmdSessionAction,
  cmdJobControl,
  cmdResumeOrCd,
  // Guard: an auth failure blocks everything but reads and recovery.
  cmdAuthFailedGuard,
  // Reads.
  cmdSession,
  cmdStatus,
  // Attachments and internal paths.
  cmdFile,
  cmdTrustApply,
  cmdDsh,
];

export async function handleSlashCommand(ctx: UIContext, text: string): Promise<CommandResult> {
  const trimmed = text.trim();
  for (const handler of COMMAND_HANDLERS) {
    const result = await handler(ctx, trimmed);
    if (result !== undefined) return result;
  }
  return { handled: false, shouldReturn: false };
}
