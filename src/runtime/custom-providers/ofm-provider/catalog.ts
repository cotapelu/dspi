/**
 * Live catalogs for the two keyless lanes, plus the measured fallback both
 * degrade to. Model rows are transcribed into pi's `ProviderChatModelConfig`
 * shape. Two facts govern the numbers here, both ported from the dsh plugin's
 * own probes (src/catalog.js) and re-checked against the live upstream:
 *
 *   1. the listing's `limit` is a **floor** — the same upstream accepted ~1M-token
 *      prompts on `deepseek-v4.1-flash-free` and `glm-5.3-flash-free`, so the
 *      per-id table below wins over the listing wherever they disagree;
 *   2. the gateway **validates** `reasoning_effort` against the model's declared
 *      menu (an undeclared value answers 400), so a model that declares no menu
 *      gets no picker either — pi is never handed a value the wire would refuse.
 *
 * @module pi-extension/catalog.js
 */
import { gatewayHeaders, sessionFor } from './fingerprint.js';
import { withRetry } from '../../../utils/resilience.js';
import {
  effortMap,
  STATIC_OPENECODE_MODELS,
  STATIC_KILO_MODELS,
  staticUpstreamIds,
  staticOpencodeModels,
  staticKiloModels,
  upstreamIdMap,
} from './catalog-static.js';

export {
  STATIC_OPENECODE_MODELS,
  STATIC_KILO_MODELS,
  staticUpstreamIds,
  staticOpencodeModels,
  staticKiloModels,
  upstreamIdMap,
  effortMap,
};

export const OPENECODE_BASE = (process.env.OFM_OPENECODE_BASE ?? 'https://opencode.ai').replace(
  /\/+$/,
  ''
);
export const OPENECODE_LISTING = `${OPENECODE_BASE}/inference/v1/models`;
/** The chat base the free lane's rows declare in their own `api` block. */
export const OPENECODE_CHAT_BASE = (
  process.env.OFM_OPENECODE_CHAT_BASE ?? 'https://opencode.ai/inference/openai/v1'
).replace(/\/+$/, '');

export const KILO_BASE = (process.env.OFM_KILO_BASE ?? 'https://api.kilo.ai/api/gateway').replace(
  /\/+$/,
  ''
);
export const KILO_LISTING = `${KILO_BASE}/models`;

const LISTING_TIMEOUT_MS = 20000;

/**
 * Per-id overrides for the free ids this lane serves today, where the listing
 * would mis-state the model. Capacities are the **served** ones (the listing
 * publishes a floor); `efforts` is the model's declared `reasoning_options`
 * menu, and only that menu is offered — the gateway validates the field.
 */
const FREE_ID_OVERRIDES = {
  'pulse-alpha-free': {
    vision: true,
    contextWindow: 1048576,
    maxOutput: 131072,
    efforts: ['low', 'high', 'max'],
  },
  'deepseek-v4.1-flash-free': {
    vision: true,
    contextWindow: 1048576,
    maxOutput: 384000,
    efforts: ['disabled', 'low', 'high', 'max'],
  },
  'glm-5.3-flash-free': {
    vision: true,
    contextWindow: 1048576,
    maxOutput: 131072,
    efforts: ['low', 'high', 'max'],
  },
  'nemotron-3.5-super-vl-free': {
    vision: true,
    contextWindow: 1048576,
    maxOutput: 131072,
    efforts: ['disabled', 'minimal', 'low', 'medium', 'high', 'xhigh'],
  },
  'space-bunny-free': {
    vision: true,
    contextWindow: 1048576,
    maxOutput: 524288,
    efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
  },
  'longcat-2.5-preview-free': {
    vision: false,
    contextWindow: 1048576,
    maxOutput: 131072,
  },
  'big-pickle': {
    vision: true,
    contextWindow: 262144,
    maxOutput: 131072,
  },
};

