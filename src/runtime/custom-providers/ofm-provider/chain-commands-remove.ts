import { CHAIN_PREFIX, CHAIN_PROVIDER, chainByName } from './chains.js';
import { describeChains, registerChain } from './chain-registry.ts';
import { writeChains } from './chain-store.js';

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
  const remaining = stored.filter((chain) => chain.id !== target.id);
  chains.length = 0;
  chains.push(...remaining);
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
  const updated = stored.find((chain) => chain.id === target.id);
  if (enable) {
    if (updated?.enabled !== false) registerChain(pi, updated, ctx);
  } else {
    pi.unregisterVirtualModel(CHAIN_PROVIDER, target.id.slice(CHAIN_PREFIX.length));
  }
  notify(`chain ${target.id} ${enable ? 'enabled' : 'disabled'}`);
}

/** /ofm chain (list) */
export function handleChainList(ctx: any, chains: any[], notify: (message: string) => void): void {
  notify(describeChains(ctx, chains));
}
