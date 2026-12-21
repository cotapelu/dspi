import {
  CHAIN_PREFIX,
  CHAIN_PROVIDER,
  MAX_STICKY_LIMIT,
  buildChainEdit,
  chainByName,
  chainId,
  evaluateAdd,
  parseChainAdd,
  parseChainSetLinks,
  parseLinkList,
} from './chains.js';
import { writeChains } from './chain-store.js';
import { describeChains, registerChain, registerChains, resolveLink } from './chain-registry.ts';

/** /ofm chain add — register a new chain after validating its links. */
export async function handleChainAdd(
  rest: string,
  ctx: any,
  chains: any[],
  pi: any,
  notify: (message: string) => void
): Promise<void> {
  const parsed = parseChainAdd(rest.replace(/^add\s+/i, ''));
  if (parsed.error !== undefined) {
    notify(
      `${parsed.error}\ne.g. /ofm chain add My Chain | ofm-kilo/reflection-beam-free | ofm-opencode/beam-free | round-robin:2`
    );
    return;
  }
  const check = evaluateAdd(
    parsed,
    (address: string) => resolveLink(ctx, address) !== undefined
  );
  if (!check.ok) {
    notify(check.error ?? '');
    return;
  }
  const stored = writeChains([
    ...chains,
    {
      id: chainId(parsed.name),
      name: parsed.name,
      models: parsed.models,
      strategy: parsed.strategy,
      stickyLimit: parsed.stickyLimit,
    },
  ]);
  chains.length = 0;
  chains.push(...stored);
  registerChains(pi, stored, ctx);
  const dead =
    check.dead.length > 0 ? ` — not resolving right now: ${check.dead.join(', ')}` : '';
  notify(
    `chain ${chainId(parsed.name)} added with ${check.live.length}/${parsed.models.length} links live (${parsed.strategy}${parsed.stickyLimit > 1 ? `:${parsed.stickyLimit}` : ''})${dead}`
  );
}

/** /ofm chain edit — interactive wizard over one chain. */
export async function handleChainEdit(
  words: string[],
  rest: string,
  ctx: any,
  chains: any[],
  pi: any,
  _notify: (message: string) => void
): Promise<void> {
  const target = chainByName(chains, words.slice(2).join(' '));
  if (target === undefined) {
    _notify(`no chain named "${words.slice(2).join(' ')}"`);
    return;
  }
  if (!ctx.hasUI) {
    _notify(
      'the chain editor needs an interactive session; use /ofm chain set <id> links|strategy|sticky, or edit ~/.our-free-model/chains.json'
    );
    return;
  }
  const name = await promptChainName(target, ctx, _notify);
  if (name === undefined) {
    _notify('edit cancelled — nothing changed');
    return;
  }
  const parsedLinks = await promptChainLinks(target, ctx, _notify);
  if (parsedLinks === undefined) {
    _notify('edit cancelled — nothing changed');
    return;
  }
  const strategy = await promptChainStrategy(ctx, _notify);
  if (strategy === undefined) {
    _notify('edit cancelled — nothing changed');
    return;
  }
  const sticky = await promptChainSticky(target, strategy, ctx, _notify);
  if (sticky === undefined) {
    _notify('edit cancelled — nothing changed');
    return;
  }
  await applyChainEdit(pi, chains, ctx, target, name, parsedLinks, strategy, sticky, _notify);
}

async function promptChainName(
  target: any,
  ctx: any,
  _notify: (message: string) => void
): Promise<string | undefined> {
  return ctx.ui.input('Chain name', target.name);
}

async function promptChainLinks(
  target: any,
  ctx: any,
  _notify: (message: string) => void
): Promise<{ bad?: string; links: string[] } | undefined> {
  const linksText = await ctx.ui.editor(
    'One link per line (provider/model)',
    target.models.join('\n')
  );
  if (linksText === undefined) return undefined;
  const parsedLinks = parseLinkList(linksText);
  if (parsedLinks.bad !== undefined) {
    _notify(`"${parsedLinks.bad}" is not a provider/model link — nothing changed`);
    return undefined;
  }
  return parsedLinks;
}

async function promptChainStrategy(ctx: any, _notify: (message: string) => void): Promise<string | undefined> {
  return ctx.ui.select('Strategy for this chain', ['fallback', 'round-robin']);
}

