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
 * Parse `/loop` arguments into a loop configuration.
 *
 * Two independent budgets: a bare integer is a round count (`20`), and a
 * number with an `s`/`m`/`h` suffix is a wall-clock duration (`5m`). Either
 * order is accepted and either may be omitted. Returns `undefined` for
 * anything else, so the caller can print usage instead of guessing.
 */
export function parseLoopArgs(
  args: string,
): { maxIterations?: number; maxDurationMs?: number } | undefined {
  let maxIterations: number | undefined;
  let maxDurationMs: number | undefined;
  for (const token of args.split(/\s+/)) {
    const rounds = /^(\d+)$/.exec(token);
    if (rounds !== null) {
      if (maxIterations !== undefined) return undefined;
      const value = Number(rounds[1]);
      if (!Number.isSafeInteger(value) || value < 1) return undefined;
      maxIterations = value;
      continue;
    }
    const duration = /^(\d+)(s|m|h)$/.exec(token);
    if (duration !== null) {
      if (maxDurationMs !== undefined) return undefined;
      const value = Number(duration[1]);
      if (!Number.isSafeInteger(value) || value < 1) return undefined;
      const unit = duration[2];
      maxDurationMs =
        unit === 's' ? value * 1_000 : unit === 'm' ? value * 60_000 : value * 3_600_000;
      continue;
    }
    return undefined;
  }
  if (maxIterations === undefined && maxDurationMs === undefined) return undefined;
  return {
    ...(maxIterations === undefined ? {} : { maxIterations }),
    ...(maxDurationMs === undefined ? {} : { maxDurationMs }),
  };
}

/**
 * Slash command handlers - extracted from editor.onSubmit in ui.ts.
 * Returns { handled: boolean; shouldReturn: boolean }
 * - handled: true if command was recognized
 * - shouldReturn: true if processing should stop after this command
 */
