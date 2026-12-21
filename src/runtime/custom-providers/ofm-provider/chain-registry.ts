import {
  CHAIN_PREFIX,
  CHAIN_PROVIDER,
  decideLink,
  intersectCapabilities,
} from './chains.js';

/** Resolve one `provider/model` address against the live registry. */
export function resolveLink(ctx: any, address: string) {
  const slash = address.indexOf('/');
  if (slash <= 0 || slash === address.length - 1) return undefined;
  return ctx.modelRegistry.find(address.slice(0, slash), address.slice(slash + 1));
}

/** Register (or re-register) one chain as a virtual model. */
export function registerChain(pi: any, chain: any, ctx?: any) {
  const members = resolveChainMembers(ctx, chain);
  const limits = intersectCapabilities(members);
  pi.registerVirtualModel({
    provider: CHAIN_PROVIDER,
    id: chain.id.slice(CHAIN_PREFIX.length),
    name: chain.name,
    thinkingLevels: limits.thinkingLevels ?? ['off'],
    ...(limits.contextWindow === undefined ? {} : { contextWindow: limits.contextWindow }),
    ...(limits.maxTokens === undefined ? {} : { maxTokens: limits.maxTokens }),
    ...(limits.input === undefined ? {} : { input: limits.input }),
    route: (request: any, routeCtx: any) => {
      const links = resolveChainMembers(routeCtx, chain);
      if (links.length === 0) {
        throw new Error(
          `the chain "${chain.name}" has no link that exists right now: ${chain.models.join(', ')}`
        );
      }
      const { index, state } = decideLink({ chain, members: links, request });
      const model = links[index];
      return { model, thinkingLevel: clampLevel(request.thinkingLevel, model), state };
    },
  });
}

function resolveChainMembers(ctx: any, chain: any): any[] {
  if (ctx === undefined) return [];
  return chain.models.map((address: string) => resolveLink(ctx, address)).filter(Boolean);
}

/** The highest level the picked model actually accepts; `off` always is. */
export function clampLevel(level: any, model: any) {
  const map = model.thinkingLevelMap;
  if (map === undefined) return 'off';
  if (map[level] !== undefined && map[level] !== null) return level;
  const order = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
  const wanted = order.indexOf(level);
  for (let step = wanted + 1; step < order.length; step += 1) {
    if (map[order[step]] !== undefined && map[order[step]] !== null) return order[step];
  }
  for (let step = wanted - 1; step >= 0; step -= 1) {
    if (map[order[step]] !== undefined && map[order[step]] !== null) return order[step];
  }
  return 'off';
}

/** Register every enabled chain, after the lanes exist to resolve links against. */
export function registerChains(pi: any, chains: any[], ctx?: any) {
  for (const chain of chains) {
    if (chain.enabled === false) continue;
    registerChain(pi, chain, ctx);
  }
}

/** Describe the chains for the command's status output. */
export function describeChains(ctx: any, chains: any[]) {
  if (chains.length === 0) return 'no chains yet — add one with /ofm chain add';
  return chains
    .map((chain) => {
      const live = chain.models.filter(
        (address: string) => resolveLink(ctx, address) !== undefined
      );
      const links = chain.models
        .map((address: string) => `${resolveLink(ctx, address) ? '' : '⚠ '}${address}`)
        .join(' → ');
      const strategy = chain.strategy + (chain.stickyLimit > 1 ? `:${chain.stickyLimit}` : '');
      return `${chain.enabled === false ? '⏸ ' : '▶ '}${chain.id}  ${chain.name}  [${strategy}]  ${live.length}/${chain.models.length} live  ${links}`;
    })
    .join('\n');
}