async function promptChainSticky(
  target: any,
  strategy: string,
  ctx: any,
  _notify: (message: string) => void
): Promise<number | undefined> {
  let sticky = target.stickyLimit;
  if (strategy === 'round-robin') {
    const answer = await ctx.ui.input('Sticky turns per link (1-16)', String(sticky));
    if (answer === undefined) return undefined;
    sticky = Number(answer.trim());
  }
  return sticky;
}

async function applyChainEdit(
  pi: any,
  chains: any[],
  ctx: any,
  target: any,
  name: string,
  parsedLinks: { links: string[] },
  strategy: string,
  sticky: number,
  notify: (message: string) => void
): Promise<void> {
  const built = buildChainEdit({
    current: target,
    name,
    links: parsedLinks.links,
    strategy,
    stickyLimit: sticky,
  });
  if (built.error !== undefined) {
    notify(built.error);
    return;
  }
  const check = evaluateAdd(
    { models: built.chain.models },
    (address: string) => resolveLink(ctx, address) !== undefined
  );
  if (!check.ok) {
    notify(check.error ?? '');
    return;
  }
  const stored = writeChains(
    chains.map((chain) => (chain.id === target.id ? built.chain : chain))
  );
  chains.length = 0;
  chains.push(...stored);
  const updated = stored.find((chain) => chain.id === target.id);
  if (updated?.enabled !== false) registerChain(pi, updated, ctx);
  const dead =
    check.dead.length > 0 ? ` — not resolving right now: ${check.dead.join(', ')}` : '';
  notify(
    `chain ${target.id} updated: ${check.live.length}/${built.chain.models.length} links live (${built.chain.strategy}${built.chain.stickyLimit > 1 ? `:${built.chain.stickyLimit}` : ''})${dead}`
  );
}

/** /ofm chain set <id|name> links|strategy|sticky … */
export async function handleChainSet(
  words: string[],
  rest: string,
  ctx: any,
  chains: any[],
  pi: any,
  notify: (message: string) => void
): Promise<void> {
  const setInput = rest.replace(/^set\s+/i, '').trim();
  if (/^\S+\s+links\s+/i.test(setInput)) {
    await handleChainSetLinks(setInput, ctx, chains, pi, notify);
    return;
  }
  await handleChainSetStrategySticky(setInput, ctx, chains, pi, notify);
}

async function handleChainSetLinks(
  setInput: string,
  ctx: any,
  chains: any[],
  pi: any,
  notify: (message: string) => void
): Promise<void> {
  const parsed = parseChainSetLinks(setInput);
  if (parsed.error !== undefined) {
    notify(parsed.error ?? '');
    return;
  }
  const named = chainByName(chains, parsed.target);
  if (named === undefined) {
    notify(`no chain named "${parsed.target}"`);
    return;
  }
  const check = evaluateAdd(
    parsed,
    (address: string) => resolveLink(ctx, address) !== undefined
  );
  if (!check.ok) {
    notify(check.error ?? '');
    return;
  }
  const stored = writeChains(
    chains.map((chain) =>
      chain.id === named.id ? { ...chain, models: parsed.models } : chain
    )
  );
  chains.length = 0;
  chains.push(...stored);
  const updated = stored.find((chain) => chain.id === named.id);
  if (updated?.enabled !== false) registerChain(pi, updated, ctx);
  const dead =
    check.dead.length > 0
      ? ` — not resolving right now: ${check.dead.join(', ')}`
      : '';
  notify(
    `chain ${named.id} now links ${check.live.length}/${parsed.models.length} live${dead}`
  );
}

async function handleChainSetStrategySticky(
  setInput: string,
  ctx: any,
  chains: any[],
  pi: any,
  notify: (message: string) => void
): Promise<void> {
  const match = /^([^\s]+)\s+(strategy|sticky)\s+(.+)$/i.exec(setInput);
  const named = match !== null ? chainByName(chains, match[1]) : undefined;
  if (match === null || named === undefined) {
    notify(
      'usage: /ofm chain set <id|name> links <a> | <b>\n       /ofm chain set <id|name> strategy fallback|round-robin[:sticky]\n       /ofm chain set <id|name> sticky <n>'
    );
    return;
  }
  const patch = parseChainPatch(match, named, notify);
  if (patch === undefined) return;
  const stored = writeChains(
    chains.map((chain) => (chain.id === named.id ? { ...chain, ...patch } : chain))
  );
  chains.length = 0;
  chains.push(...stored);
  const updated = stored.find((chain) => chain.id === named.id);
  if (updated?.enabled !== false) registerChain(pi, updated, ctx);
  const shown = patch.strategy ?? updated?.strategy ?? named.strategy;
  const sticky = patch.stickyLimit ?? updated?.stickyLimit ?? named.stickyLimit;
  notify(`chain ${named.id} updated (${shown}${sticky > 1 ? `:${sticky}` : ''})`);
}