/** Family-wide fallbacks, consulted when no per-id override exists. */
const FREE_CAPABILITIES = [
  { match: /^mimo.*v2\.6/, vision: true, contextWindow: 1048576, maxOutput: 131072 },
  { match: /^mimo.*v2\.5/, vision: true, contextWindow: 1048576, maxOutput: 131072 },
  { match: /^mimo/, vision: true, contextWindow: 262144, maxOutput: 131072 },
  { match: /^muse.?spark/, vision: true, contextWindow: 1048576, maxOutput: 131072 },
  { match: /^nemotron/, vision: false, contextWindow: 128000, maxOutput: 32768 },
  { match: /^ling/, vision: false, contextWindow: 128000, maxOutput: 32768 },
  { match: /^space.?bunny/, vision: true, contextWindow: 262144, maxOutput: 65536 },
  { match: /^union/, vision: false, contextWindow: 262144, maxOutput: 131072 },
  { match: /^deepseek/, vision: false, contextWindow: 128000, maxOutput: 64000 },
  { match: /^jev/, vision: false, contextWindow: 32768, maxOutput: 4096 },
];

/** Ids the free lane serves without a `-free` suffix in their id. */
const ALWAYS_FREE = new Set(['union-alpha', 'space-bunny-free', 'big-pickle']);

/** The Kilo families that answer HTTP 400 to an off request. */
const KILO_REASONING_MANDATORY = [/^stepfun\//, /^liquid\//, /^thinkingmachines\//];
/** The two auto-routers accept the parameter and think anyway. */
const KILO_NO_DISABLE_IDS = new Set(['kilo-auto/free', 'openrouter/free']);

/**
 * One pi level's wire value against a declared menu: the level itself, the
 * sibling it rides (`xhigh`↔`max`), or `null` when the upstream declares
 * neither — pi's clamp drops a null level instead of sending a 400.
 */
/**
 * Kilo's menu: the gateway speaks OpenRouter's `reasoning` object, where the off
 * rung is `{enabled:false}` rather than an absent field. The sentinel `'off'`
 * is what rides `reasoning_effort` on pi's wire, and `kilo.js` translates it —
 * pi itself needs a value, not an absence.
 */
export function kiloEffortMap(row: any) {
  const params = new Set(Array.isArray(row?.supported_parameters) ? row.supported_parameters : []);
  const id = String(row?.id ?? '');
  if (!params.has('reasoning')) return undefined;
  const canDisable =
    !KILO_REASONING_MANDATORY.some((pattern) => pattern.test(id)) && !KILO_NO_DISABLE_IDS.has(id);
  return {
    off: canDisable ? 'off' : null,
    minimal: null,
    low: 'low',
    medium: 'medium',
    high: 'high',
    xhigh: null,
    max: null,
  };
}

/** `/` and `:` are pi's provider separator and nothing else; ids stay wire-safe. */
export function safeId(id: string) {
  return String(id).replace(/[:/]/g, '-');
}

/** Parse a listing payload, or fail loudly with the head of the body. */
function parseListingPayload(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`listing was not JSON: ${text.slice(0, 200)}`);
  }
}

/** Fuse the caller's signal with this fetch's own deadline. */
function fusedSignal(caller: AbortSignal | undefined, controller: AbortController): AbortSignal {
  return caller ? AbortSignal.any([caller, controller.signal]) : controller.signal;
}

/** A non-2xx listing is a failure carrying the head of the body. */
function assertListingOk(response: Response, text: string): void {
  if (!response.ok)
    throw new Error(`listing answered HTTP ${response.status}: ${text.slice(0, 200)}`);
}

/**
 * One listing fetch under its own deadline. The deadline is a real abort
 * rather than a wrapper that only stops waiting: it is combined into the
 * signal the fetch receives, so an overrunning listing is cancelled and the
 * retry starts from a clean slate. Cleared in `finally`, because a throw on
 * any path below would otherwise leave a timer armed for the full 20s.
 */
async function fetchListingResponse(
  url: string,
  headers: Record<string, string>,
  signal: AbortSignal | undefined
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), LISTING_TIMEOUT_MS);
  try {
    const init: RequestInit = {
      headers,
      redirect: 'error',
      signal: fusedSignal(signal, controller),
    };
    return await fetch(url, init);
  } finally {
    clearTimeout(timeoutId);
  }
}

