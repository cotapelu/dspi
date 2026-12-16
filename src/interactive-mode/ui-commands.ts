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

import { normalizeProvider } from '../runtime/provider.ts';

import { join } from 'node:path';
import { cwd } from 'node:process';

import { handleSubmit, toggleGndsp } from './ui-streaming.ts';

import { reportBug } from './bug-report.ts';

import { generateShareLink } from './session-share.ts';
import { writeUiSettings } from './settings-store.ts';

import { parseBashMode } from './bash-mode.ts';
import { StatusPanel } from './presentation.ts';
import type { UIContext } from './ui-types.ts';
import { isSlashCommand, readFirstReadable, shouldQueueDuringTurn } from './ui-helpers.ts';

/** Persist UI settings to disk (fire-and-forget). */
async function saveUiSettings(ctx: UIContext): Promise<void> {
  await writeUiSettings(ctx.uiSettings);
}

/** One of the three vibe levels, or `undefined` for anything else. */
function parseVibeLevel(token: string): 'explore' | 'build' | 'anything' | undefined {
  return token === 'explore' || token === 'build' || token === 'anything' ? token : undefined;
}

/**
 * One `/loop` budget token: a bare integer is a round count (`20`), an
 * `s`/`m`/`h` suffixed number a wall-clock duration (`5m`). Returns
 * `undefined` for anything else, so the caller can print usage instead of
 * guessing — the duplicate detection is the caller's, since it owns the
 * accumulated budgets.
 */
function parseLoopBudget(
  token: string,
): { maxIterations?: number; maxDurationMs?: number } | undefined {
  const rounds = /^(\d+)$/.exec(token);
  if (rounds !== null) {
    const value = Number(rounds[1]);
    if (!Number.isSafeInteger(value) || value < 1) return undefined;
    return { maxIterations: value };
  }
  const duration = /^(\d+)(s|m|h)$/.exec(token);
  if (duration !== null) {
    const value = Number(duration[1]);
    if (!Number.isSafeInteger(value) || value < 1) return undefined;
    const unit = duration[2];
    return {
      maxDurationMs:
        unit === 's' ? value * 1_000 : unit === 'm' ? value * 60_000 : value * 3_600_000,
    };
  }
  return undefined;
}

/**
 * Merge one budget into the accumulated config. Returns false on a duplicate
 * budget (`/loop 10 20` names the round budget twice) — refused rather than
 * silently keeping the first.
 */
function mergeLoopBudget(
  config: { maxIterations?: number; maxDurationMs?: number },
  budget: { maxIterations?: number; maxDurationMs?: number },
): boolean {
  if (budget.maxIterations !== undefined) {
    if (config.maxIterations !== undefined) return false;
    config.maxIterations = budget.maxIterations;
  }
  if (budget.maxDurationMs !== undefined) {
    if (config.maxDurationMs !== undefined) return false;
    config.maxDurationMs = budget.maxDurationMs;
  }
  return true;
}

/**
 * Parse `/loop` arguments into a loop configuration.
 *
 * Two independent budgets in either order, either may be omitted. A duplicate
 * budget is refused so the caller prints usage instead of guessing.
 */
export function parseLoopArgs(
  args: string,
): { maxIterations?: number; maxDurationMs?: number } | undefined {
  const config: { maxIterations?: number; maxDurationMs?: number } = {};
  for (const token of args.split(/\s+/)) {
    const budget = parseLoopBudget(token);
    if (budget === undefined || !mergeLoopBudget(config, budget)) return undefined;
  }
  if (config.maxIterations === undefined && config.maxDurationMs === undefined) return undefined;
  return config;
}

// ===== Dispatch machinery =====

/**
 * What a slash command reports back to the submit path.
 * - handled: true if the command was recognized
 * - shouldReturn: true if processing should stop after this command
 */
export type CommandResult = { handled: boolean; shouldReturn: boolean };

/**
 * One table entry. Returns a result when it owns the line, `undefined` when
 * the next handler should try — so the dispatcher stays a loop, and adding a
 * command never grows the dispatcher's complexity.
 */
type CommandHandler = (ctx: UIContext, trimmed: string) => Promise<CommandResult | undefined>;

const HANDLED: CommandResult = { handled: true, shouldReturn: true };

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
  trimmed: string,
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
  const _instructions = trimmed.slice(8).trim();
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

