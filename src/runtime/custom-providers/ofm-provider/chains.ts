/**
 * Fallback chains ("combos" in the dsh plugin): one selectable model name that
 * is really an ordered list of physical models, where the first one that
 * answers wins.
 *
 * Ported from `src/combos.js`, translated to pi's virtual-model architecture.
 * The important difference is where the failover happens: dsh walks its chain
 * inside one turn, while pi routes once per request and leaves retrying to its
 * own policy — and its policy deliberately treats quota walls (`FreeUsageLimitError`)
 * as *non-retryable*, because retrying a spent quota spends it three times.
 *
 * Measured against pi 1.4.0, neither `request.failed` nor the transcript can
 * carry the failure: `request.failed` is unset on the automatic-retry path, and
 * pi *durably omits* a failed attempt from the projection it hands to `route()`.
 * So a chain tracks its own picks in router state and infers the failure from
 * what pi does report:
 *
 *   - `previous` names the last model that produced a successful answer. When
 *     the chain's own last pick is not that model, its pick died;
 *   - a `retry` therefore advances to the link after the pick that just failed;
 *   - the next `user` turn after such a failure (a quota wall, which pi will not
 *     retry) also starts past it;
 *   - a `continuation` stays on the model that answered, so the prompt cache and
 *     thinking signatures survive;
 *   - the walk is capped at `links - 1` links per streak, so a chain of dead
 *     links fails its turn instead of flapping between them forever.
 *
 * @module pi-extension/chains.js
 */
import { createHash } from 'node:crypto';

/** Prefix for a chain's id, deliberately not a valid provider id. */
export const CHAIN_PREFIX = 'chain:';
/** The provider id chains are listed under; no physical model uses it. */
export const CHAIN_PROVIDER = 'ofm-chain';
export const CHAIN_STRATEGIES = ['fallback', 'round-robin', 'smart', 'usage', 'pace'];

/** Maximum sticky limit for chain rotation. */
export const MAX_STICKY_LIMIT = 16;

/** Stable, URL-safe id: `My Chain` -> `chain:my-chain`. */
export function chainId(name: string) {
  const normalized = String(name ?? '')
    .trim()
    .toLowerCase();
  if (normalized === '') return '';
  const slug = normalized
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const identity =
    slug && !/[^\x20-\x7e]/.test(normalized)
      ? slug
      : `${slug || 'chain'}-${createHash('sha256').update(normalized).digest('hex').slice(0, 8)}`;
  return `${CHAIN_PREFIX}${identity}`;
}

/** The chain's links: wire-shaped, deduped, never pointing at itself. */
function normalizeChainLinks(row: any, id: string): string[] {
  const values: any[] = Array.isArray(row.models) ? row.models : [];
  return [
    ...new Set(
      values
        .map((value: any) => String(value ?? '').trim())
        .filter((value: string) => LINK_FIELD.test(value) && value !== id)
    ),
  ];
}

/** The sticky window a stored value may honour, clamped to the rotation. */
function normalizeStickyLimit(value: any): number {
  const wanted = Number(value);
  return Number.isFinite(wanted) && wanted > 0 ? Math.min(MAX_STICKY_LIMIT, Math.trunc(wanted)) : 1;
}

/** The chain id a stored row carries, or `chainId(name)` when it has none. */
function storedChainId(row: any): string | undefined {
  if (row === null || typeof row !== 'object') return undefined;
  const name = String(row.name ?? '').trim();
  const id = typeof row.id === 'string' && row.id.startsWith(CHAIN_PREFIX) ? row.id : chainId(name);
  return id === '' ? undefined : id;
}

/**
 * Coerce one stored row into a chain, or `undefined` when it carries nothing
 * servable (no id, a duplicate, or no valid links).
 */
function normalizeChainRow(row: any, seen: Set<string>): any {
  const id = storedChainId(row);
  if (id === undefined || seen.has(id)) return undefined;
  const links = normalizeChainLinks(row, id);
  if (links.length === 0) return undefined;
  const name = String(row.name ?? '').trim();
  seen.add(id);
  return {
    id,
    name: name || id.slice(CHAIN_PREFIX.length),
    models: links,
    strategy: CHAIN_STRATEGIES.includes(row.strategy) ? row.strategy : 'fallback',
    stickyLimit: normalizeStickyLimit(row.stickyLimit),
    enabled: row.enabled !== false,
  };
}

