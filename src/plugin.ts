import type { Context } from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-cmdline';
import type { Runtime as RuntimeInstance } from './runtime/runtime.ts';
import type { RuntimeOptions } from './runtime/contract.ts';
import {
  activateDeferredPlugins,
  applyDeferredPatches,
  RUNTIME_SERVICE_NAMES,
  waitForRuntimeServices,
  type DeferredPlan,
} from './runtime/deferred.ts';
import { activateCustomPlugins } from './runtime/custom-deferred.ts';
import { createPendingRuntime } from './runtime/pending-runtime.ts';
import { loadModel, preferencesPath } from './runtime/preferences.ts';
import { resolve } from 'node:path';

export const name = 'dspi';
// The shell must be paintable before the core plugins exist; service
// readiness is awaited explicitly once the deferred plugins have loaded.
export const inject = ['appReady', 'appExit'];

export interface PluginOptions {
  cwd?: string;
  home?: string;
  provider?: string;
  model?: string;
  resume?: string;
  pickSession?: boolean;
  effort?: string;
  resumeArgs?: string[];
  command?: 'ask' | 'login' | 'logout';
  prompt?: string;
  permission?: string;
  /** The provider catalog and pi-ai provider patch are applied after first paint. */
  catalogDeferred?: boolean;
  customPatches?: boolean;
}
declare module '@deepseek-ai/cordis' {
  interface Context {
    dspiApp: { done: Promise<void> };
  }
}
/**
 * Create the Runtime under a context that declares the services it uses.
 * Cordis only permits property access for injected services, and the launcher
 * itself no longer injects them so that the shell can paint first.
 */
async function createRuntime(
  ctx: Context,
  options: RuntimeOptions,
  effort?: string,
): Promise<RuntimeInstance> {
  const [{ Runtime }, { ReasoningEffortId }] = await Promise.all([
    import('./runtime/runtime.ts'),
    import('@deepseek-ai/dsh-llm'),
  ]);
  let runtime: RuntimeInstance | undefined;
  const fiber = ctx.inject([...RUNTIME_SERVICE_NAMES], (runtimeCtx) => {
    runtime = new Runtime(runtimeCtx, {
      ...options,
      reasoningEffort: effort === undefined ? undefined : ReasoningEffortId(effort),
    });
  });
  try {
    await fiber;
  } catch (error) {
    await fiber.dispose();
    throw error;
  }
  if (runtime === undefined) throw new Error('dspi: Runtime did not start');
  return runtime;
}

