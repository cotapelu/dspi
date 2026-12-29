import { chainId, evaluateAdd, parseChainAdd } from './chains.js';
import { writeChains } from './chain-store.js';
import { registerChains, resolveLink } from './chain-registry.ts';
import { strategyLabel, deadSuffix } from './chain-commands-dispatch.ts';

/** Replace the caller's chains array in place with the freshly stored set. */
export function replaceChains(chains: any[], stored: any[]): void {
  chains.length = 0;
  chains.push(...stored);
}

/** Parse `add` input, reporting parse errors through `notify`. */
export function parseAddInput(
  rest: string,
  notify: (message: string) => void
): Extract<ReturnType<typeof parseChainAdd>, { name: string }> | undefined {
  const parsed = parseChainAdd(rest.replace(/^add\s+/i, ''));
  if (parsed.error !== undefined) {
    notify(
      `${parsed.error}\ne.g. /ofm chain add My Chain | ofm-kilo/reflection-beam-free | ofm-opencode/beam-free | round-robin:2`
    );
    return undefined;
  }
  return parsed;
}

/** /ofm chain add — register a new chain after validating its links. */
export async function handleChainAdd(
  rest: string,
  ctx: any,
  chains: any[],
  pi: any,
  notify: (message: string) => void
): Promise<void> {
  const parsed = parseAddInput(rest, notify);
  if (parsed === undefined) return;
  const check = evaluateAdd(parsed, (address: string) => resolveLink(ctx, address) !== undefined);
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
  replaceChains(chains, stored);
  registerChains(pi, stored, ctx);
  notify(
    `chain ${chainId(parsed.name)} added with ${check.live.length}/${parsed.models.length} links live (${strategyLabel(parsed.strategy, parsed.stickyLimit)})${deadSuffix(check)}`
  );
}
