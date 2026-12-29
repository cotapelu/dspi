import type { Context } from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-cmdline';
import type { Runtime as RuntimeInstance } from './runtime/runtime.ts';
import type { RuntimeOptions } from './runtime/contract.ts';
import {
  activateDeferredPlugins,
  applyDeferredPatches,
  RUNTIME_SERVICE_NAMES,
  waitForRuntimeServices,
  type DeferredPlugin,
} from './runtime/deferred.ts';
import { activateCustomPlugins } from './runtime/custom-deferred.ts';
import { createPendingRuntime } from './runtime/pending-runtime.ts';
import { loadModel, preferencesPath } from './runtime/preferences.ts';
import { resolve } from 'node:path';

export const name = 'dspi';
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
  catalogDeferred?: boolean;
  customPatches?: boolean;
}
declare module '@deepseek-ai/cordis' {
  interface Context {
    dspiApp: { done: Promise<void> };
  }
}

async function createRuntime(
  ctx: Context,
  options: RuntimeOptions,
  effort?: string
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

interface Route {
  provider: string;
  model: string | undefined;
  effort: string | undefined;
}

function resolveRoute(
  config: PluginOptions,
  saved: { provider?: string; model?: string; effort?: string } | undefined
): Route {
  const provider = config.provider ?? saved?.provider ?? 'deepseek-official';
  const effort = config.effort ?? (config.provider && config.model ? undefined : saved?.effort);
  const model =
    config.model ??
    (config.provider === undefined || config.provider === saved?.provider
      ? saved?.model
      : undefined) ??
    (provider === 'deepseek-official' ? 'deepseek-flash' : undefined);
  return { provider, model, effort };
}

function buildOptions(
  config: PluginOptions,
  lifetime: AbortController
): RuntimeOptions & { cwd: string } {
  return { cwd: resolve(config.cwd ?? '.'), dshHome: config.home, signal: lifetime.signal };
}

function mountCustomPlugins(ctx: Context, runtime: RuntimeInstance): Promise<void> {
  return activateCustomPlugins(
    ctx,
    (loaded, total, id) => {
      process.emit('dspi:boot-progress', loaded, total, id);
    },
    undefined,
    undefined,
    runtime.hooks
  );
}

async function handleCommandMode(
  ctx: Context,
  runtime: RuntimeInstance,
  config: PluginOptions,
  provider: string,
  model: string | undefined,
  signal: AbortSignal
): Promise<void> {
  if (config.command !== 'ask') {
    await mountCustomPlugins(ctx, runtime);
  }
  const { runCommand } = await import('./interactive-mode/command-runner.ts');
  await runCommand(
    runtime,
    {
      ...config,
      command: config.command as 'ask' | 'login' | 'logout',
      provider:
        config.command === 'login' || config.command === 'logout' ? config.provider : provider,
      model,
    },
    signal
  );
}

async function handleResume(
  runtime: RuntimeInstance,
  config: PluginOptions,
  options: RuntimeOptions & { cwd: string },
  signal: AbortSignal
): Promise<{ resume: string | undefined; resumeDirectory: string | undefined }> {
  let resume = config.resume;
  let resumeDirectory: string | undefined;
  if (config.pickSession) {
    const { selectSession } = await import('./interactive-mode/session-select.ts');
    const selection = await selectSession(runtime, signal, options.cwd);
    resume = selection?.id;
    resumeDirectory = selection?.directory;
    if (!resume) return { resume: undefined, resumeDirectory: undefined };
  } else if (resume) {
    const { selectResumeDirectory } = await import('./interactive-mode/session-select.ts');
    const selection = await selectResumeDirectory(runtime, resume, options.cwd, signal);
    if (!selection) return { resume: undefined, resumeDirectory: undefined };
    resumeDirectory = selection.directory;
  }
  return { resume, resumeDirectory };
}

type PendingRuntime = { runtime: RuntimeInstance; attach: (runtime: RuntimeInstance) => void };

async function resolvePending(
  ctx: Context
): Promise<{ pending: PendingRuntime | undefined; plan: { rows?: DeferredPlugin[] } | undefined }> {
  const plan = ctx.get('dspiDeferred');
  const fullDefer = plan?.full === true;
  const pending = fullDefer ? createPendingRuntime() : undefined;
  if (pending === undefined) await waitForRuntimeServices(ctx);
  return { pending, plan };
}

async function afterFirstPaintPending(
  ctx: Context,
  config: PluginOptions,
  options: RuntimeOptions & { cwd: string },
  deferred: DeferredPlugin[],
  provider: string,
  model: string | undefined,
  effort: string | undefined,
  pending: PendingRuntime
): Promise<void> {
  let rows = deferred;
  if (config.catalogDeferred && model !== undefined) {
    const catalog = await import('./runtime/catalog.ts');
    catalog.validateRoute(provider, model, config.customPatches === true ? ['custom'] : []);
    rows = applyDeferredPatches(rows, catalog.providerPatch());
  }
  const packages = ctx.get('pluginPackages') as { refresh(): Promise<void> } | undefined;
  if (packages === undefined) throw new Error('dspi: package resolution is unavailable');
  await packages.refresh();
  await activateDeferredPlugins(ctx, rows, (loaded, total, id) => {
    process.emit('dspi:boot-progress', loaded, total, id);
  });
  await waitForRuntimeServices(ctx);
  const runtime = await createRuntime(ctx, options, effort);
  pending.attach(runtime);
  await mountCustomPlugins(ctx, runtime);
}

async function afterFirstPaintDeferred(ctx: Context, deferred: DeferredPlugin[]): Promise<void> {
  await activateDeferredPlugins(ctx, deferred, (loaded, total, id) => {
    process.emit('dspi:boot-progress', loaded, total, id);
  });
  await waitForRuntimeServices(ctx);
}

async function afterFirstPaintDefault(
  ctx: Context,
  options: RuntimeOptions & { cwd: string },
  effort: string | undefined
): Promise<void> {
  await waitForRuntimeServices(ctx);
  const runtime = await createRuntime(ctx, options, effort);
  await mountCustomPlugins(ctx, runtime);
}

function buildAfterFirstPaintFn(
  ctx: Context,
  config: PluginOptions,
  options: RuntimeOptions & { cwd: string },
  deferred: DeferredPlugin[],
  provider: string,
  model: string | undefined,
  effort: string | undefined,
  pending: PendingRuntime | undefined
): (() => Promise<void>) | undefined {
  if (pending !== undefined) {
    return () =>
      afterFirstPaintPending(ctx, config, options, deferred, provider, model, effort, pending);
  }
  if (deferred.length > 0) {
    return () => afterFirstPaintDeferred(ctx, deferred);
  }
  return () => afterFirstPaintDefault(ctx, options, effort);
}

async function loadSavedRoute(config: PluginOptions) {
  return config.command === 'login' ||
    config.command === 'logout' ||
    (config.provider && config.model)
    ? undefined
    : await loadModel(preferencesPath(config.home));
}

function buildAfterFirstPaintArgs(
  ctx: Context,
  config: PluginOptions,
  options: RuntimeOptions & { cwd: string },
  planRows: DeferredPlugin[],
  route: Route,
  pending: PendingRuntime | undefined
): {
  ctx: Context;
  config: PluginOptions;
  options: RuntimeOptions & { cwd: string };
  planRows: DeferredPlugin[];
  route: Route;
  pending: PendingRuntime | undefined;
} {
  return { ctx, config, options, planRows, route, pending };
}

async function runInteractive(
  ctx: Context,
  config: PluginOptions,
  options: RuntimeOptions & { cwd: string },
  runtime: RuntimeInstance,
  route: Route,
  plan: { rows?: DeferredPlugin[] } | undefined,
  pending: PendingRuntime | undefined
): Promise<void> {
  const { resume, resumeDirectory } = await handleResume(
    runtime,
    config,
    options,
    new AbortController().signal
  );
  await runInteractiveAfterResume(
    ctx,
    config,
    options,
    runtime,
    route,
    plan?.rows ?? [],
    pending,
    resume,
    resumeDirectory
  );
}

async function runInteractiveAfterResume(
  ctx: Context,
  config: PluginOptions,
  options: RuntimeOptions & { cwd: string },
  runtime: RuntimeInstance,
  route: Route,
  planRows: DeferredPlugin[],
  pending: PendingRuntime | undefined,
  resume: string | undefined,
  resumeDirectory: string | undefined
): Promise<void> {
  const { runUI } = await import('./interactive-mode/ui.ts');
  const args = buildAfterFirstPaintArgs(ctx, config, options, planRows, route, pending);
  const afterFirstPaint = buildAfterFirstPaintFn(
    args.ctx,
    args.config,
    args.options,
    args.planRows,
    args.route.provider,
    args.route.model,
    args.route.effort,
    args.pending
  );
  const resumeArgs = config.resumeArgs ?? (config.home ? ['--home', resolve(config.home)] : []);
  await runUI(options, { ...route, resume, resumeDirectory, resumeArgs }, runtime, {
    afterFirstPaint,
  });
}

async function start(
  ctx: Context,
  config: PluginOptions,
  options: RuntimeOptions & { cwd: string }
): Promise<void> {
  const { provider, model, effort } = resolveRoute(config, await loadSavedRoute(config));
  const { pending, plan } = await resolvePending(ctx);
  const runtime = pending?.runtime ?? (await createRuntime(ctx, options, effort));
  if (config.command) {
    await handleCommandMode(ctx, runtime, config, provider, model, new AbortController().signal);
    return;
  }
  await runInteractive(ctx, config, options, runtime, { provider, model, effort }, plan, pending);
}

export function apply(ctx: Context, config: PluginOptions = {}) {
  const lifetime = new AbortController();
  const completion = Promise.withResolvers<void>();
  ctx.provide('dspiApp', { done: completion.promise });
  const options = buildOptions(config, lifetime);
  let task: Promise<void> | undefined;
  const removeReady = ctx.appReady!.onReady(() => {
    task = start(ctx, config, options);
    task.then(
      () => {
        completion.resolve();
        ctx.appExit!(0);
      },
      (error) => {
        completion.reject(error);
        ctx.appExit!(1);
      }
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