function parseChainPatch(
  match: RegExpExecArray,
  named: any,
  notify: (message: string) => void
): { strategy?: string; stickyLimit?: number } | undefined {
  if (match[2].toLowerCase() === 'strategy') {
    const parsed = /^(fallback|round-robin)(?::([1-9][0-9]{0,3}))?$/i.exec(match[3].trim());
    if (parsed === null) {
      notify('strategy must be fallback or round-robin, optionally round-robin:<sticky>');
      return undefined;
    }
    return {
      strategy: parsed[1].toLowerCase(),
      stickyLimit:
        parsed[2] === undefined
          ? named.stickyLimit
          : Math.min(MAX_STICKY_LIMIT, Number(parsed[2])),
    };
  }
  const sticky = Number(match[3].trim());
  if (!Number.isInteger(sticky) || sticky < 1 || sticky > MAX_STICKY_LIMIT) {
    notify(`sticky must be 1..${MAX_STICKY_LIMIT}`);
    return undefined;
  }
  return { stickyLimit: sticky };
}

/** /ofm chain remove <id|name> */
export function handleChainRemove(
  words: string[],
  ctx: any,
  chains: any[],
  pi: any,
  notify: (message: string) => void
): void {
  const target = chainByName(chains, words.slice(2).join(' '));
  if (target === undefined) {
    notify(`no chain named "${words.slice(2).join(' ')}"`);
    return;
  }
  const stored = writeChains(chains.filter((chain) => chain.id !== target.id));
  chains.length = 0;
  chains.push(...stored);
  pi.unregisterVirtualModel(CHAIN_PROVIDER, target.id.slice(CHAIN_PREFIX.length));
  notify(`chain ${target.id} removed`);
}

/** /ofm chain enable|disable <id|name> */
export function handleChainEnableDisable(
  words: string[],
  ctx: any,
  chains: any[],
  pi: any,
  notify: (message: string) => void
): void {
  const enable = words[1].toLowerCase() === 'enable';
  const target = chainByName(chains, words.slice(2).join(' '));
  if (target === undefined) {
    notify(`no chain named "${words.slice(2).join(' ')}"`);
    return;
  }
  const stored = writeChains(
    chains.map((chain) => (chain.id === target.id ? { ...chain, enabled: enable } : chain))
  );
  chains.length = 0;
  chains.push(...stored);
  if (enable)
    registerChain(
      pi,
      stored.find((chain) => chain.id === target.id),
      ctx
    );
  else pi.unregisterVirtualModel(CHAIN_PROVIDER, target.id.slice(CHAIN_PREFIX.length));
  notify(`chain ${target.id} ${enable ? 'enabled' : 'disabled'}`);
}

/** /ofm chain (list) */
export function handleChainList(ctx: any, chains: any[], notify: (message: string) => void): void {
  notify(describeChains(ctx, chains));
}

/** Dispatch /ofm chain <subcommand> … */
export async function handleChainSubcommand(
  words: string[],
  rest: string,
  ctx: any,
  chains: any[],
  pi: any,
  notify: (message: string) => void
): Promise<void> {
  const sub = (words[1] ?? '').toLowerCase();
  if (sub === 'add') {
    await handleChainAdd(rest, ctx, chains, pi, notify);
    return;
  }
  if (sub === 'edit') {
    await handleChainEdit(words, rest, ctx, chains, pi, notify);
    return;
  }
  if (sub === 'set') {
    await handleChainSet(words, rest, ctx, chains, pi, notify);
    return;
  }
  if (sub === 'remove') {
    handleChainRemove(words, ctx, chains, pi, notify);
    return;
  }
  if (sub === 'enable' || sub === 'disable') {
    handleChainEnableDisable(words, ctx, chains, pi, notify);
    return;
  }
  handleChainList(ctx, chains, notify);
}