/**
 * Coerce a stored value (user input that survived a JSON file) into chains.
 *
 * Every field is untrusted: a link that is not `provider/model` is dropped, an
 * empty chain disappears, an unknown strategy falls back to `fallback` rather
 * than being honoured as a typo, and a link pointing at the chain itself is
 * dropped so a chain can never route to itself.
 */
export function normalizeChains(raw: any) {
  const rows = Array.isArray(raw) ? raw : [];
  const seen = new Set<string>();
  const out = [];
  for (const row of rows) {
    const chain = normalizeChainRow(row, seen);
    if (chain !== undefined) out.push(chain);
  }
  return out;
}

/** Find a chain by its id, its id-from-name, or its display name. */
export function chainByName(chains: any[], nameOrId: string) {
  const wanted = String(nameOrId ?? '').trim();
  if (wanted === '') return undefined;
  return chains.find(
    (chain: any) => chain.id === wanted || chain.id === chainId(wanted) || chain.name === wanted
  );
}

/**
 * Parse a free-form link list from the editor: one link per line, or the same
 * `a | b` spelling the commands use, whichever the user typed.
 *
 * @param {string} text
 * @returns {{links:string[], bad?:string}}
 */
export function parseLinkList(text: string) {
  const raw = String(text ?? '')
    .split(/[\n|]/)
    .map((field) => field.trim())
    .filter((field) => field !== '' && !field.startsWith('#'));
  const bad = raw.find((link) => !LINK_FIELD.test(link));
  const links = [...new Set(raw)];
  return bad === undefined ? { links } : { links, bad };
}

/** The sticky window an edit may set: a positive integer, else the old value. */
function nextStickyLimit(stickyLimit: any, current: any): number {
  const wanted = Number(stickyLimit);
  return Number.isInteger(wanted) && wanted > 0 ? Math.min(16, wanted) : (current.stickyLimit ?? 1);
}

/**
 * Build the chain an editor turn produces, from the existing row and the
 * wizard's answers. Pure, so the wizard's validation is testable without a UI:
 * the id is preserved, the strategy falls back rather than honouring a typo,
 * and the sticky window is clamped to what the rotation can use.
 *
 * @returns {{chain:object}|{error:string}}
 */
export function buildChainEdit({ current, name, links, strategy, stickyLimit }: any) {
  if (current === undefined || current === null) return { error: 'no such chain' };
  const parsedLinks = Array.isArray(links) ? links : parseLinkList(links).links;
  if (parsedLinks.length === 0) return { error: 'the chain needs at least one link' };
  const wantedStrategy = String(strategy ?? current.strategy ?? 'fallback').toLowerCase();
  const nextName = typeof name === 'string' && name.trim() !== '' ? name.trim() : current.name;
  return {
    chain: {
      ...current,
      name: nextName,
      models: parsedLinks,
      strategy: CHAIN_STRATEGIES.includes(wantedStrategy) ? wantedStrategy : 'fallback',
      stickyLimit: nextStickyLimit(stickyLimit, current),
    },
  };
}

/**
 * Parse one `/ofm chain set <id|name> links <a> | <b>` argument list.
 *
 * The id and the keyword share the first field, because only the link list is
 * pipe-separated.
 *
 * Replacing a chain's links is the edit the file was needed for; it uses the
 * same spelling rules as `add`, because the same mistakes are possible.
 *
 * @param {string} input the text after `set`
 * @returns {{target:string, models:string[]}|{error:string}}
 */
export function parseChainSetLinks(input: string) {
  const text = String(input ?? '').trim();
  const match = /^(\S+)\s+links\s+(.+)$/i.exec(text);
  if (match === null)
    return { error: 'usage: /ofm chain set <id|name> links <provider/model> | <provider/model>' };
  const models = [
    ...new Set(
      match[2]
        .split('|')
        .map((field) => field.trim())
        .filter((field) => field !== '')
    ),
  ];
  const bad = models.find((link) => !LINK_FIELD.test(link));
  if (bad !== undefined) return { error: `"${bad}" is not a provider/model link` };
  if (models.length === 0) return { error: 'the chain needs at least one link' };
  return { target: match[1], models };
}

