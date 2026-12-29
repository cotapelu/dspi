/**
 * Session lifecycle helpers — bash mode, conversation resets, and the
 * start-up/shutdown hooks the orchestrator wires into the TUI.
 *
 * Extracted from `ui.ts`. Each function receives the shared `ctx` object and
 * reads `ctx.*`, so the state stays owned by the orchestrator.
 */

import { bashContextBlock, type BashIntent } from './bash-mode.ts';
import { SYSTEM_THEME } from './theme.ts';
import type { UIContext } from './ui-types.ts';
import { writeUiSettings } from './settings-store.ts';
import { clearGndspTimer } from './ui-streaming.ts';
import { copyToClipboard, copySelection } from './clipboard.ts';
import { BashExecutionComponent } from './bash-execution.ts';
import type { ShellRunResult } from '@deepseek-ai/dsh-shell';

/**
 * How long a `!` bash command may run before the shell is killed and the card
 * is reported as failed. A generous ceiling: the point is to stop a runaway
 * command from holding the submit gate forever, not to cap legitimate work.
 */
export const BASH_TIMEOUT_MS = 120_000;

/**
 * Fuse the caller's signal with the bash deadline: an overrun is killed by the
 * deadline, a cancelled turn by the caller's signal, and a plain run keeps its
 * bounded lifetime only.
 */
function bashDeadlineSignal(ctx: UIContext): AbortSignal {
  // One execution, but a bounded one. The deadline is linked into the signal
  // the shell receives, so a command that overruns is killed rather than left
  // running beside the timeout the TUI reports. It is not retried: a bash
  // command is a side effect, and running `!rm -rf build` a second time
  // because the first attempt was slow is worse than reporting the timeout.
  const deadline = AbortSignal.timeout(BASH_TIMEOUT_MS);
  return ctx.options.signal === undefined
    ? deadline
    : AbortSignal.any([ctx.options.signal, deadline]);
}

/** The captured text of both streams, joined when either produced output. */
function bashOutputText(result: ShellRunResult): string {
  const stdout = result.stdout?.text ?? '';
  const stderr = result.stderr?.text ?? '';
  return [stdout, stderr].filter((part) => part !== '').join('\n');
}

/** The truncation fact for the card, with the spill path when there is one. */
function bashTruncation(result: ShellRunResult): { truncated: boolean; path?: string } | undefined {
  const truncated = result.stdout?.truncated === true || result.stderr?.truncated === true;
  if (!truncated) return undefined;
  const spillPath = result.stdout?.spillPath ?? result.stderr?.spillPath;
  return spillPath === undefined ? { truncated: true } : { truncated: true, path: spillPath };
}

/** Fill the card with one captured result: output, exit code, truncation facts. */
function completeBashCard(card: BashExecutionComponent, result: ShellRunResult): void {
  const combined = bashOutputText(result);
  if (combined !== '') card.appendOutput(combined);
  card.setComplete(
    result.exitCode ?? undefined,
    result.aborted,
    bashTruncation(result),
    result.stdout?.spillPath ?? result.stderr?.spillPath
  );
}

/** Fold a finished run into the conversation prefix, unless it was excluded. */
function appendBashContext(ctx: UIContext, intent: BashIntent, result: ShellRunResult): void {
  const block = bashContextBlock(intent, {
    exitCode: result.exitCode,
    stdout: result.stdout?.text ?? '',
    stderr: result.stderr?.text ?? '',
  });
  if (block !== '')
    ctx.bashContext = ctx.bashContext === '' ? block : `${ctx.bashContext}\n\n${block}`;
  if (intent.excludeFromContext) ctx.add('Bash', 'Output excluded from context.');
}

/**
 * Bash mode: `!cmd` runs locally through DSH's shell (the profile's sandbox
 * policy applies) and its output joins the next prompt; `!!cmd` runs without
 * touching the conversation.
 *
 * The card streams nothing until completion — the shell executor returns the
 * captured result in one shot. It takes one unit of the submit gate for its
 * duration, like `runBusy`.
 */