export async function handleSlashCommand(
  ctx: UIContext,
  text: string,
): Promise<{ handled: boolean; shouldReturn: boolean }> {
  const trimmed = text.trim();

  // Bash mode
  const bashIntent = parseBashMode(trimmed);
  if (bashIntent !== undefined) {
    ctx.editor.addToHistory(trimmed);
    if (ctx.editor.getText() === trimmed) ctx.editor.setText('');
    ctx.add('You', trimmed);
    void ctx.runBash(bashIntent);
    return { handled: true, shouldReturn: true };
  }

  // While a turn runs, a command either applies now (reads and overlays only —
  // see `canRunDuringTurn`) or is queued — it is never refused. `handleSubmit`
  // already gates plain prompts and bash mode before we get here; this second
  // gate covers the re-dispatch paths (`/dsh <cmd>`, direct `ctx.` calls).
  // The queued form is announced so the user knows it lands after this response.
  if (ctx.running && shouldQueueDuringTurn(trimmed)) {
    ctx.enqueue(trimmed);
    if (isSlashCommand(trimmed)) ctx.add('Queued', `${trimmed} — will run after this response`);
    return { handled: true, shouldReturn: true };
  }

  // Pending startup connection
  if (
    ctx.pendingStartupConnection &&
    !ctx.runtime.session &&
    !/^\/(?:model|new|clear|quit)(?:\s|$)/.test(trimmed)
  ) {
    const pending = ctx.pendingStartupConnection;
    void ctx.connect(pending.route, { sessionId: pending.sessionId, startup: true }).then(() => {
      if (!ctx.closing && ctx.runtime.session) ctx.editor.onSubmit?.(trimmed);
    });
    return { handled: true, shouldReturn: true };
  }

  // Authentication for a plain prompt is checked exactly once, in the submit
  // path (`ui-streaming.handleSubmit`). It used to be duplicated here, so
  // every keystroke of Enter cost two credential probes (two IPC round-trips
  // to the runtime) and two `blockedPrompt`/history side-effect blocks.

  // Simple commands
  if (trimmed === '/clear') {
    void ctx.startNewConversation(true);
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/quit') {
    void ctx.stop();
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/bug') {
    void (async () => {
      const url = await reportBug(ctx.runtime, ctx.options, trimmed.slice(4).trim());
      ctx.add('Bug Report', `Opened GitHub issue: ${url}`);
    })();
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/share') {
    void (async () => {
      const url = await generateShareLink(ctx.runtime, ctx.options);
      ctx.add('Share', `Session share link: ${url}`);
    })();
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/changelog') {
    const { showChangelog } = await import('./show-changelog.ts');
    showChangelog(ctx.tui, ctx.showPanel, ctx.dismissPanel);
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/compact' || trimmed.startsWith('/compact ')) {
    const _instructions = trimmed.slice(8).trim();
    if (!ctx.runtime.session) {
      ctx.add('Error', 'No active session. Run /model first.');
      return { handled: true, shouldReturn: true };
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
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/debug') {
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
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/copy') {
    void ctx.copyLastMessage();
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/name' || trimmed.startsWith('/name ')) {
    const title = trimmed.slice(6).trim() || (await ctx.ask('New session title (Esc to cancel)'));
    if (title !== null) {
      void ctx.runBusy(async () => {
        const id = ctx.runtime.session?.id;
        if (id) ctx.add('Renamed', await ctx.runtime.renameSession(id, title));
      });
    }
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/hotkeys') {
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
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/clone') {
    // /clone is /fork at the newest completed turn: the same seam, one fewer
    // choice. `/fork` asks first; this path takes the last point directly.
    const points = ctx.runtime.forkPoints();
    if (!points.length) {
      ctx.add('Error', 'Nothing to clone yet.');
      return { handled: true, shouldReturn: true };
    }
    const boundary = Number(points.at(-1)?.value);
    void ctx.runBusy(async () => {
      const childId = await ctx.runtime.forkSession(boundary);
      await ctx.connect(ctx.route as import('../runtime/contract.ts').Route, {
        sessionId: childId,
      });
      ctx.add('Cloned', childId);
    });
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/settings') {
    const { SettingsSelectorComponent } = await import('./settings-selector.ts');
    const settings = new SettingsSelectorComponent(ctx.tui, {
      currentTheme: (await import('./theme.ts')).currentThemeName_(),
      confirmExit: ctx.uiSettings.confirmExit,
      mermaidMode: ctx.uiSettings.mermaidMode,
      onToggle: (key, value) => {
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
      },
      onSelect: (key, value) => {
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
      },
    });
    settings.onActivate = (key: string) => {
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
    };
    settings.onCancel = ctx.dismissPanel;
    ctx.showPanel(settings);
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/scoped-models') {
    void ctx.openScopedModelsPicker();
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/config') {
    void ctx.openConfigSelector();
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/tree') {
    void ctx.openTreeSelector();
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/todo') {
    void ctx.openTodoPanel();
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/agents') {
    void ctx.openSubagentPanel();
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/trust') {
    void ctx.openTrustSelector();
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/import') {
    void ctx.openImportSession();
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/gndsp') {
    const on = toggleGndsp(ctx);
    ctx.add(
      'Goal',
      on
        ? 'Auto-continue on — after each completed turn, GNDSP.md is submitted as a prompt 45s later.'
        : 'Auto-continue off.',
    );
    return { handled: true, shouldReturn: true };
  }
  // `/loop`, `/loop 20`, `/loop 20 5m`, `/loop off`. The round budget and the
  // wall-clock budget are independent and either may be omitted.
  if (trimmed === '/vibe' || trimmed.startsWith('/vibe ')) {
    const vibeArgs = trimmed.slice(5).trim();
    if (vibeArgs === '' || vibeArgs === 'status') {
      const vibe = ctx.runtime.vibeStatus();
      ctx.add('Vibe', vibe.enabled ? `On — level ${vibe.level}.` : 'Off.');
      return { handled: true, shouldReturn: true };
    }
    if (vibeArgs === 'off' || vibeArgs === 'stop') {
      ctx.runtime.stopVibe();
      ctx.add('Vibe', 'Off.');
      return { handled: true, shouldReturn: true };
    }
    const level = parseVibeLevel(vibeArgs);
    if (level !== undefined) {
      ctx.uiSettings.vibeLevel = level;
      await saveUiSettings(ctx);
      ctx.runtime.startVibe(level);
      ctx.add('Vibe', `On — level ${level}.`);
      return { handled: true, shouldReturn: true };
    }
    // A bare `/vibe on` re-arms the level the user last asked for.
    if (vibeArgs === 'on') {
      const level = ctx.uiSettings.vibeLevel ?? 'build';
      ctx.runtime.startVibe(level);
      ctx.add('Vibe', `On — level ${level}.`);
      return { handled: true, shouldReturn: true };
    }
    ctx.add('Vibe', 'Usage: /vibe explore | build | anything | on | off.');
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/loop' || trimmed.startsWith('/loop ')) {
    const args = trimmed.slice(5).trim();
    if (args === '' || args === 'status') {
      const status = ctx.runtime.loopStatus();
      ctx.add(
        'Loop',
        status.enabled
          ? `On — round ${status.iteration}${status.maxIterations === undefined ? '' : `/${status.maxIterations}`}${status.active ? ' (round queued)' : ''}.`
          : 'Off.',
      );
      return { handled: true, shouldReturn: true };
    }
    if (args === 'off' || args === 'stop') {
      ctx.runtime.stopLoop();
      ctx.add('Loop', 'Off.');
      return { handled: true, shouldReturn: true };
    }
    if (args === 'config' || args === 'setup') {
      // The budget panel asks through the same `ctx.ask` seam `/import` uses, so
      // it works during boot recovery and mid-turn alike.
      void ctx.openLoopPanel();
      return { handled: true, shouldReturn: true };
    }
    const config = parseLoopArgs(args);
    if (config === undefined) {
      ctx.add(
        'Loop',
        'Usage: /loop [rounds] [duration] — e.g. `/loop 20 5m`, `/loop 10`, `/loop 5m`, off.',
      );
      return { handled: true, shouldReturn: true };
    }
    ctx.runtime.startLoop(config);
    const parts: string[] = [];
    if (config.maxIterations !== undefined) parts.push(`${config.maxIterations} rounds`);
    if (config.maxDurationMs !== undefined)
      parts.push(`${Math.round(config.maxDurationMs / 1000)}s`);
    ctx.add('Loop', `On — ${parts.join(' or ') === '' ? 'unbounded' : parts.join(' or ')}.`);
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/goaldsp') {
    const content = readFirstReadable([join(cwd(), 'GOAL.md'), join(cwd(), 'AUTO-CONTINUE.md')]);
    if (!content) {
      ctx.add('Goal', 'Không có nội dung mục tiêu nào.');
      return { handled: true, shouldReturn: true };
    }
    // A leading "/" makes `handleSubmit` route the line through
    // `handleSlashCommand`, so the file would run as a command instead of
    // reaching the model. Refuse it loudly instead.
    if (content.startsWith('/')) {
      ctx.add('Error', 'Goal file must not start with "/" — it would run as a slash command.');
      return { handled: true, shouldReturn: true };
    }
    // Submit exactly like a typed prompt: one `You` row plus a real turn. While
    // a turn runs the mid-turn guard above queues this command, so the prompt
    // is never dropped on a busy session.
    await handleSubmit(ctx, content);
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/reload') {
    void ctx.reloadResources();
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/model') {
    void ctx.pickModel();
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/effort') {
    void ctx.openThinkingSelector();
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/new') {
    void ctx.startNewConversation(false);
    return { handled: true, shouldReturn: true };
  }
  const authCommand = /^\/(login|logout)(?:\s+(.*))?$/.exec(trimmed);
  if (authCommand) {
    const action = authCommand[1] as 'login' | 'logout';
    const argument = authCommand[2]?.trim();
    if (argument && /\s/.test(argument)) {
      ctx.add('Error', `Usage: /${action} [provider]`);
      return { handled: true, shouldReturn: true };
    }
    const provider = argument ? normalizeProvider(argument) : undefined;
    if (provider !== undefined) {
      const available = ctx.runtime.authProviders();
      if (
        !available.some(
          (item: import('../runtime/contract.ts').AuthProvider) => item.value === provider,
        )
      ) {
        ctx.add(
          'Error',
          `Unknown provider: ${provider}. Choose from: ${available.map((item: import('../runtime/contract.ts').AuthProvider) => item.value).join(', ')}.`,
        );
        return { handled: true, shouldReturn: true };
      }
    }
    if (action === 'login') void ctx.signIn(provider);
    else void ctx.signOut(provider);
    return { handled: true, shouldReturn: true };
  }
  if (!ctx.runtime.session) {
    ctx.add('Error', 'No model selected. Run /model.');
    return { handled: true, shouldReturn: true };
  }
  const renameCommand = /^\/rename(?:\s+([\s\S]*))?$/.exec(trimmed);
  if (renameCommand) {
    const id = ctx.runtime.session.id;
    void ctx.runBusy(async () => {
      const title =
        renameCommand[1]?.trim() || (await ctx.ask('New session title (Esc to cancel)'));
      if (title !== null) ctx.add('Renamed', await ctx.runtime.renameSession(id, title));
    });
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/fork') {
    const points = ctx.runtime.forkPoints().reverse();
    if (!points.length) {
      ctx.add('Error', 'No completed turns to fork from.');
      return { handled: true, shouldReturn: true };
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
    return { handled: true, shouldReturn: true };
  }
  const sessionAction = /^\/(archive|restore|pin|unpin)$/.exec(trimmed)?.[1] as
    | 'archive'
    | 'restore'
    | 'pin'
    | 'unpin'
    | undefined;
  if (sessionAction) {
    ctx.openSessionActionPicker(sessionAction);
    return { handled: true, shouldReturn: true };
  }
  const jobCommand = /^\/(ps|stop)(?:\s+(\S+))?$/.exec(trimmed);
  if (jobCommand) {
    const stopping = jobCommand[1] === 'stop';
    const perform = async (id: string) => {
      const result = await ctx.runtime.job(id, stopping);
      const text = typeof result === 'string' ? result : (result?.text ?? '');
      if (stopping) ctx.add('Job', `${id} · ${text || 'stopped'}`);
      else {
        ctx.transcript.addChild(
          new (await import('@earendil-works/pi-tui')).Text(
            (await import('./theme.ts')).safeText(text),
            2,
            1,
          ),
        );
        ctx.tui.requestRender();
      }
    };
    const handleError = (error: unknown) =>
      ctx.add('Error', error instanceof Error ? error.message : String(error));
    if (jobCommand[2]) void perform(jobCommand[2]).catch(handleError);
    else {
      // SearchPicker imported below
      const picker = new (await import('./picker.ts')).SearchPicker(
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
    return { handled: true, shouldReturn: true };
  }
  const choiceCommand = /^\/(resume|cd)(?:\s+(.*))?$/.exec(trimmed);
  if (choiceCommand) {
    const name = choiceCommand[1];
    const argument = choiceCommand[2]?.trim();
    const kind = name === 'resume' ? 'sessions' : 'directories';
    const apply = async (value: string) => {
      if (name === 'resume') return ctx.applyResume(value);
      ctx.options.cwd = await ctx.runtime.cd(value);
      ctx.setAutocomplete();
      ctx.add('Directory', ctx.options.cwd);
    };
    void ctx.runBusy(async () => {
      if (argument) await apply(argument);
      else if (name === 'resume') {
        ctx.openSessionPicker();
      } else {
        // SearchPicker imported below
        const picker = new (await import('./picker.ts')).SearchPicker(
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
    });
    return { handled: true, shouldReturn: true };
  }
  if (ctx.runtime.authFailed && trimmed.startsWith('/') && trimmed !== '/status') {
    ctx.add('Error', 'Login failed. Run /login.');
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/session') {
    ctx.add('Session', ctx.runtime.session?.id ?? 'No active session.');
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/status') {
    // Read-only: no busy slot, no editor gate, no status-row clobber while a
    // turn streams — the row simply appears when the stats read lands.
    ctx.update();
    let panel: import('./presentation.ts').StatusPanel | undefined;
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
    return { handled: true, shouldReturn: true };
  }
  if (/^\/file(?:\s|$)/.test(trimmed)) {
    const path = trimmed.slice(5).trim();
    if (!path) {
      ctx.add('File', 'Usage: /file <path> · /file clear');
      return { handled: true, shouldReturn: true };
    }
    if (path === 'clear') {
      ctx.pendingFiles = [];
      ctx.add('File', 'Attachments cleared.');
      return { handled: true, shouldReturn: true };
    }
    void ctx.runBusy(async () => {
      ctx.pendingFiles.push(await ctx.runtime.attach(path));
      ctx.add('Attached', path);
    }, 'Error');
    return { handled: true, shouldReturn: true };
  }
  // Internal deferred trust application (from /trust picker).
  if (trimmed.startsWith('/trust-apply ')) {
    const [, action, ...cwdParts] = trimmed.split(' ');
    const cwd = cwdParts.join(' ');
    if (action === 'trust' || action === 'distrust') {
      try {
        const workspaceRegistry = ctx.runtime.ctx.get('workspaceRegistry') as
          | { set: (cwd: string, val: { trusted: boolean }) => void }
          | undefined;
        workspaceRegistry?.set(cwd, { trusted: action === 'trust' });
        ctx.add('Trust', `Project ${action === 'trust' ? 'trusted' : 'untrusted'}`);
      } catch (error) {
        ctx.add('Error', error instanceof Error ? error.message : String(error));
      }
    }
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === '/dsh') {
    ctx.add('dsh', 'Usage: /dsh <command> [arguments]');
    return { handled: true, shouldReturn: true };
  }
  if (trimmed.startsWith('/dsh ')) {
    const newText = '/' + trimmed.slice(5).trimStart().replace(/^\//, '');
    return ctx.handleSlashCommand(newText);
  }

  return { handled: false, shouldReturn: false };
}