/**
 * Check a parsed `add` against the live registry.
 *
 * A link that does not resolve right now is almost always a typo, and a chain
 * that silently carried it would spend its first failure on a model that never
 * existed — the exact case dsh refuses by dropping dead links from the catalog.
 * An add whose links all fail is therefore refused; an add with some dead links
 * is accepted but names them, because a lane's roster legitimately moves between
 * refreshes.
 *
 * @param {{models:string[]}} parsed from `parseChainAdd`
 * @param {(address:string) => boolean} resolves
 * @returns {{ok:boolean, live:string[], dead:string[], error?:string}}
 */
/** Partition links into live and dead; a throwing resolver counts as dead. */
function partitionAddresses(
  models: any[],
  resolves: (address: string) => boolean
): { live: string[]; dead: string[] } {
  const live: string[] = [];
  const dead: string[] = [];
  for (const address of models) {
    let ok = false;
    try {
      ok = resolves(address) === true;
    } catch {
      ok = false;
    }
    (ok ? live : dead).push(address);
  }
  return { live, dead };
}

export function evaluateAdd(parsed: any, resolves: (address: string) => boolean) {
  const models = Array.isArray(parsed?.models) ? parsed.models : [];
  const { live, dead } = partitionAddresses(models, resolves);
  if (live.length === 0) {
    return {
      ok: false,
      live,
      dead,
      error: `no link resolves right now: ${dead.join(', ')} — check the provider/model spelling (this extension registers ofm-kilo and ofm-opencode)`,
    };
  }
  return { ok: true, live, dead };
}

/** A trailing `fallback`, `round-robin`, or `round-robin:3` field. */
const STRATEGY_FIELD = /^(fallback|round-robin|smart|usage|pace)(?::([1-9][0-9]{0,3}))?$/i;
/** One link: `provider/model` with the characters either side may carry. */
const LINK_FIELD = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.:-]+$/;

/**
 * Split the trailing strategy field off a link list.
 *
 * The field is consumed only when at least two links follow the name — with a
 * single link field a strategy-looking field IS the link (and is refused as
 * one), which is the spelling the commands teach.
 */
function splitStrategyField(fields: string[]): {
  links: string[];
  strategy: string;
  stickyLimit: number;
} {
  if (fields.length >= 2) {
    const matched = STRATEGY_FIELD.exec(fields[fields.length - 1]);
    if (matched !== null) {
      return {
        links: fields.slice(0, -1),
        strategy: matched[1].toLowerCase(),
        stickyLimit: matched[2] !== undefined ? Math.min(16, Number(matched[2])) : 1,
      };
    }
  }
  return { links: fields, strategy: 'fallback', stickyLimit: 1 };
}

/**
 * Parse one `/ofm chain add` argument list.
 *
 * `My Chain | ofm-kilo/a | ofm-kilo/b | round-robin:3` — the last field is the
 * strategy when it spells one (`fallback` or `round-robin`, with an optional
 * `:stickyLimit`); everything between the name and that field is a link. A link
 * that is not `provider/model` is refused *here* rather than dropped silently by
 * `normalizeChains`, because a chain quietly missing the link the user typed is
 * worse than being told the spelling is wrong.
 *
 * @param {string} input the text after `chain add`
 * @returns {{name:string, models:string[], strategy:string, stickyLimit:number}|{error:string}}
 */
export function parseChainAdd(input: string) {
  const fields = String(input ?? '')
    .split('|')
    .map((field) => field.trim());
  while (fields.length > 0 && fields[fields.length - 1] === '') fields.pop();
  if (fields.length < 2)
    return {
      error:
        'usage: /ofm chain add <name> | <provider/model> | <provider/model> [| fallback|round-robin[:sticky]]',
    };
  const name = fields[0];
  const { links, strategy, stickyLimit } = splitStrategyField(fields.slice(1));
  if (name === '') return { error: 'the chain needs a name' };
  if (links.length === 0) return { error: 'the chain needs at least one link' };
  const bad = links.find((link) => !LINK_FIELD.test(link));
  if (bad !== undefined) return { error: `"${bad}" is not a provider/model link` };
  if (strategy === 'round-robin' && stickyLimit < 1)
    return { error: 'round-robin needs a sticky window of at least 1 turn' };
  return { name, models: [...new Set(links)], strategy, stickyLimit };
}

export { intersectCapabilities, decideLink, isAdvanceable } from './chains-strategy.ts';