export async function runBash(ctx: UIContext, intent: BashIntent): Promise<void> {
  const card = new BashExecutionComponent(intent.command, ctx.tui, intent.excludeFromContext);
  ctx.transcript.addChild(card);
  ctx.scroll.scrollToEnd();
  ctx.busyDepth += 1;
  ctx.update();
  try {
    const result = await ctx.runtime.shell(intent.command, { signal: bashDeadlineSignal(ctx) });
    completeBashCard(card, result);
    appendBashContext(ctx, intent, result);
  } catch (error) {
    // Report the run as failed rather than as a clean exit: a rejected
    // execution (no shell executor, aborted start) must not look completed.
    card.setComplete(1, false, undefined, undefined);
    ctx.add('Bash', error instanceof Error ? error.message : String(error));
  } finally {
    ctx.busyDepth = Math.max(0, ctx.busyDepth - 1);
    ctx.scroll.scrollToEnd();
    ctx.update();
  }
}

/**
 * Activate the deferred plugins, then let the caller open the first session.
 *
 * A failure here used to be a dead end: `startupFailed` kept the editor
 * permanently non-submittable with no session, no retry, and no way out short
 * of quitting. The editor stays submittable instead, and any prompt typed
 * after a failure re-runs this step — a transient plugin timeout (5 s per row)
 * or a flaky package refresh then recovers without a restart.
 */
export async function runAfterFirstPaint(
  ctx: UIContext,
  hooks: {
    afterFirstPaint?: () => Promise<void>;
    /** Register the extension UI context so custom plugins with `"ui": true` can receive it. */
    registerExtensionUi?: (ui: unknown) => void;
  } = {}
): Promise<void> {
  if (hooks.afterFirstPaint === undefined) return;
  ctx.starting = true;
  ctx.statusContainer.show('working', { message: 'Loading plugins…' });
  ctx.update();
  const onBootProgress = (loaded: number, total: number, id: string) => {
    ctx.statusContainer.show('working', {
      message: `Loading plugins ${loaded}/${total}: ${id}`,
    });
    ctx.tui.requestRender();
  };
  process.on('dspi:boot-progress', onBootProgress);
  ctx.tui.renderNow();
  try {
    hooks.registerExtensionUi?.(ctx.extensionUi);
    await hooks.afterFirstPaint();
    ctx.startupFailed = false;
  } catch (error) {
    ctx.startupFailed = true;
    ctx.add('Error', error instanceof Error ? error.message : String(error));
    ctx.add('Boot', 'Press Enter to retry, or /quit to exit.');
  } finally {
    process.off('dspi:boot-progress', onBootProgress);
    ctx.starting = false;
    ctx.statusContainer.show('idle', {
      message: ctx.startupFailed ? 'Startup failed · Enter to retry' : 'Ready',
    });
    ctx.update();
  }
}

/** First-run only: the theme picker with live preview, before anything else. */
async function runFirstRunThemeSetup(ctx: UIContext): Promise<void> {
  const { FirstTimeSetupComponent } = await import('./components/first-time-setup.ts');
  const { writeThemeSetting } = await import('./theme/theme.ts');

  await new Promise<void>((resolve) => {
    const setup = new FirstTimeSetupComponent({
      onThemePreview: (themeName: string) => {
        ctx.themeController.preview(themeName);
      },
      onSubmit: (result: { theme: string; shareAnalytics?: boolean }) => {
        ctx.dismissPanel();
        writeThemeSetting(result.theme);
        ctx.themeController.setThemeSetting(result.theme);
        ctx.add('Theme', `Set to ${result.theme}`);
        if (result.shareAnalytics) {
          // Analytics opt-in would be stored here
          ctx.add('Analytics', 'Anonymous usage data sharing enabled');
        }
        resolve();
      },
      onCancel: () => {
        ctx.dismissPanel();
        // Skipping the picker means "follow my terminal": persist the
        // instruction, then resolve it against the terminal's own colors.
        // Writing the resolved palette instead would freeze this machine's
        // answer as the setting for every future launch.
        writeThemeSetting(SYSTEM_THEME);
        void ctx.themeController.applyTerminalScheme();
        resolve();
      },
    });
    ctx.showPanel(setup);
  });
}

/**
 * Surface the boot checks before the first session connects. The checks
 * (new version, tmux extended-keys, required tools) have run at boot since
 * the module was written but had no caller — this panel is that channel.
 * Notices are advisory: a failed check must never block the session.
 */
async function surfaceStartupNotices(ctx: UIContext): Promise<void> {
  try {
    const { runStartupChecks } = await import('./startup-checks.ts');
    const notices = await runStartupChecks(ctx.tui, ctx.runtime);
    if (notices.length > 0 && !ctx.closing) {
      const { StartupNoticesComponent } = await import('./components/startup-notices.ts');
      await new Promise<void>((resolve) => {
        const panel = new StartupNoticesComponent({
          notices,
          tui: ctx.tui,
          onCancel: () => {
            ctx.dismissPanel();
            resolve();
          },
        });
        ctx.showPanel(panel);
      });
    }
  } catch {
    // Notices are advisory — a failed check must never block the session.
  }
}