export function apply(ctx: Context, config: PluginOptions = {}) {
  const lifetime = new AbortController();
  const completion = Promise.withResolvers<void>();
  ctx.provide('dspiApp', { done: completion.promise });
  let task: Promise<void> | undefined;
  const start = async () => {
    const saved =
      config.command === 'login' || config.command === 'logout' || (config.provider && config.model)
        ? undefined
        : await loadModel(preferencesPath(config.home));
    const provider = config.provider ?? saved?.provider ?? 'deepseek-official';
    const effort = config.effort ?? (config.provider && config.model ? undefined : saved?.effort);
    const model =
      config.model ??
      (config.provider === undefined || config.provider === saved?.provider
        ? saved?.model
        : undefined) ??
      (provider === 'deepseek-official' ? 'deepseek-flash' : undefined);
    const options: RuntimeOptions & { cwd: string } = {
      cwd: resolve(config.cwd ?? '.'),
      dshHome: config.home,
      signal: lifetime.signal,
    };
    const plan = ctx.get('dspiDeferred') as DeferredPlan | undefined;
    const fullDefer = plan?.full === true;
    const pending = fullDefer ? createPendingRuntime() : undefined;
    if (pending === undefined) await waitForRuntimeServices(ctx);
    const runtime = pending?.runtime ?? (await createRuntime(ctx, options, effort));
    if (config.command) {
      if (config.command === 'ask') {
        // A single-shot run must end with the model's answer: an auto-continue
        // auto-continue hook would keep the driver alive
        // past that answer, so the command would never return. Interactive
        // sessions still mount every custom plugin after first paint.
      } else {
        // Phase 3 for non-interactive modes: the TUI's `afterFirstPaint` never
        // runs here, so mount the user's custom plugins directly. The Runtime
        // already exists at this point, so its hook host is available too.
        await activateCustomPlugins(
          ctx,
          (loaded, total, id) => {
            process.emit('dspi:boot-progress', loaded, total, id);
          },
          undefined,
          undefined,
          runtime.hooks,
        );
      }
      const { runCommand } = await import('./interactive-mode/command-runner.ts');
      await runCommand(
        runtime,
        {
          ...config,
          command: config.command,
          provider:
            config.command === 'login' || config.command === 'logout' ? config.provider : provider,
          model,
        },
        lifetime.signal,
      );
      return;
    }
    let resume = config.resume;
    let resumeDirectory: string | undefined;
    if (config.pickSession) {
      const { selectSession } = await import('./interactive-mode/session-select.ts');
      const selection = await selectSession(runtime, lifetime.signal, options.cwd);
      resume = selection?.id;
      resumeDirectory = selection?.directory;
      if (!resume) return;
    } else if (resume) {
      const { selectResumeDirectory } = await import('./interactive-mode/session-select.ts');
      const selection = await selectResumeDirectory(runtime, resume, options.cwd, lifetime.signal);
      if (!selection) return;
      resumeDirectory = selection.directory;
    }
    const { runUI } = await import('./interactive-mode/ui.ts');
    const deferred = plan?.rows ?? [];
    let extensionUi: unknown;
    const afterFirstPaint =
      pending !== undefined
        ? async () => {
            let rows = deferred;
            if (config.catalogDeferred) {
              const catalog = await import('./runtime/catalog.ts');
              if (model !== undefined)
                catalog.validateRoute(
                  provider,
                  model,
                  config.customPatches === true ? ['custom'] : [],
                );
              rows = applyDeferredPatches(rows, catalog.providerPatch());
            }
            const packages = ctx.get('pluginPackages') as { refresh(): Promise<void> } | undefined;
            if (packages === undefined) throw new Error('dspi: package resolution is unavailable');
            await packages.refresh();
            await activateDeferredPlugins(ctx, rows, (loaded, total, id) => {
              process.emit('dspi:boot-progress', loaded, total, id);
            });
            await waitForRuntimeServices(ctx);
            // The Runtime is created BEFORE the custom plugins so its hook
            // host exists when a plugin declares `"hooks": true`; every service
            // the host forwards to is already mounted by this point.
            const runtime = await createRuntime(ctx, options, effort);
            pending.attach(runtime);
            await activateCustomPlugins(
              ctx,
              (loaded, total, id) => {
                process.emit('dspi:boot-progress', loaded, total, id);
              },
              undefined,
              extensionUi,
              runtime.hooks,
            );
          }
        : deferred.length > 0
          ? async () => {
              await activateDeferredPlugins(ctx, deferred, (loaded, total, id) => {
                process.emit('dspi:boot-progress', loaded, total, id);
              });
              await waitForRuntimeServices(ctx);
              const runtime = await createRuntime(ctx, options, effort);
              await activateCustomPlugins(
                ctx,
                (loaded, total, id) => {
                  process.emit('dspi:boot-progress', loaded, total, id);
                },
                undefined,
                extensionUi,
                runtime.hooks,
              );
            }
          : async () => {
              await waitForRuntimeServices(ctx);
              const runtime = await createRuntime(ctx, options, effort);
              await activateCustomPlugins(
                ctx,
                (loaded, total, id) => {
                  process.emit('dspi:boot-progress', loaded, total, id);
                },
                undefined,
                extensionUi,
                runtime.hooks,
              );
            };
    await runUI(
      options,
      {
        provider,
        model,
        resume,
        resumeDirectory,
        resumeArgs: config.resumeArgs ?? (config.home ? ['--home', resolve(config.home)] : []),
      },
      runtime,
      {
        afterFirstPaint,
        registerExtensionUi: (ui: unknown) => {
          extensionUi = ui;
        },
      },
    );
  };
  const removeReady = ctx.appReady!.onReady(() => {
    task = start();
    task.then(
      () => {
        completion.resolve();
        ctx.appExit!(0);
      },
      (error) => {
        completion.reject(error);
        ctx.appExit!(1);
      },
    );
  });
  ctx.effect(() => async () => {
    removeReady();
    lifetime.abort();
    await task?.catch((err: unknown) => {
      console.error('Task failed during shutdown:', err);
    });
    completion.resolve();
  });
}