/** Apply one toggle flip: persist it, mirror it to the tool log, announce it. */
function applySettingsToggle(ctx: UIContext, key: string, value: boolean): void {
  if (key === 'confirmExit') {
    ctx.uiSettings.confirmExit = value;
    void saveUiSettings(ctx);
    ctx.add('Settings', `Confirm on exit: ${value ? 'on' : 'off'}`);
  } else if (key === 'autoResizeImages') {
    ctx.uiSettings.autoResizeImages = value;
    ctx.toolLog.imageSettings.autoResizeImages = value;
    void saveUiSettings(ctx);
    ctx.add('Settings', `Auto-resize images: ${value ? 'on' : 'off'}`);
  } else if (key === 'blockImages') {
    ctx.uiSettings.blockImages = value;
    ctx.toolLog.imageSettings.blockImages = value;
    void saveUiSettings(ctx);
    ctx.add('Settings', `Block images: ${value ? 'on' : 'off'}`);
  }
}

/** Apply one select cycle: persist it, mirror it where it is read, announce it. */
function applySettingsSelect(ctx: UIContext, key: string, value: string): void {
  if (key === 'mermaidMode') {
    ctx.uiSettings.mermaidMode = value as import('./settings-store.ts').MermaidMode;
    ctx.mermaidMode.current = value as import('./settings-store.ts').MermaidMode;
    void saveUiSettings(ctx);
    ctx.add('Settings', `Mermaid diagrams: ${value}`);
  } else if (key === 'showImages') {
    ctx.uiSettings.showImages = value === 'true';
    void saveUiSettings(ctx);
    ctx.add('Settings', `Show images: ${value}`);
  } else if (key === 'imageWidthCells') {
    ctx.uiSettings.imageWidthCells = parseInt(value, 10) || 40;
    ctx.toolLog.imageSettings.imageWidthCells = ctx.uiSettings.imageWidthCells;
    void saveUiSettings(ctx);
    ctx.add('Settings', `Image width: ${ctx.uiSettings.imageWidthCells} cells`);
  }
}

/** The rows that open another selector instead of flipping a stored value. */
function activateSettingsRow(ctx: UIContext, key: string): boolean {
  if (key === 'theme') {
    ctx.openThemePicker();
    return true;
  }
  if (key === 'submenu') {
    void ctx.openSettingsSubmenu();
    return true;
  }
  if (key === 'showImages') {
    void ctx.openShowImagesSelector();
    return true;
  }
  return false;
}

async function cmdSettings(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/settings') return undefined;
  const { SettingsSelectorComponent } = await import('./settings-selector.ts');
  const settings = new SettingsSelectorComponent(ctx.tui, {
    currentTheme: (await import('./theme.ts')).currentThemeName_(),
    confirmExit: ctx.uiSettings.confirmExit,
    mermaidMode: ctx.uiSettings.mermaidMode,
    onToggle: (key, value) => applySettingsToggle(ctx, key, value),
    onSelect: (key, value) => applySettingsSelect(ctx, key, value),
  });
  settings.onActivate = (key: string) => activateSettingsRow(ctx, key);
  settings.onCancel = ctx.dismissPanel;
  ctx.showPanel(settings);
  return HANDLED;
}

/** Panels that only open a picker — the mutation happens inside the picker. */
const PANEL_OPENERS: Record<string, (ctx: UIContext) => void> = {
  '/scoped-models': (ctx) => void ctx.openScopedModelsPicker(),
  '/config': (ctx) => void ctx.openConfigSelector(),
  '/tree': (ctx) => void ctx.openTreeSelector(),
  '/todo': (ctx) => void ctx.openTodoPanel(),
  '/agents': (ctx) => void ctx.openSubagentPanel(),
  '/trust': (ctx) => void ctx.openTrustSelector(),
  '/import': (ctx) => void ctx.openImportSession(),
};

async function cmdPanelOpeners(
  ctx: UIContext,
  trimmed: string,
): Promise<CommandResult | undefined> {
  const open = PANEL_OPENERS[trimmed];
  if (open === undefined) return undefined;
  open(ctx);
  return HANDLED;
}

// ===== Mode arming =====

async function cmdGndsp(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/gndsp') return undefined;
  const on = toggleGndsp(ctx);
  ctx.add(
    'Goal',
    on
      ? 'Auto-continue on — after each completed turn, GNDSP.md is submitted as a prompt 45s later.'
      : 'Auto-continue off.',
  );
  return HANDLED;
}

/** A bare `/vibe on` re-arms the level the user last asked for. */
function startRememberedVibe(ctx: UIContext): void {
  const level = ctx.uiSettings.vibeLevel ?? 'build';
  ctx.runtime.startVibe(level);
  ctx.add('Vibe', `On — level ${level}.`);
}

/**
 * `/vibe`, `/vibe status`, `/vibe off`, `/vibe explore|build|anything|on`.
 * A bare `/vibe on` re-arms the level the user last asked for.
 */
