import { buildChainEdit, chainByName, evaluateAdd, parseLinkList } from './chains.js';
import { writeChains } from './chain-store.js';
import { registerChain, resolveLink } from './chain-registry.ts';
import { deadSuffix, strategyLabel } from './chain-commands-dispatch.ts';

/** The wizard steps, in order; the first `undefined` cancels the edit. */
interface ChainWizardResult {
  name: string;
  links: { links: string[] };
  strategy: string;
  sticky: number;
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

async function promptChainStrategy(
  ctx: any,
  _notify: (message: string) => void
): Promise<string | undefined> {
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

/** Resolve the chain to edit, or notify why the edit cannot start. */
export function resolveEditTarget(
  chains: any[],
  query: string,
  ctx: any,
  notify: (message: string) => void
): any {
  const target = chainByName(chains, query);
  if (target === undefined) {
    notify(`no chain named "${query}"`);
    return undefined;
  }
  if (!ctx.hasUI) {
    notify(
      'the chain editor needs an interactive session; use /ofm chain set <id> links|strategy|sticky, or edit ~/.our-free-model/chains.json'
    );
    return undefined;
  }
  return target;
}

/** /ofm chain edit — interactive wizard over one chain. */
export async function handleChainEdit(
  words: string[],
  rest: string,
  ctx: any,
  chains: any[],
  pi: any,
  notify: (message: string) => void
): Promise<void> {
  const target = resolveEditTarget(chains, words.slice(2).join(' '), ctx, notify);
  if (target === undefined) return;
  const wizard = await promptChainWizard(target, ctx, notify);
  if (wizard === undefined) {
    notify('edit cancelled — nothing changed');
    return;
  }
  await applyChainEdit(
    pi,
    chains,
    ctx,
    target,
    wizard.name,
    wizard.links,
    wizard.strategy,
    wizard.sticky,
    notify
  );
}

async function promptChainWizard(
  target: any,
  ctx: any,
  notify: (message: string) => void
): Promise<ChainWizardResult | undefined> {
  const name = await promptChainName(target, ctx, notify);
  if (name === undefined) return undefined;
  const links = await promptChainLinks(target, ctx, notify);
  if (links === undefined) return undefined;
  const strategy = await promptChainStrategy(ctx, notify);
  if (strategy === undefined) return undefined;
  const sticky = await promptChainSticky(target, strategy, ctx, notify);
  return sticky === undefined
    ? undefined
    : { name, links: { links: links.links }, strategy, sticky };
}

/** Apply a wizard-built edit to the target chain. */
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
  const result = buildAndValidateChainEdit(target, name, parsedLinks, strategy, sticky, ctx);
  if ('error' in result) {
    notify(result.error);
    return;
  }
  storeEditedChain(pi, chains, ctx, target, result.built.chain);
  notify(
    `chain ${target.id} updated: ${result.check.live.length}/${result.built.chain.models.length} links live (${strategyLabel(result.built.chain.strategy, result.built.chain.stickyLimit)})${deadSuffix(result.check)}`
  );
}

function buildAndValidateChainEdit(
  target: any,
  name: string,
  parsedLinks: { links: string[] },
  strategy: string,
  sticky: number,
  ctx: any
): { built: any; check: any } | { error: string } {
  const built = buildChainEdit({
    current: target,
    name,
    links: parsedLinks.links,
    strategy,
    stickyLimit: sticky,
  });
  if (built.error !== undefined) {
    return { error: built.error };
  }
  const check = evaluateAdd(
    { models: built.chain.models },
    (address: string) => resolveLink(ctx, address) !== undefined
  );
  if (!check.ok) {
    return { error: check.error ?? '' };
  }
  return { built, check };
}

/** Persist the edited chain, replacing it in place and re-registering it. */
function storeEditedChain(pi: any, chains: any[], ctx: any, target: any, edited: any): void {
  const stored = writeChains(chains.map((chain) => (chain.id === target.id ? edited : chain)));
  const updated = stored.find((chain) => chain.id === target.id);
  if (updated?.enabled !== false) registerChain(pi, updated, ctx);
}
