/**
 * Our Free Model — pi provider extension.
 *
 * Turns the two keyless upstream lanes this repository already documents and
 * drives into pi model providers, so `pi` can select them like any built-in
 * provider: no login, no sign-up, no API key.
 *
 *   ofm-opencode  OpenCode's public free tier (`opencode.ai`) — free models
 *                 behind a pooled public credential plus a client fingerprint.
 *   ofm-kilo      Kilo AI's public gateway free pool (`api.kilo.ai`) — free
 *                 models with no credential whatsoever.
 *   ofm-chain     fallback chains over both lanes: one selectable name whose
 *                 links are tried in order, the first one that answers wins.
 *
 * Both lanes fetch their roster live from the upstream listing on every load
 * (an offline snapshot keeps the models present before the first refresh), and
 * both stream through pi-ai's OpenAI-Completions implementation so tool calls,
 * thinking, usage and cancellation behave exactly like a built-in provider.
 *
 * @module pi-extension/index.js
 */
import { readChains } from './chain-store.js';
import { readSaver } from './saver-store.js';
import { activePrompts } from './token-saver/prompts.js';
import { noticeText, shouldNotice, writeAck } from './disclaimer.js';
import { kiloModels, kiloProvider, PROVIDER_ID as KILO_ID } from './kilo.js';
import {
  opencodeSdkProvider,
  PROVIDER_ID as OPENCODE_ID,
  opencodeSdkModels,
} from './opencode-sdk.js';
import { handleChainAdd } from './chain-commands-add.ts';
import { handleChainEdit } from './chain-commands-edit.ts';
import { handleChainSet } from './chain-commands-set.ts';
import {
  handleChainRemove,
  handleChainEnableDisable,
  handleChainList,
} from './chain-commands-remove.ts';
import { handleSaver } from './saver-commands.ts';

/**
 * Register the free lanes and the chains. Async on purpose: pi waits for the
 * factory, so the freshly fetched rosters are visible to `pi --list-models` and
 * startup model selection, and the offline snapshot covers a machine with no
 * route upstream.
 */
export default async function (pi: any) {
  const [kilo, chains] = await Promise.all([kiloModels(), Promise.resolve(readChains())]);
  // The OpenCode lane lists its roster offline (no server spawn at boot); the
  // shared `opencode` service is used lazily on the first turn.
  const opencode = opencodeSdkModels();

  pi.registerProvider(KILO_ID, kiloProvider({ models: kilo }));
  pi.registerProvider(OPENCODE_ID, opencodeSdkProvider({ models: opencode }));

  // The first time these lanes appear on this machine, say what they cost. A
  // session_start handler rather than the factory: the factory cannot show UI,
  // and marking the notice seen without showing it would swallow it in print
  // mode — the next interactive session would stay silent about it.
  pi.on('session_start', (_event: any, ctx: any) => {
    if (ctx?.hasUI !== true || !shouldNotice()) return;
    writeAck();
    ctx.ui.notify(noticeText(), 'warning');
  });

  // The prompt families shape how the model *writes*, so they ride the system
  // prompt itself — the one place every lane and every turn observes. Appending
  // rather than replacing is what keeps the user's own instructions intact.
  pi.on('before_agent_start', (event: any) => appendActivePrompts(event));

  registerOfmCommand(pi, chains);
}

function appendActivePrompts(event: any) {
  const prompts = activePrompts(readSaver());
  if (prompts.length === 0) return;
  return {
    systemPrompt: `${event.systemPrompt}\n\n${prompts.map((entry) => entry.text).join('\n\n')}`,
  };
}

function makeNotify(ctx: any): (message: string) => void {
  return (message: string) => {
    if (ctx.hasUI) ctx.ui.notify(message, 'info');
  };
}

function statusText(ctx: any, KILO_ID: string, OPENCODE_ID: string, chains: any[]): string {
  return `ofm-kilo: ${ctx.modelRegistry.getModelsOfType('chat', KILO_ID).length} free models · ofm-opencode: ${ctx.modelRegistry.getModelsOfType('chat', OPENCODE_ID).length} free models · chains: ${chains.length}`;
}

function makeOfmHandler(
  pi: any,
  chains: any[],
  KILO_ID: string,
  OPENCODE_ID: string
): (arg: string, ctx: any) => Promise<void> {
  return async (arg: string, ctx: any) => {
    const words = String(arg ?? '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const head = (words[0] ?? 'status').toLowerCase();
    const rest = words.slice(1).join(' ');
    const notify = makeNotify(ctx);
    if (head === 'chain') {
      await handleChainSubcommand(words, rest, ctx, chains, pi, notify);
      return;
    }
    if (head === 'refresh') {
      await handleRefresh(ctx, pi, notify);
      return;
    }
    if (head === 'saver') {
      handleSaver(words, notify);
      return;
    }
    notify(statusText(ctx, KILO_ID, OPENCODE_ID, chains));
  };
}

function registerOfmCommand(pi: any, chains: any[]): void {
  pi.registerCommand('ofm', {
    description:
      'Our Free Model: status | refresh | saver [on|off|stats] | chain [add|set|remove|enable|disable]',
    handler: makeOfmHandler(pi, chains, KILO_ID, OPENCODE_ID),
  });
}

/** Dispatch /ofm chain <subcommand> … */
async function handleChainSubcommand(
  words: string[],
  rest: string,
  ctx: any,
  chains: any[],
  pi: any,
  notify: (message: string) => void
): Promise<void> {
  const sub = (words[1] ?? '').toLowerCase();
  const dispatch: Record<string, () => Promise<void> | void> = {
    add: () => handleChainAdd(rest, ctx, chains, pi, notify),
    edit: () => handleChainEdit(words, rest, ctx, chains, pi, notify),
    set: () => handleChainSet(words, rest, ctx, chains, pi, notify),
    remove: () => handleChainRemove(words, ctx, chains, pi, notify),
    enable: () => handleChainEnableDisable(words, ctx, chains, pi, notify),
    disable: () => handleChainEnableDisable(words, ctx, chains, pi, notify),
  };
  const run = dispatch[sub];
  if (run !== undefined) {
    await run();
    return;
  }
  handleChainList(ctx, chains, notify);
}

/** /ofm refresh — re-fetch rosters from both lanes. */
async function handleRefresh(ctx: any, pi: any, notify: (message: string) => void): Promise<void> {
  const [nextKilo, nextOpencode] = await Promise.all([
    kiloModels(),
    Promise.resolve(opencodeSdkModels()),
  ]);
  pi.unregisterProvider(KILO_ID);
  pi.unregisterProvider(OPENCODE_ID);
  pi.registerProvider(KILO_ID, kiloProvider({ models: nextKilo }));
  pi.registerProvider(OPENCODE_ID, opencodeSdkProvider({ models: nextOpencode }));
  notify(
    `refreshed: ofm-kilo ${nextKilo.length} models · ofm-opencode ${nextOpencode.length} models (roster is offline)`
  );
}

/** Exported for the chain tests, which drive the same routing decision. */
export const internals = {};