/** Choose the route: saved model, provider picker, or the full model list. */
async function connectInitialRoute(ctx: UIContext): Promise<void> {
  if (ctx.route.model)
    await ctx.connect(
      { provider: ctx.route.provider, model: ctx.route.model },
      { sessionId: ctx.resume, startup: true }
    );
  else {
    const { providers } = await import('../runtime/catalog.ts');
    if (providers.includes(ctx.route.provider))
      await ctx.pickProviderModel(ctx.route.provider, ctx.resume);
    else await ctx.pickModel();
  }
}

/** Open the first session after a successful (or recovered) boot. */
export async function openInitialSession(ctx: UIContext): Promise<void> {
  if (ctx.startupFailed) return;

  // First run: ask for a theme (with live preview) before anything else.
  const isFirstRun = !ctx.themeSetting || ctx.themeSetting === '';
  if (isFirstRun) await runFirstRunThemeSetup(ctx);

  await surfaceStartupNotices(ctx);
  await connectInitialRoute(ctx);
}

/**
 * Suspend to the shell: leave the alt screen, hand the terminal back with
 * SIGTSTP, and take it again on SIGCONT. Mid-turn suspension would restart
 * the TUI under a live stream, so it waits for an idle editor.
 */
export function suspendToBackground(ctx: UIContext): void {
  if (ctx.busyDepth > 0 || ctx.running) {
    ctx.add('Suspend', 'Wait for the current turn to finish before suspending.');
    return;
  }
  const resumed = () => {
    process.off('SIGCONT', resumed);
    ctx.themeController.applyFromSettings();
    ctx.tui.start();
    ctx.programResume?.reportAgain();
    ctx.update();
  };
  process.on('SIGCONT', resumed);
  ctx.tui.stop({ preserveScreen: false });
  process.kill(process.pid, 'SIGTSTP');
}

/** The providers worth cycling through: authenticated, and in the catalog. */
function cyclableProviders(ctx: UIContext, providers: string[]): string[] {
  const authenticated: string[] = ctx.runtime
    .authProviders()
    .map((provider: import('../runtime/contract.ts').AuthProvider) => provider.value);
  return authenticated.filter((provider) => providers.includes(provider));
}

/** The saved model when it belongs to the target provider, else its first. */
function resolveCycleModel(
  next: string,
  models: (provider: string) => readonly { id: string }[],
  saved: import('../runtime/preferences.ts').SavedRoute | undefined
): string | undefined {
  return saved?.provider === next ? saved.model : (models(next)[0]?.id ?? undefined);
}

/**
 * Cycle the route among providers the user can actually authenticate against,
 * preferring the saved model for the next provider when there is one. Mid-turn
 * switches would race the running request, so they are refused with a notice.
 */
export async function cycleModel(ctx: UIContext, direction: 1 | -1): Promise<void> {
  // `busyDepth` alone let a mid-turn switch through: a streaming turn owns
  // `running` (not the gate), and switching the route while it streams races
  // the live request. Same guard suspend uses.
  if (ctx.busyDepth > 0 || ctx.running) {
    ctx.add('Model', 'Wait for the current operation to finish before switching models.');
    return;
  }
  const [{ providers, models }, { nextProvider }] = await Promise.all([
    import('../runtime/catalog.ts'),
    import('./model-cycle.ts'),
  ]);
  const order = cyclableProviders(ctx, providers);
  const selection = ctx.runtime.selection();
  const current = selection?.provider ?? ctx.route.provider;
  const next = nextProvider(order, current, direction);
  if (next === undefined) {
    ctx.add('Model', 'No logged-in providers to cycle. Run /login first.');
    return;
  }
  const { loadModel, preferencesPath } = await import('../runtime/preferences.ts');
  const saved = await loadModel(preferencesPath(ctx.options.dshHome));
  const model = resolveCycleModel(next, models, saved);
  if (model === undefined) {
    ctx.add('Model', `${next} has no models in the catalog.`);
    return;
  }
  ctx.add('Model', `${current} → ${next}/${model}`);
  await ctx.switchModel(
    { provider: next, model },
    { sessionId: ctx.runtime.session?.id, notifyModel: false }
  );
}

