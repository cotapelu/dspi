#!/usr/bin/env node
import { formatNotification, terminalColor } from './interactive-mode/theme.ts';
import { packageVersion } from './interactive-mode/utils/version.ts';
import { loadModel, preferencesPath } from './runtime/preferences.ts';
import { normalizeProvider } from './runtime/provider.ts';
import { CONFIG_DIR_PERM, MAX_STDIN_SIZE } from './utils/constants.ts';
import type {} from './plugin.ts';
import { parseArgs } from 'node:util';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { enableCompileCache } from 'node:module';
import { mkdirSync } from 'node:fs';

function compileCacheDirectory(): string | undefined {
  if (process.env.NODE_COMPILE_CACHE) return undefined;
  const root =
    process.env.XDG_CACHE_HOME ??
    (process.platform === 'darwin'
      ? join(homedir(), 'Library', 'Caches')
      : process.platform === 'win32'
        ? (process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'))
        : join(homedir(), '.cache'));
  return join(root, 'dspi', 'node-compile-cache');
}
try {
  const directory = compileCacheDirectory();
  if (directory === undefined) enableCompileCache();
  else {
    mkdirSync(directory, { recursive: true, mode: CONFIG_DIR_PERM });
    enableCompileCache(directory);
  }
} catch {
  try {
    enableCompileCache();
  } catch {}
}
const color = terminalColor(process.stdout);
const heading = (text: string) => (color ? `\x1b[1;38;2;77;107;254m${text}\x1b[0m` : text);
const bold = (text: string) => (color ? `\x1b[1m${text}\x1b[22m` : text);
const row = (name: string, description: string) => `  ${bold(name.padEnd(24))}${description}`;
const flagHelp: Record<string, string> = {
  provider: row('--provider <id>', 'Provider (default: last used, then deepseek-official)'),
  model: row('--model <id>', 'Model (default: last used or provider default)'),
  effort: row('--effort <level>', 'Initial reasoning effort'),
  permission: row('--permission <preset>', 'Permission preset for ask (default: dsh policy)'),
  cwd: row('--cwd <path>', 'Working directory (default: current directory)'),
  home: row('--home <path>', 'DSH home directory'),
  resume: row('--resume <id>', 'Continue a saved conversation'),
  patch: row('--patch <path>', 'Additional dsh Cordis patch (repeatable)'),
  list: row('--list', 'List providers and model IDs'),
  version: row('-v, --version', 'Show version'),
  help: row('-h, --help', 'Show help'),
};
const help = `${bold('dspi')} — TUI Interactive Mode Coding Agent for DeepSeek Harness, built with DSH, pi-coding-agent interactive mode, pi-tui, pi-ai for everyday vibe code.

${heading('Usage:')}
  ${bold('dspi')} [flags]
  ${bold('dspi <command>')} [arguments] [flags]
  echo "prompt" | ${bold('dspi ask')} [flags]

${heading('Commands:')}
${row('ask [prompt]', 'Run one noninteractive request')}
${row('resume [session-id]', 'Continue a saved conversation')}
${row('login [provider]', 'Log in with OAuth or an API key')}
${row('logout [provider]', 'Remove saved provider credentials')}
${row('upgrade', 'Update dspi to the latest version')}

${heading('Flags:')}
${Object.values(flagHelp).join('\n')}
`;
function commandHelp(command: string): string {
  const page = commandPages[command];
  return [
    `${bold('dspi ' + command)} — ${page.description}`,
    '',
    heading('Usage:'),
    `  ${bold('dspi')} ${page.usage}`,
    ...(page.argument ? ['', heading('Arguments:'), row(...page.argument)] : []),
    '',
    heading('Flags:'),
    ...[...page.flags, 'help'].map((flag) => flagHelp[flag]),
    '',
  ].join('\n');
}
const connectionFlags = ['provider', 'model', 'effort', 'cwd', 'home', 'patch'];
const authFlags = ['cwd', 'home', 'patch'];
const commandPages: Record<
  string,
  { description: string; usage: string; argument?: [string, string]; flags: string[] }
> = {
  ask: {
    description: 'Run one noninteractive request.',
    usage: 'ask [prompt] [flags]',
    argument: ['[prompt]', 'Prompt text; piped stdin is appended'],
    flags: [...connectionFlags, 'permission', 'resume'],
  },
  resume: {
    description: 'Continue a saved conversation in the TUI.',
    usage: 'resume [session-id] [flags]',
    argument: ['[session-id]', 'ID of the conversation to continue; omit to choose a session'],
    flags: connectionFlags,
  },
  login: {
    description: 'Log in to a provider without creating a conversation.',
    usage: 'login [provider] [flags]',
    argument: ['[provider]', 'Provider ID (optional; codex = openai-codex)'],
    flags: authFlags,
  },
  logout: {
    description: 'Remove locally saved provider credentials.',
    usage: 'logout [provider] [flags]',
    argument: ['[provider]', 'Provider ID (optional; codex = openai-codex)'],
    flags: authFlags,
  },
  upgrade: { description: 'Update dspi to the latest version.', usage: 'upgrade', flags: [] },
};
interface ParsedValues {
  provider?: string;
  model?: string;
  effort?: string;
  permission?: string;
  cwd?: string;
  home?: string;
  resume?: string;
  patch: string[];
  list?: boolean;
  version?: boolean;
  help?: boolean;
}
interface Route {
  provider: string | undefined;
  model: string | undefined;
  effort: string | undefined;
}
interface RunProfileResult {
  ctx: { get: (name: string) => { done?: unknown } };
  shutdown: { shutdown: (code: number) => Promise<void> };
}
type RunProfileFn = (opts: {
  environment: unknown;
  profile: string;
  patchFiles: string[];
  args: string[];
}) => Promise<RunProfileResult>;
type LoadLayeredEnvFn = (name: string) => unknown;
type PluginPatchFn = (opts: unknown) => unknown[];
type EnsureProfileFn = (name: string, packages: string[]) => void;
async function main() {
  const { values, positionals } = parseArgs({
    options: {
      provider: { type: 'string' },
      model: { type: 'string' },
      effort: { type: 'string' },
      permission: { type: 'string' },
      cwd: { type: 'string' },
      home: { type: 'string' },
      resume: { type: 'string' },
      patch: { type: 'string', multiple: true, default: [] },
      list: { type: 'boolean' },
      version: { type: 'boolean', short: 'v' },
      help: { type: 'boolean', short: 'h' },
    },
    allowPositionals: true,
  });
  const command = positionals[0];
  const args = positionals.slice(1);
  if (command !== undefined && !['ask', 'resume', 'login', 'logout', 'upgrade'].includes(command))
    throw new Error(`Unknown command: ${command}. Run dspi --help for available commands.`);
  if (values.help) {
    process.stdout.write(`${command ? commandHelp(command) : help}\n`);
    return;
  }
  if (values.version) {
    process.stdout.write(`dspi ${packageVersion()}\n`);
    return;
  }
  await dispatchCommand(command, args, values);
}
async function dispatchCommand(
  command: string | undefined,
  args: string[],
  values: ParsedValues
): Promise<void> {
  validateCommandArgs(command, args);
  validateCommandFlags(command, args, values);
  await handleUpgrade(command, args, values);
  if (command && values.list) throw new Error('Use --list without a subcommand.');
  if (values.list) {
    await handleListCommand();
    return;
  }
  requireInteractiveTTY(command, args);
  const prompt = await readAskPrompt(command, args);
  const route = await resolveRoute(command, args, values);
  const catalogDeferred = command === undefined && values.resume === undefined;
  const catalog = catalogDeferred ? undefined : await import('./runtime/catalog.ts');
  if (catalog && command !== 'login' && command !== 'logout' && route.provider && route.model)
    catalog.validateRoute(route.provider, route.model, values.patch);
  if (command === 'ask' && !route.model)
    throw new Error('Choose a model with --model before using ask.');
  await runDspiProfile(command, args, values, catalog, route, prompt);
}
function validateCommandArgs(command: string | undefined, args: string[]): void {
  if (command === 'resume' && args.length > 1)
    throw new Error('resume accepts at most one session ID. Run dspi resume --help.');
  if (command === 'resume' && args.length === 1 && !args[0].trim())
    throw new Error('Session ID must not be empty. Run dspi resume --help.');
  if ((command === 'login' || command === 'logout') && args.length > 1)
    throw new Error(`${command} accepts at most one provider. Run dspi ${command} --help.`);
  if ((command === 'login' || command === 'logout') && args.length && !args[0].trim())
    throw new Error('Provider must not be empty.');
}
function validateCommandFlags(
  command: string | undefined,
  args: string[],
  values: ParsedValues
): void {
  if (command === 'resume' && args.length && values.resume)
    throw new Error('Specify the session ID only once.');
  if (values.permission && command !== 'ask')
    throw new Error('--permission is only available with ask.');
  if (
    (command === 'login' || command === 'logout') &&
    (values.provider || values.model || values.resume || values.effort)
  )
    throw new Error('Use login/logout [provider] with --home, --cwd, or --patch only.');
}
async function handleUpgrade(
  command: string | undefined,
  args: string[],
  values: ParsedValues
): Promise<void> {
  if (command !== 'upgrade') return;
  if (
    args.length ||
    Object.entries(values).some(([key, value]) =>
      key === 'patch' ? (value as string[]).length : value !== undefined
    )
  )
    throw new Error('upgrade does not accept flags other than --help.');
  const { upgrade } = await import('./runtime/upgrade.ts');
  await upgrade(fileURLToPath(new URL('..', import.meta.url)));
}
async function handleListCommand(): Promise<void> {
  const { providers, models } = await import('./runtime/catalog.ts');
  for (const id of providers)
    process.stdout.write(
      `${id}\n${models(id)
        .map((m) => `  ${m.id}`)
        .join('\n')}\n`
    );
}
function requireInteractiveTTY(command: string | undefined, args: string[]): void {
  if (
    (!command ||
      command === 'resume' ||
      command === 'login' ||
      (command === 'logout' && !args.length)) &&
    (!process.stdin.isTTY || !process.stdout.isTTY)
  )
    throw new Error('An interactive terminal is required. Use ask for noninteractive execution.');
}
async function readAskPrompt(
  command: string | undefined,
  args: string[]
): Promise<string | undefined> {
  if (command !== 'ask') return undefined;
  const chunks: Buffer[] = [];
  let bytes = 0;
  if (!process.stdin.isTTY)
    for await (const chunk of process.stdin) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bytes += buffer.length;
      if (bytes > MAX_STDIN_SIZE) throw new Error('stdin exceeds the 20 MiB input limit.');
      chunks.push(buffer);
    }
  const prompt = [args.join(' '), Buffer.concat(chunks).toString('utf8')]
    .filter(Boolean)
    .join('\n\n');
  if (!prompt.trim()) throw new Error('Provide a prompt as an argument or through stdin.');
  return prompt;
}
async function resolveRoute(
  command: string | undefined,
  args: string[],
  values: ParsedValues
): Promise<Route> {
  const saved =
    command === 'login' || command === 'logout'
      ? undefined
      : await loadModel(preferencesPath(values.home));
  return {
    provider: resolveProvider(command, args, values, saved),
    model: resolveModel(command, args, values, saved),
    effort: resolveEffort(values, saved),
  };
}
function resolveProvider(
  command: string | undefined,
  args: string[],
  values: ParsedValues,
  saved: { provider?: string; model?: string; effort?: string } | undefined
): string | undefined {
  if (command === 'login' || command === 'logout')
    return args[0] ? normalizeProvider(args[0]) : undefined;
  const requestedProvider = values.provider && normalizeProvider(values.provider);
  return normalizeProvider(requestedProvider ?? saved?.provider ?? 'deepseek-official');
}
function resolveModel(
  command: string | undefined,
  args: string[],
  values: ParsedValues,
  saved: { provider?: string; model?: string; effort?: string } | undefined
): string | undefined {
  if (values.model) return values.model;
  const requestedProvider = values.provider && normalizeProvider(values.provider);
  if (!requestedProvider || requestedProvider === saved?.provider) return saved?.model;
  return 'deepseek-flash';
}
function resolveEffort(
  values: ParsedValues,
  saved: { provider?: string; model?: string; effort?: string } | undefined
): string | undefined {
  return values.effort ?? (saved?.provider && saved?.model ? saved.effort : undefined);
}
async function runDspiProfile(
  command: string | undefined,
  args: string[],
  values: ParsedValues,
  catalog: { providerPatch: () => unknown[] } | undefined,
  route: Route,
  prompt: string | undefined
): Promise<void> {
  const { runProfile, loadLayeredEnv, pluginPatch, ensureProfile } = await loadModules();
  const tmpRoot = process.env.TMPDIR ?? '/tmp';
  const directory = await mkdtemp(join(tmpRoot, 'dspi-'));
  try {
    const patchPath = join(directory, 'providers.json');
    const pluginArgs = buildPluginArgs(command, args, values, catalog, route, prompt);
    await writeFile(
      patchPath,
      JSON.stringify([...(catalog?.providerPatch() ?? []), ...pluginPatch(pluginArgs)])
    );
    const patches = [patchPath, ...values.patch.map((path) => resolve(path))];
    if (values.home) process.env.DSH_HOME = resolve(values.home);
    ensureProfile('dspi', ['@deepseek-ai/dsh-base']);
    await runProfileApp(runProfile, loadLayeredEnv, patches);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
async function loadModules(): Promise<{
  runProfile: RunProfileFn;
  loadLayeredEnv: LoadLayeredEnvFn;
  pluginPatch: PluginPatchFn;
  ensureProfile: EnsureProfileFn;
}> {
  const mods = (await Promise.all([
    import('./runtime/dsh-boot.ts'),
    import('@deepseek-ai/dsh-app-boot'),
    import('./runtime/plugin-patch.ts'),
  ])) as [Record<string, unknown>, Record<string, unknown>, Record<string, unknown>];
  return {
    runProfile: mods[0].runProfile as RunProfileFn,
    loadLayeredEnv: mods[1].loadLayeredEnv as LoadLayeredEnvFn,
    pluginPatch: mods[2].pluginPatch as PluginPatchFn,
    ensureProfile: mods[0].ensureProfile as EnsureProfileFn,
  };
}
function buildPluginArgs(
  command: string | undefined,
  args: string[],
  values: ParsedValues,
  catalog: { providerPatch: () => unknown[] } | undefined,
  route: Route,
  prompt: string | undefined
): unknown {
  const catalogDeferred = command === undefined && values.resume === undefined;
  return {
    cwd: resolve(values.cwd ?? '.'),
    home: values.home && resolve(values.home),
    provider: route.provider,
    model: route.model,
    resume: command === 'resume' ? (args[0] ?? values.resume) : values.resume,
    pickSession: command === 'resume' && !args.length && values.resume === undefined,
    effort: route.effort,
    command: command === 'ask' || command === 'login' || command === 'logout' ? command : undefined,
    prompt,
    permission: values.permission,
    resumeArgs: buildResumeArgs(values),
    catalogDeferred,
    customPatches: values.patch.length > 0,
  };
}
function buildResumeArgs(values: ParsedValues): string[] {
  return [
    ...(values.home ? ['--home', resolve(values.home)] : []),
    ...values.patch.flatMap((p) => ['--patch', resolve(p)]),
  ];
}
async function runProfileApp(
  runProfile: RunProfileFn,
  loadLayeredEnv: LoadLayeredEnvFn,
  patches: string[]
): Promise<void> {
  const { ctx, shutdown } = await runProfile({
    environment: loadLayeredEnv('dspi'),
    profile: 'dspi',
    patchFiles: patches,
    args: [],
  });
  try {
    const app = ctx.get('dspiApp');
    if (!app) throw new Error('dspi plugin did not start.');
    await (app.done as Promise<unknown>);
  } finally {
    await shutdown.shutdown(process.exitCode ? Number(process.exitCode) : 0);
  }
}
main().catch((error) => {
  console.error(
    formatNotification(
      'Error',
      error instanceof Error ? error.message : String(error),
      terminalColor(process.stderr) || terminalColor(process.stdout)
    )
  );
  process.exitCode = 1;
});
