/**
 * Boot and shutdown sequences for the TUI, extracted from `runUI` in `ui.ts`.
 *
 * `runBootSequence` captures the console, initializes logging/health/metrics,
 * starts the TUI, runs the after-first-paint plugin activation, and opens the
 * first session; `runShutdownSequence` is the mirror-image teardown the
 * `finally` block of `runUI` runs. Both take the assembled context so the
 * orchestrator itself stays within the function-size limits.
 */

import { dshCachePath, type RuntimeOptions } from '../runtime/contract.ts';
import { logger, health, metrics } from '../utils/index.js';
import { packageVersion } from './utils/version.ts';
import { captureConsole } from './tui-console.ts';
import { continuationCommand } from './history.ts';
import type { UIContext } from './ui-types.ts';

/** Console restore handle, shared between boot and shutdown. */
export interface ConsoleCapture {
  restore: (() => void) | undefined;
}

export interface BootDeps {
  ctx: UIContext;
  options: RuntimeOptions & { cwd: string };
  console: ConsoleCapture;
}

/** Start the TUI and run everything that must happen after first paint. */
export async function runBootSequence(deps: BootDeps): Promise<void> {
  const { ctx, options } = deps;
  // DSH provider plugins write diagnostics with console.warn/error. The TUI
  // owns the terminal, so capture those lines in a log instead of letting
  // them corrupt the chat area.
  deps.console.restore = captureConsole(
    dshCachePath({ dshHome: options.dshHome }, 'dspi', 'tui.log')
  );
  logStartupInitiated(ctx, options);
  initializeObservability(ctx);

  ctx.tui.start();
  ctx.programResume?.report();
  ctx.update();
  // Initialize theme controller: applies theme, queries terminal colors (DA1)
  ctx.themeController.applyFromSettings();
  await ctx.runAfterFirstPaint();
  // Do not block first paint on the terminal color query (DA1): apply the
  // theme immediately and let colors arrive asynchronously.
  void ctx.themeController.waitForTerminalColors();

  logger.info('TUI startup complete', { startupFailed: ctx.st.startupFailed });

  if (!ctx.st.startupFailed) {
    await ctx.openInitialSession();
    // Skills are now loaded; add them to the slash command menu.
    await ctx.refreshSkillCommands();
  }
}

function logStartupInitiated(ctx: UIContext, options: RuntimeOptions & { cwd: string }): void {
  // Initialize structured logger with correlation ID
  const correlationId = `tui-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  logger.info('TUI startup initiated', {
    correlationId,
    cwd: options.cwd,
    provider: ctx.initial.provider,
    model: ctx.initial.model,
  });
}

function initializeObservability(ctx: UIContext): void {
  // Initialize health check endpoints
  health.init();
  health.setVersion(packageVersion());
  health.setRuntime(ctx.runtime);
  // Initialize metrics
  metrics.init();
}

/**
 * Register the process-level signal handlers. Returns the uninstaller the
 * shutdown sequence calls; the same handler drives aborts and Ctrl+C/D.
 */
export function installProcessSignals(
  onSignal: () => void,
  signal: AbortSignal | undefined
): () => void {
  const abort = (): void => onSignal();
  signal?.addEventListener('abort', abort, { once: true });
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);
  process.on('SIGHUP', onSignal);
  return () => {
    signal?.removeEventListener('abort', abort);
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    process.off('SIGHUP', onSignal);
  };
}

export interface ShutdownDeps extends BootDeps {
  removeSignals: () => void;
  uninstallCrashHandlers: () => void;
}

/** Tear everything down; mirrors the resources `runBootSequence` acquired. */
export async function runShutdownSequence(deps: ShutdownDeps): Promise<void> {
  const { ctx } = deps;
  deps.removeSignals();
  ctx.st.decision?.(null);
  ctx.keybindings.dispose();
  ctx.themeController.dispose();
  ctx.footerDataProvider.dispose();
  ctx.themeController.disableAutoSync();
  ctx.programResume?.clear();
  ctx.tui.stop({ preserveScreen: true });
  try {
    await ctx.runtime.close();
  } finally {
    deps.console.restore?.();
  }
  // Shutdown metrics (clears intervals)
  metrics.shutdown();
  deps.uninstallCrashHandlers();
  if (ctx.st.continuationId)
    process.stdout.write(`${continuationCommand(ctx.st.continuationId, ctx.initial.resumeArgs)}\n`);
}