/** Alt+Up: pull all queued messages back into the editor as one block. */
export function dequeueToEditor(ctx: UIContext): void {
  if (!ctx.queue.length) {
    ctx.add('Queue', 'No queued messages.');
    return;
  }
  const restored = ctx.queue.map((item) => {
    ctx.queueView.removeChild(item.view);
    return item.text;
  });
  ctx.queue.length = 0;
  const draft = ctx.editor.getText();
  const block = restored.join('\n\n');
  ctx.editor.setText(draft ? `${draft}\n\n${block}` : block);
  ctx.update();
}

/**
 * A key-driven exit (Ctrl+D, idle Ctrl+C). Honours the Confirm-on-exit
 * preference; explicit `/quit` and force-exits call `stop()` directly.
 */
export async function requestExit(ctx: UIContext): Promise<void> {
  if (ctx.uiSettings.confirmExit) {
    const answer = await ctx.ask('Exit dspi? (y/n)');
    if (answer === null || !/^y/i.test(answer.trim())) {
      ctx.update();
      return;
    }
  }
  await ctx.stop();
}

/** Close the runtime and resolve the `done` promise the TUI awaits. */
export async function stop(ctx: UIContext): Promise<void> {
  if (ctx.closing) return;
  ctx.closing = true;
  clearGndspTimer(ctx);
  ctx.decision?.(null);
  ctx.selecting = false;
  ctx.update();
  try {
    await ctx.runtime.close();
  } catch (error) {
    ctx.add('Error', error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  } finally {
    ctx.finish();
  }
}

/** Grace period for the graceful stop before a force-exit tears the TUI down. */
const FORCE_EXIT_GRACE_MS = 2 * 1000;

/**
 * Second Ctrl+C while a turn is stopping: try the graceful `stop()`, but never
 * let a hung runtime keep the terminal — after the grace period the TUI is
 * torn down and the process exits, so the shell is never left in raw mode.
 */
export async function forceExit(ctx: UIContext): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const grace = new Promise<'grace'>((resolve) => {
    timer = setTimeout(() => resolve('grace'), FORCE_EXIT_GRACE_MS);
  });
  const winner = await Promise.race([ctx.stop().then(() => 'stop' as const), grace]);
  clearTimeout(timer);
  if (winner !== 'grace') return; // graceful stop won; the app exits on its own
  ctx.tui.stop({ preserveScreen: true });
  process.exit(1);
}

/** Stop the live turn but keep the chat open (Esc / Ctrl+C). */
export function cancelTurn(ctx: UIContext): void {
  if (ctx.stopping) return;
  const queued = ctx.queue.length;
  clearGndspTimer(ctx);
  ctx.stopping = true;
  // The retry indicator renders its own countdown text, so "Stopping" needs
  // the working row; using retry here showed a bogus "Retrying (1/3)".
  ctx.statusContainer.show('working', { message: 'Stopping' });
  ctx.programStatus.working('Stopping');
  ctx.update();
  void ctx.runtime
    .cancel()
    .then(() => {
      // A queued prompt starts as soon as the turn stops, so a notice saying
      // the turn was cancelled would only be noise there.
      if (queued === 0) ctx.add('Interrupted');
    })
    .catch((error: unknown) =>
      ctx.add('Error', error instanceof Error ? error.message : String(error))
    )
    .finally(() => {
      ctx.stopping = false;
      ctx.ctrlCPending = false;
      ctx.statusContainer.show(ctx.running ? 'working' : 'idle', {
        message: ctx.running ? 'Working' : 'Ready',
      });
      ctx.programStatus.idle();
      ctx.drainQueue();
      ctx.update();
    });
}

/** Ctrl+G: hand the draft to $EDITOR and read it back. */
export async function openExternalEditor(ctx: UIContext): Promise<void> {
  const command = await ctx.editorCommand();
  if (command === undefined) {
    ctx.add('Error', 'No editor configured. Set $EDITOR or $VISUAL.');
    return;
  }
  const draft = ctx.editor.getText();
  ctx.tui.stop({ preserveScreen: true });
  try {
    const result = await ctx.editInExternalEditor({ content: draft, command });
    if (result.status === 'complete') {
      ctx.editor.setText(result.content ?? '');
      ctx.add('Editor', 'Saved from ' + command + '.');
    } else {
      ctx.add('Editor', result.message ?? 'Editor cancelled.');
    }
  } finally {
    ctx.tui.start();
    ctx.themeController.rebindTui(ctx.tui);
    ctx.tui.setFocus(ctx.editor);
    ctx.update();
  }
}

