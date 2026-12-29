import type { Runtime, RuntimeOptions } from '../runtime/runtime.ts';
import type { UIContext } from './ui-types.ts';
import { buildShell } from './ui-shell.ts';
import {
  runBootSequence,
  installProcessSignals,
  runShutdownSequence,
  type BootDeps,
  type ShutdownDeps,
  type ConsoleCapture,
} from './ui-boot.ts';
import { installCrashHandlers } from './crash-handler.ts';

export { markdownTheme } from './ui-markdown.ts';
export { canRunDuringTurn, isSlashCommand, shouldQueueDuringTurn } from './ui-helpers.ts';

async function runBootAndShutdown(
  ctx: UIContext,
  options: RuntimeOptions & { cwd: string },
  signalHandler: () => void
): Promise<void> {
  const uninstallCrashHandlers = installCrashHandlers({ tui: ctx.tui });
  const removeSignals = installProcessSignals(signalHandler, options.signal);

  const consoleCapture: ConsoleCapture = { restore: undefined };
  const bootDeps: BootDeps = { ctx, options, console: consoleCapture };
  const shutdownDeps: ShutdownDeps = {
    ...bootDeps,
    removeSignals,
    uninstallCrashHandlers,
  };

  try {
    await runBootSequence(bootDeps);
    await ctx.donePromise;
  } finally {
    await runShutdownSequence(shutdownDeps);
  }
}

export async function runUI(
  options: RuntimeOptions & { cwd: string },
  initial: {
    provider: string;
    model?: string;
    resume?: string;
    resumeDirectory?: string;
    resumeArgs?: string[];
  },
  runtime: Runtime,
  hooks: {
    afterFirstPaint?: () => Promise<void>;
    /** Register the extension UI context so custom plugins with `"ui": true" can receive it. */
    registerExtensionUi?: (ui: unknown) => void;
  } = {}
) {
  const shell = buildShell(options, initial, runtime, hooks);
  const { ctx } = shell;

  await runBootAndShutdown(ctx, options, () => {});
}
