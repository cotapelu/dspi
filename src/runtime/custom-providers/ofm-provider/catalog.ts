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
import { withRetry } from '../../../utils/resilience.js';
import {
  effortMap,
  STATIC_KILO_MODELS,
  staticUpstreamIds,
  staticKiloModels,
  upstreamIdMap,
} from './catalog-static.js';

export { STATIC_KILO_MODELS, staticUpstreamIds, staticKiloModels, upstreamIdMap, effortMap };

export const KILO_BASE = (process.env.OFM_KILO_BASE ?? 'https://api.kilo.ai/api/gateway').replace(
  /\/+$/,
  ''
);
export const KILO_LISTING = `${KILO_BASE}/models`;

const LISTING_TIMEOUT_MS = 20000;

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

/** Fetch Kilo's public listing. No credential at all: the free pool is anonymous. */
export function fetchKiloListing(signal?: AbortSignal) {
  return getJson(KILO_LISTING, { headers: { accept: 'application/json' }, signal });
}

/** The row's display name, or its id when the listing has none. */
function modelName(row: any): string {
  return typeof row.name === 'string' && row.name ? row.name : row.id;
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