async function cmdVibe(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/vibe' && !trimmed.startsWith('/vibe ')) return undefined;
  const vibeArgs = trimmed.slice(5).trim();
  if (vibeArgs === '' || vibeArgs === 'status') {
    const vibe = ctx.runtime.vibeStatus();
    ctx.add('Vibe', vibe.enabled ? `On — level ${vibe.level}.` : 'Off.');
    return HANDLED;
  }
  if (vibeArgs === 'off' || vibeArgs === 'stop') {
    ctx.runtime.stopVibe();
    ctx.add('Vibe', 'Off.');
    return HANDLED;
  }
  const level = parseVibeLevel(vibeArgs);
  if (level !== undefined) {
    ctx.uiSettings.vibeLevel = level;
    await saveUiSettings(ctx);
    ctx.runtime.startVibe(level);
    ctx.add('Vibe', `On — level ${level}.`);
    return HANDLED;
  }
  if (vibeArgs === 'on') {
    startRememberedVibe(ctx);
    return HANDLED;
  }
  ctx.add('Vibe', 'Usage: /vibe explore | build | anything | on | off.');
  return HANDLED;
}

/**
 * `/loop`, `/loop 20`, `/loop 20 5m`, `/loop off`. The round budget and the
 * wall-clock budget are independent and either may be omitted.
 */
/** The one-line loop status row. */
function loopStatusText(status: {
  enabled: boolean;
  iteration: number;
  maxIterations?: number;
  active: boolean;
}): string {
  if (!status.enabled) return 'Off.';
  const rounds = `${status.iteration}${status.maxIterations === undefined ? '' : `/${status.maxIterations}`}`;
  return `On — round ${rounds}${status.active ? ' (round queued)' : ''}.`;
}

/** Arm the loop and announce both budgets. */
function startLoopWithBudget(
  ctx: UIContext,
  config: { maxIterations?: number; maxDurationMs?: number },
): void {
  ctx.runtime.startLoop(config);
  const parts: string[] = [];
  if (config.maxIterations !== undefined) parts.push(`${config.maxIterations} rounds`);
  if (config.maxDurationMs !== undefined) parts.push(`${Math.round(config.maxDurationMs / 1000)}s`);
  ctx.add('Loop', `On — ${parts.join(' or ') === '' ? 'unbounded' : parts.join(' or ')}.`);
}

async function cmdLoop(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/loop' && !trimmed.startsWith('/loop ')) return undefined;
  const args = trimmed.slice(5).trim();
  if (args === '' || args === 'status') {
    ctx.add('Loop', loopStatusText(ctx.runtime.loopStatus()));
    return HANDLED;
  }
  if (args === 'off' || args === 'stop') {
    ctx.runtime.stopLoop();
    ctx.add('Loop', 'Off.');
    return HANDLED;
  }
  if (args === 'config' || args === 'setup') {
    // The budget panel asks through the same `ctx.ask` seam `/import` uses, so
    // it works during boot recovery and mid-turn alike.
    void ctx.openLoopPanel();
    return HANDLED;
  }
  const config = parseLoopArgs(args);
  if (config === undefined) {
    ctx.add(
      'Loop',
      'Usage: /loop [rounds] [duration] — e.g. `/loop 20 5m`, `/loop 10`, `/loop 5m`, off.',
    );
    return HANDLED;
  }
  startLoopWithBudget(ctx, config);
  return HANDLED;
}

/**
 * Submit GOAL.md (or AUTO-CONTINUE.md) as a prompt — exactly like a typed
 * line: one `You` row plus a real turn.
 */
async function cmdGoal(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/goaldsp') return undefined;
  const content = readFirstReadable([join(cwd(), 'GOAL.md'), join(cwd(), 'AUTO-CONTINUE.md')]);
  if (!content) {
    ctx.add('Goal', 'Không có nội dung mục tiêu nào.');
    return HANDLED;
  }
  // A leading "/" makes `handleSubmit` route the line through
  // `handleSlashCommand`, so the file would run as a command instead of
  // reaching the model. Refuse it loudly instead.
  if (content.startsWith('/')) {
    ctx.add('Error', 'Goal file must not start with "/" — it would run as a slash command.');
    return HANDLED;
  }
  // Submit exactly like a typed prompt: one `You` row plus a real turn. While
  // a turn runs the mid-turn guard above queues this command, so the prompt
  // is never dropped on a busy session.
  await handleSubmit(ctx, content);
  return HANDLED;
}