/** Read one listing response into its payload, or fail with the cause. */
async function fetchListingOnce(
  url: string,
  headers: Record<string, string>,
  signal: AbortSignal | undefined
): Promise<any> {
  const response = await fetchListingResponse(url, headers, signal);
  const text = await response.text();
  const payload = parseListingPayload(text);
  assertListingOk(response, text);
  return payload;
}

async function getJson(
  url: string,
  { headers = {}, signal }: { headers?: Record<string, string>; signal?: AbortSignal } = {}
) {
  return withRetry(() => fetchListingOnce(url, headers, signal), {
    maxAttempts: 3,
    baseDelayMs: 1000,
    maxDelayMs: 10000,
  });
}

/** Fetch the OpenCode free lane's listing, wearing the client fingerprint. */
export function fetchOpencodeListing(signal?: AbortSignal) {
  return getJson(OPENECODE_LISTING, {
    headers: gatewayHeaders({ session: sessionFor('listing'), accept: 'application/json' }),
    signal,
  });
}

/** Fetch Kilo's public listing. No credential at all: the free pool is anonymous. */
export function fetchKiloListing(signal?: AbortSignal) {
  return getJson(KILO_LISTING, { headers: { accept: 'application/json' }, signal });
}

/** Is this id on the keyless pool? The listing mixes paid and free ids. */
export function isOpencodeFreeId(id: string) {
  const base = String(id);
  return ALWAYS_FREE.has(base) || /(^|[-_])free($|[-_.])/.test(base);
}

/** The free-lane capabilities for one base id: per-id override, family, default. */
function freeCapabilitiesFor(base: string) {
  const override = (FREE_ID_OVERRIDES as any)[base];
  if (override !== undefined) return override;
  for (const entry of FREE_CAPABILITIES) {
    if (entry.match.test(base)) {
      // A `-vl` segment is the vendor's own vision-language marker.
      if (entry.vision !== true && /(?:^|[-_])vl(?:$|[-_.])/i.test(base))
        return { ...entry, vision: true };
      return entry;
    }
  }
  return { vision: false, contextWindow: 131072, maxOutput: 32768 };
}

/** The row's display name, or its id when the listing has none. */
function modelName(row: any): string {
  return typeof row.name === 'string' && row.name ? row.name : row.id;
}

/**
 * The chat-completions block of a servable row, or `undefined` when the row
 * must be skipped: not a free id (see {@link isOpencodeFreeId}) or served on
 * another wire (`muse-spark` on `/responses`, `union-alpha` on `/messages`, or
 * an Anthropic/Google `base_url`). This extension speaks one wire, and an id
 * on the wrong one fails every turn.
 */
function servableChatApi(row: any): any {
  if (!row || typeof row.id !== 'string' || !isOpencodeFreeId(row.id)) return undefined;
  const chat = (row.api ?? {})['chat-completions'];
  return chat === undefined || chat === null ? undefined : chat;
}

/** The row's declared effort menu when it is a non-empty array, else none. */
function declaredEfforts(caps: any, row: any): string[] | undefined {
  const declared = Array.isArray(caps.efforts) ? caps.efforts : row.capabilities?.reasoning?.effort;
  return Array.isArray(declared) && declared.length > 0 ? declared : undefined;
}

/** The served capacities: override wins, family next, conservative default. */
function opencodeCapabilities(
  row: any,
  caps: any
): {
  vision: boolean;
  contextWindow: number;
  maxTokens: number;
} {
  const limit = row.limit ?? {};
  const vision =
    caps.vision === true ||
    (row.modalities?.input ?? []).some((m: string) => String(m).startsWith('image/'));
  return {
    vision,
    contextWindow: caps.contextWindow ?? limit.context ?? 200000,
    maxTokens: caps.maxOutput ?? limit.output ?? 32000,
  };
}

/**
 * One OpenCode listing row -> pi chat model config, `null` when the row is not
 * a servable chat model.
 */