/** Ctrl+X: copy the last assistant message, or the whole transcript. */
export async function copyLastMessage(ctx: UIContext): Promise<void> {
  const rows = ctx.transcript.children;
  for (let index = rows.length - 1; index >= 0; index--) {
    const row = rows[index];
    if (row === undefined) continue;
    const text = renderToText(row);
    if (text !== undefined && text.trim() !== '') {
      if (await copyToClipboard(text)) ctx.add('Copied', 'Last message copied to clipboard.');
      else ctx.add('Error', 'No clipboard mechanism available.');
      return;
    }
  }
  ctx.add('Error', 'Nothing to copy yet.');
}

/** Copy with selection support - tries selection first, then falls back to last message. */
export async function copyWithSelection(ctx: UIContext): Promise<void> {
  if (await copySelection(ctx.tui)) {
    ctx.add('Copied', 'Selection copied to clipboard.');
    return;
  }
  // Fallback to last message
  await copyLastMessage(ctx);
}

/** Render a component to plain text (ANSI stripped) for the clipboard. */
export function renderToText(component: {
  render(width: number): readonly string[];
}): string | undefined {
  const rendered = component.render(80);
  if (rendered.length === 0) return undefined;
  return (
    rendered
      // eslint-disable-next-line no-control-regex
      .map((line: string) => line.replace(/\x1b\[[0-9;]*m/g, ''))
      .join('\n')
      .trim()
  );
}

/** Ctrl+Tab: cycle the model's reasoning effort. */
export async function cycleThinking(ctx: UIContext): Promise<void> {
  if (!ctx.runtime.session) {
    ctx.add('Error', 'No model selected. Run /model.');
    return;
  }
  let order: string[] = [];
  let current = '';
  try {
    const info = await ctx.runtime.efforts();
    order = ['default', ...info.options];
    current = info.current;
  } catch (error) {
    ctx.add('Error', error instanceof Error ? error.message : String(error));
    return;
  }
  if (order.length === 0) {
    ctx.add('Reasoning', 'This model has no reasoning effort levels.');
    return;
  }
  const index = order.indexOf(current);
  const next = order[(index + 1) % order.length] ?? 'default';
  try {
    await ctx.runtime.run('/effort ' + next, undefined, [], { commands: false });
    ctx.add(
      'Reasoning',
      next === 'default' ? 'Reasoning effort: provider default' : 'Reasoning effort: ' + next
    );
    await ctx.refreshStats();
  } catch (error) {
    ctx.add('Error', error instanceof Error ? error.message : String(error));
  }
}

/** Ctrl+T: show or hide every reasoning block in the transcript (pi-style). */
export async function toggleThinkingBlockVisibility(ctx: UIContext): Promise<void> {
  ctx.hideThinkingBlock = !ctx.hideThinkingBlock;
  // Persist so the choice survives a restart.
  ctx.uiSettings.hideThinkingBlock = ctx.hideThinkingBlock;
  await writeUiSettings(ctx.uiSettings);
  for (const child of ctx.transcript.children)
    if (child instanceof ctx.AssistantMessageComponent)
      child.setHideThinkingBlock(ctx.hideThinkingBlock);
  ctx.liveAssistant?.setHideThinkingBlock(ctx.hideThinkingBlock);
  ctx.add('Preferences', `Reasoning blocks: ${ctx.hideThinkingBlock ? 'hidden' : 'visible'}`);
  ctx.update();
}

/**
 * Start a new conversation. `/new` keeps the previous transcript visible;
 * `/clear` wipes it first.
 */
export async function startNewConversation(ctx: UIContext, clearScreen: boolean): Promise<void> {
  ctx.bashContext = '';
  if (clearScreen) {
    ctx.transcript.clear();
    ctx.scroll.scrollToEnd();
    ctx.tui.resetTextSelection();
    ctx.update();
  }
  if (!ctx.route.model) {
    void ctx.pickModel();
    return;
  }
  await ctx.connect(
    { provider: ctx.route.provider, model: ctx.route.model },
    { keepTranscript: true }
  );
  if (ctx.closing || !ctx.runtime.session) return;
  ctx.add('New conversation', ctx.runtime.session.id);
  ctx.scroll.scrollToEnd();
  ctx.update();
}
