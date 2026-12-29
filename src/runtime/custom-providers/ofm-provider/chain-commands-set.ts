import { chainByName, evaluateAdd, MAX_STICKY_LIMIT, parseChainSetLinks } from './chains.js';
import { writeChains } from './chain-store.js';
import { registerChain, resolveLink } from './chain-registry.ts';
import { deadSuffix } from './chain-commands-dispatch.ts';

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
  updateChainLinks(chains, parsed, ctx, pi, notify);
}

function updateChainLinks(
  chains: any[],
  parsed: any,
  ctx: any,
  pi: any,
  notify: (message: string) => void
): void {
  const named = chainByName(chains, parsed.target);
  if (named === undefined) {
    notify(`no chain named "${parsed.target}"`);
    return;
  }
  const check = evaluateAdd(parsed, (address: string) => resolveLink(ctx, address) !== undefined);
  if (!check.ok) {
    notify(check.error ?? '');
    return;
  }
  const stored = writeChains(
    chains.map((chain) => (chain.id === named.id ? { ...chain, models: parsed.models } : chain))
  );
  replaceChains(chains, stored);
  const updated = stored.find((chain) => chain.id === named.id);
  if (updated?.enabled !== false) registerChain(pi, updated, ctx);
  notify(
    `chain ${named.id} now links ${check.live.length}/${parsed.models.length} live${deadSuffix(check)}`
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
  replaceChains(chains, stored);
  const updated = stored.find((chain) => chain.id === named.id);
  if (updated?.enabled !== false) registerChain(pi, updated, ctx);
  const shown = patch.strategy ?? updated?.strategy ?? named.strategy;
  const sticky = patch.stickyLimit ?? updated?.stickyLimit ?? named.stickyLimit;
  notify(`chain ${named.id} updated (${shown}${sticky > 1 ? `:${sticky}` : ''})`);
}

function replaceChains(chains: any[], stored: any[]): void {
  chains.length = 0;
  chains.push(...stored);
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
        parsed[2] === undefined ? named.stickyLimit : Math.min(MAX_STICKY_LIMIT, Number(parsed[2])),
    };
  }
  const sticky = Number(match[3].trim());
  if (!Number.isInteger(sticky) || sticky < 1 || sticky > MAX_STICKY_LIMIT) {
    notify(`sticky must be 1..${MAX_STICKY_LIMIT}`);
    return undefined;
  }
  return { stickyLimit: sticky };
}