export function opencodeModel(row: any) {
  const chat = servableChatApi(row);
  if (chat === undefined) return null;
  const caps = freeCapabilitiesFor(row.id);
  const efforts = declaredEfforts(caps, row);
  const { vision, contextWindow, maxTokens } = opencodeCapabilities(row, caps);
  const model: any = {
    id: safeId(row.id),
    name: modelName(row),
    reasoning: efforts !== undefined,
    input: vision ? ['text', 'image'] : ['text'],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow,
    maxTokens,
  };
  if (efforts !== undefined) model.thinkingLevelMap = effortMap(efforts);
  if (typeof chat.base_url === 'string' && chat.base_url) model.baseUrl = chat.base_url;
  return model;
}

/** Only a free row with a real id becomes a model. */
function kiloRowIsFree(row: any): boolean {
  return !!row && row.isFree === true && typeof row.id === 'string' && row.id.trim() !== '';
}

/** One Kilo listing row -> pi chat model config, `null` when the row is not free. */
export function kiloModel(row: any) {
  if (!kiloRowIsFree(row)) return null;
  const map = kiloEffortMap(row);
  const vision = (row.architecture?.input_modalities ?? []).includes('image');
  const model: any = {
    id: safeId(row.id),
    name: modelName(row),
    reasoning: map !== undefined,
    input: vision ? ['text', 'image'] : ['text'],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: row.context_length ?? 200000,
    maxTokens: row.top_provider?.max_completion_tokens ?? 32000,
    // The gateway is OpenAI-shaped but rejects the fields a strict OpenAI
    // endpoint accepts: `store` is in no listing row's parameters, and most free
    // rows only take `max_tokens`.
    compat: { supportsStore: false, maxTokensField: 'max_tokens' },
  };
  if (map !== undefined) model.thinkingLevelMap = map;
  return model;
}

/**
 * The Kilo roster and its wire-id map, as one piece of state a refresh may
 * replace but must never *unlearn*.
 *
 * pi refreshes a provider behind a generation-scoped AbortController and aborts
 * the previous refresh when a new one begins; measured on ordinary runs, that
 * abort can land *after* a successful fetch. A refresh that delivers no roster
 * is therefore routine, not a failure — and treating it as one is how a turn
 * ends up carrying pi's safe id (`reflection-beam-free`) where the gateway
 * routes `reflection/beam-free`, so a lane that is up answers
 * "model not found".
 *
 * So: the map is seeded from the offline snapshot and only ever grows, every id
 * the extension can dispatch has an upstream spelling even before the first
 * listing answers, and a refresh that learned nothing keeps both the last live
 * roster and everything already learned.
 */
/**
 * Fold one answered listing into the wire-id map. An empty free slice is
 * authoritative — the gateway saying it serves nothing free right now — and
 * answers `null` so the caller degrades instead of resurrecting a roster the
 * upstream just withdrew.
 */
function acceptKiloListing(rows: any[], wireIds: Map<string, string>): any[] | null {
  const models = rows.map(kiloModel).filter(Boolean);
  if (models.length === 0) return null;
  for (const [id, wire] of upstreamIdMap(rows, kiloModel)) wireIds.set(id, wire);
  return models;
}

/**
 * The Kilo roster: `models` registers the last live roster else the offline
 * snapshot, `wireId` maps a registered id to its upstream spelling on every
 * path, `accept` folds an answered listing (an empty free slice degrades — see
 * {@link acceptKiloListing}), and `degrade` keeps the last live roster when a
 * refresh delivered nothing (aborted, timed out, or refused).
 */
export function createKiloRoster() {
  let live: any = null;
  const wireIds = new Map(staticUpstreamIds());
  return {
    models: () => live ?? staticKiloModels(),
    wireId: (id: string) => wireIds.get(id) ?? id,
    accept: (rows: any[]) => {
      const models = acceptKiloListing(rows, wireIds);
      live = models;
      return models ?? staticKiloModels();
    },
    degrade: () => live ?? staticKiloModels(),
  };
}