/** Actions that fire-and-forget on the orchestrator. */
const SIMPLE_ACTIONS: Record<string, (ctx: UIContext) => void> = {
  '/reload': (ctx) => void ctx.reloadResources(),
  '/model': (ctx) => void ctx.pickModel(),
  '/effort': (ctx) => void ctx.openThinkingSelector(),
  '/new': (ctx) => void ctx.startNewConversation(false),
};

async function cmdSimpleActions(
  ctx: UIContext,
  trimmed: string,
): Promise<CommandResult | undefined> {
  const action = SIMPLE_ACTIONS[trimmed];
  if (action === undefined) return undefined;
  action(ctx);
  return HANDLED;
}

// ===== Auth =====

/** The provider must be in the runtime's list, or the user gets the list. */
function authProviderAvailable(ctx: UIContext, provider: string): boolean {
  const available = ctx.runtime.authProviders();
  if (
    available.some((item: import('../runtime/contract.ts').AuthProvider) => item.value === provider)
  )
    return true;
  ctx.add(
    'Error',
    `Unknown provider: ${provider}. Choose from: ${available
      .map((item: import('../runtime/contract.ts').AuthProvider) => item.value)
      .join(', ')}.`,
  );
  return false;
}

async function cmdAuth(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  const authCommand = /^\/(login|logout)(?:\s+(.*))?$/.exec(trimmed);
  if (!authCommand) return undefined;
  const action = authCommand[1] as 'login' | 'logout';
  const argument = authCommand[2]?.trim();
  if (argument && /\s/.test(argument)) {
    ctx.add('Error', `Usage: /${action} [provider]`);
    return HANDLED;
  }
  const provider = argument ? normalizeProvider(argument) : undefined;
  if (provider !== undefined && !authProviderAvailable(ctx, provider)) return HANDLED;
  if (action === 'login') void ctx.signIn(provider);
  else void ctx.signOut(provider);
  return HANDLED;
}

// ===== Guards (position is semantics: everything after these is blocked) =====

/** Commands from here on need a live session. */
async function cmdNoSessionGuard(
  ctx: UIContext,
  _trimmed: string,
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
    ctx.dismissPanel,
  );
  ctx.showPanel(picker);
  return HANDLED;
}

