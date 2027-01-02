/**
 * CLI authentication
 *
 * `dspi login` / `dspi logout` reuse the TUI's auth flows
 * (`auth-flow.ts`) but run without a TUI: transcript notices become stdout
 * lines, and the login dialogs become stdin prompts. This module is the
 * terminal implementation of `AuthHost` plus those prompts, so both entry
 * points share one auth path instead of duplicating it.
 */

import { createInterface } from 'node:readline';
import { formatNotification, safeText, terminalColor } from './theme.ts';
import { openAuthUrl } from './open-url.ts';
import { authenticateProvider, type AuthHost } from './auth-flow.ts';
import type { Callbacks } from '../runtime/contract.ts';
import type { Runtime } from '../runtime/runtime.ts';

/** One option row a terminal picker can offer. */
export interface CliOption {
  value: string;
  label: string;
  description?: string;
}

/** One line of terminal input. Resolves `null` on EOF (Ctrl+D). */
export function askLine(prompt: string): Promise<string | null> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    let settled = false;
    const settle = (value: string | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    rl.on('close', () => settle(null));
    rl.question(prompt, (answer) => {
      settle(answer);
      rl.close();
    });
  });
}

/** One line of terminal input with the typed characters masked (API keys). */
export function askSecret(prompt: string): Promise<string | null> {
  const input = process.stdin;
  // A piped stdin cannot echo, so a plain read is the honest fallback.
  if (!input.isTTY) return askLine(prompt);
  return new Promise((resolve) => {
    input.setRawMode(true);
    input.resume();
    output(prompt);
    let value = '';
    let settled = false;
    const finish = (result: string | null) => {
      if (settled) return;
      settled = true;
      input.removeListener('data', onData);
      input.setRawMode(false);
      input.pause();
      output('\n');
      resolve(result);
    };
    const onData = (chunk: Buffer) => {
      for (const char of chunk.toString('utf8')) {
        const result = processSecretChar(char, value);
        if (result === 'finish') {
          finish(value.trim() || null);
          return;
        }
        if (result === 'abort') {
          finish(null);
          return;
        }
        value = result;
      }
    };
    input.on('data', onData);
  });
}

function output(text: string) {
  process.stdout.write(text);
}

type SecretCharResult = string;

function processSecretChar(char: string, value: string): SecretCharResult {
  if (char === '\r' || char === '\n') return 'finish';
  if (char === '\u0003' || char === '\u0004') return 'abort';
  if (char === '\u007f' || char === '\b') return value.slice(0, -1);
  const code = char.codePointAt(0)!;
  if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) return value;
  return value + char;
}

/** Resolve a typed answer (1-based number or exact value) against options. */
export function resolveChoice<T extends CliOption>(
  answer: string,
  options: readonly T[]
): T | undefined {
  const trimmed = answer.trim();
  if (trimmed === '') return undefined;
  return options[Number(trimmed) - 1] ?? options['find']((option) => option.value === trimmed);
}

/** Print a numbered list and read one choice; throws when none is made. */
export async function pickCliProvider(
  options: readonly CliOption[],
  title: string
): Promise<string> {
  if (options['length'] === 0) throw new Error('No providers available.');
  output(`${safeText(title)}\n`);
  for (const [index, option] of options['entries']()) {
    const description = option.description?.trim() ? ` — ${safeText(option.description)}` : '';
    output(`  ${index + 1}) ${safeText(option.label)}${description}\n`);
  }
  const answer = await askLine(`Choose (1-${options['length']}, or a provider id): `);
  if (answer === null) throw new Error('Provider selection cancelled.');
  const chosen = resolveChoice(answer, options);
  if (chosen === undefined) throw new Error(`Unknown provider: ${answer.trim()}`);
  return chosen.value;
}

/**
 * The terminal prompts standing in for the TUI login dialogs. Both DSH prompt
 * shapes are handled here, so `runtime.authenticate()` runs unchanged.
 */
async function cliOnAuth(
  method: string,
  params: Record<string, unknown>,
  signal?: AbortSignal
): Promise<string | null> {
  if (signal?.aborted) return null;
  const message = typeof params['message'] === 'string' ? params['message'] : 'Login';
  if (method === 'dspi/auth-notice') return handleAuthNotice(params, message);
  if (params['kind'] === 'select') return handleAuthSelect(params, message);
  if (params['kind'] === 'secret') return handleAuthSecret(params, message);
  return handleAuthLine(params, message);
}

function handleAuthNotice(params: Record<string, unknown>, message: string): string | null {
  const url = typeof params['url'] === 'string' ? params['url'] : undefined;
  const code = typeof params['code'] === 'string' ? params['code'] : undefined;
  output(`${safeText([message, url, code].filter(Boolean).join('\n'))}\n`);
  void openAuthUrl(url);
  return null;
}