/** Archive/restore/pin/unpin: one picker, four actions. */
async function cmdSessionAction(
  ctx: UIContext,
  trimmed: string,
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

// ===== Job control =====

/** Append one job's output to the transcript (the `ps` presentation). */
async function showJobOutput(ctx: UIContext, text: string): Promise<void> {
  const { Text } = await import('@earendil-works/pi-tui');
  const { safeText } = await import('./theme.ts');
  ctx.transcript.addChild(new Text(safeText(text), 2, 1));
  ctx.tui.requestRender();
}

/** The picker fallback when `/ps` or `/stop` names no job. */
async function openJobPicker(
  ctx: UIContext,
  stopping: boolean,
  perform: (id: string) => Promise<void>,
  handleError: (error: unknown) => void,
): Promise<void> {
  const { SearchPicker } = await import('./picker.ts');
  const picker = new SearchPicker(
    [],
    stopping ? 'Stop job' : 'Background jobs',
    Math.max(1, Math.min(6, ctx.tui.terminal.rows - 10)),
    undefined,
    true,
  );
  picker.onSelect = (id) => {
    void perform(id).catch(handleError);
  };
  picker.setLoading();
  void ctx.runtime
    .jobs()
    .then((jobs: import('../runtime/runtime.ts').JobInfo[]) => {
      if (!ctx.selecting) return;
      picker.setItems(
        jobs
          .filter(
            (job: import('../runtime/runtime.ts').JobInfo) =>
              !stopping || job.status === 'running' || job.status === 'stopping',
          )
          .map((job: import('../runtime/runtime.ts').JobInfo) => ({
            value: job.id,
            label: job.label,
            description: `${job.status} · ${job.id}${job.progress ? ' · ' + job.progress : ''}`,
          })),
      );
      ctx.tui.requestRender();
    })
    .catch((error: unknown) => {
      if (ctx.selecting) ctx.dismissPanel();
      handleError(error);
    });
}

async function cmdJobControl(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  const jobCommand = /^\/(ps|stop)(?:\s+(\S+))?$/.exec(trimmed);
  if (!jobCommand) return undefined;
  const stopping = jobCommand[1] === 'stop';
  const handleError = (error: unknown) =>
    ctx.add('Error', error instanceof Error ? error.message : String(error));
  const perform = async (id: string) => {
    const result = await ctx.runtime.job(id, stopping);
    const text = typeof result === 'string' ? result : (result?.text ?? '');
    if (stopping) ctx.add('Job', `${id} · ${text || 'stopped'}`);
    else await showJobOutput(ctx, text);
  };
  if (jobCommand[2]) void perform(jobCommand[2]).catch(handleError);
  else await openJobPicker(ctx, stopping, perform, handleError);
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
  apply: (value: string) => Promise<void>,
): Promise<void> {
  const { SearchPicker } = await import('./picker.ts');
  const picker = new SearchPicker(
    [],
    'Directories',
    Math.max(1, Math.min(6, ctx.tui.terminal.rows - 10)),
    undefined,
    true,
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
  const argument = choiceCommand[2]?.trim();
  const kind = name === 'resume' ? 'sessions' : 'directories';
  void ctx.runBusy(async () => {
    if (argument) await applyChoice(ctx, name, argument);
    else if (name === 'resume') ctx.openSessionPicker();
    else await openDirectoryPicker(ctx, kind, (value) => applyChoice(ctx, name, value));
  });
  return HANDLED;
}

// ===== Reads =====

/**
 * After an auth failure only reads and the recovery commands stay usable;
 * everything else gets the login hint.
 */
async function cmdAuthFailedGuard(
  ctx: UIContext,
  trimmed: string,
): Promise<CommandResult | undefined> {
  if (!ctx.runtime.authFailed || !trimmed.startsWith('/') || trimmed === '/status')
    return undefined;
  ctx.add('Error', 'Login failed. Run /login.');
  return HANDLED;
}

async function cmdSession(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/session') return undefined;
  ctx.add('Session', ctx.runtime.session?.id ?? 'No active session.');
  return HANDLED;
}

async function cmdStatus(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed !== '/status') return undefined;
  // Read-only: no busy slot, no editor gate, no status-row clobber while a
  // turn streams — the row simply appears when the stats read lands.
  ctx.update();
  let panel: StatusPanel | undefined;
  const showSnapshot = (next: import('../utils/stats.ts').SessionStats) => {
    if (ctx.closing) return;
    ctx.stats = next;
    if (panel) panel.updateStats(next);
    else {
      panel = new StatusPanel(next);
      ctx.transcript.addChild(panel);
    }
    ctx.tui.requestRender();
  };
  void ctx.runtime
    .stats(!ctx.running, showSnapshot)
    .then(showSnapshot)
    .catch((error: unknown) => {
      if (panel) ctx.transcript.removeChild(panel);
      ctx.stats = undefined;
      ctx.add('Error', error instanceof Error ? error.message : String(error));
    })
    .finally(() => {
      ctx.update();
    });
  return HANDLED;
}

// ===== Attachments & internal paths =====

async function cmdFile(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (!/^\/file(?:\s|$)/.test(trimmed)) return undefined;
  const path = trimmed.slice(5).trim();
  if (!path) {
    ctx.add('File', 'Usage: /file <path> · /file clear');
    return HANDLED;
  }
  if (path === 'clear') {
    ctx.pendingFiles = [];
    ctx.add('File', 'Attachments cleared.');
    return HANDLED;
  }
  void ctx.runBusy(async () => {
    ctx.pendingFiles.push(await ctx.runtime.attach(path));
    ctx.add('Attached', path);
  }, 'Error');
  return HANDLED;
}

/** Internal deferred trust application (from the /trust picker). */
async function cmdTrustApply(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (!trimmed.startsWith('/trust-apply ')) return undefined;
  const [, action, ...cwdParts] = trimmed.split(' ');
  const trustCwd = cwdParts.join(' ');
  if (action === 'trust' || action === 'distrust') {
    try {
      const workspaceRegistry = ctx.runtime.ctx.get('workspaceRegistry') as
        | { set: (cwd: string, val: { trusted: boolean }) => void }
        | undefined;
      workspaceRegistry?.set(trustCwd, { trusted: action === 'trust' });
      ctx.add('Trust', `Project ${action === 'trust' ? 'trusted' : 'untrusted'}`);
    } catch (error) {
      ctx.add('Error', error instanceof Error ? error.message : String(error));
    }
  }
  return HANDLED;
}

/**
 * `/dsh <command>` re-dispatches into the native DSH command path. The bare
 * `/dsh` prints usage.
 */
async function cmdDsh(ctx: UIContext, trimmed: string): Promise<CommandResult | undefined> {
  if (trimmed === '/dsh') {
    ctx.add('dsh', 'Usage: /dsh <command> [arguments]');
    return HANDLED;
  }
  if (!trimmed.startsWith('/dsh ')) return undefined;
  const newText = '/' + trimmed.slice(5).trimStart().replace(/^\//, '');
  return ctx.handleSlashCommand(newText);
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