function handleAuthSelect(
  params: Record<string, unknown>,
  message: string
): Promise<string | null> {
  const options = Array.isArray(params['options'])
    ? (params['options'] as { id: string; label: string; description?: string }[]).map((item) => ({
        value: item.id,
        label: item.label,
        ...(item.description === undefined ? {} : { description: item.description }),
      }))
    : [];
  if (options['length'] === 0) return Promise.resolve(null);
  output(`${safeText(message)}\n`);
  for (const [index, option] of options['entries']()) {
    const description = option.description?.trim() ? ` — ${safeText(option.description)}` : '';
    output(`  ${index + 1}) ${safeText(option.label)}${description}\n`);
  }
  return askLine(`Choose (1-${options['length']}): `).then((answer) => {
    if (answer === null) return null;
    return resolveChoice(answer, options)?.value ?? null;
  });
}

async function handleAuthSecret(
  _params: Record<string, unknown>,
  message: string
): Promise<string | null> {
  const answer = await askSecret(`${safeText(message)}: `);
  return answer === null ? null : answer;
}

async function handleAuthLine(
  _params: Record<string, unknown>,
  message: string
): Promise<string | null> {
  const answer = await askLine(`${safeText(message)}: `);
  return answer === null ? null : answer.trim() || null;
}

/**
 * Format a value that is not undefined and not an object: primitives (and
 * functions) via String(). Null is not passed here (typeof null === 'object');
 * the fallback keeps the function's return total.
 */
function formatPrimitiveText(value: unknown): string {
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'symbol' ||
    typeof value === 'bigint' ||
    typeof value === 'function'
  ) {
    return String(value);
  }
  return 'null';
}

/** The terminal stand-in for the TUI's `AuthHost`. */
export function createCliAuthHost(runtime: Runtime, signal: AbortSignal): AuthHost {
  const add = (label: string, text?: unknown) => {
    let formatted: string;
    if (text === undefined) {
      formatted = '';
    } else if (typeof text === 'object') {
      // text is null or an object here (typeof null === 'object').
      formatted = text === null ? 'null' : JSON.stringify(text);
    } else {
      // text is a primitive (string, number, boolean, symbol, bigint) or a function.
      formatted = formatPrimitiveText(text);
    }
    process.stdout.write(
      `${formatNotification(label, formatted, terminalColor(process.stdout))}\n`
    );
  };
  return {
    runtime,
    callbacks: { onAuth: cliOnAuth } satisfies Callbacks,
    signal,
    tui: { requestRender: () => {}, setTerminalColorSchemeNotifications: () => {} },
    add,
    runBusy: async (action, errorLabel = 'Error') => {
      try {
        await action();
      } catch (error) {
        add(errorLabel, error instanceof Error ? error.message : String(error));
      }
    },
    showPanel: () => {},
    dismissPanel: () => {},
    isClosing: () => false,
    editor: { getText: () => '', setText: () => {} },
    forgetAnnounced: () => {},
    takeBlockedPrompt: () => undefined,
    requestRender: () => {},
    refreshStats: async () => {},
  };
}

/** Providers a `/logout` picker can offer: those with stored credentials. */
export async function storedCredentialOptions(runtime: Runtime): Promise<CliOption[]> {
  const stored: CliOption[] = [];
  for (const provider of runtime.authProviders())
    if (await runtime.hasCredentials(provider.value))
      stored.push({
        value: provider.value,
        label: provider.label,
        description: provider.description,
      });
  return stored;
}

/** Run one CLI login through the shared provider-login flow. */
export async function cliLogin(
  runtime: Runtime,
  provider: string | undefined,
  signal: AbortSignal
): Promise<void> {
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw new Error('Provider selection and login require an interactive terminal.');
  const host = createCliAuthHost(runtime, signal);
  const target =
    provider ??
    (await pickCliProvider(
      runtime.authProviders().map((item) => ({
        value: item.value,
        label: item.label,
        description: item.description,
      })),
      'Choose a provider to log in to:'
    ));
  await authenticateProvider(host, target);
}

/** Run one CLI logout, picking a stored credential when none was given. */
export async function cliLogout(runtime: Runtime, provider: string | undefined): Promise<void> {
  let target = provider;
  if (target === undefined) {
    if (!process.stdin.isTTY || !process.stdout.isTTY)
      throw new Error('Provider selection and login require an interactive terminal.');
    const stored = await storedCredentialOptions(runtime);
    if (stored.length === 0) {
      // Same notice the TUI /logout flow shows: env vars and config stay put.
      process.stdout.write(
        `${formatNotification(
          'Logout',
          'No stored credentials to remove. /logout only removes credentials saved by /login; environment variables and models.json config are unchanged.',
          terminalColor(process.stdout)
        )}\n`
      );
      return;
    }
    target = await pickCliProvider(stored, 'Choose a provider to log out of:');
  }
  const remaining = await runtime.logout(target);
  if (remaining === undefined) {
    process.stdout.write(`logout: Not logged in to ${target}.\n`);
    return;
  }
  process.stdout.write(`logged out: ${target}\n`);
  if (remaining.length)
    console.error(
      `Credentials are still available from ${remaining.join(', ')}. Unset them to disconnect.`
    );
}
