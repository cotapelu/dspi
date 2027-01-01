/**
 * The offline model snapshots and the effort-menu mapper, split out of
 * ./catalog.ts. Pure data + mapping: no listing fetch, no network.
 */

/** pi's thinking levels, in the order pi clamps to. */
const PI_LEVELS = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'];

function piLevelValue(set: Set<string>, level: string): string | null {
  if (level === 'xhigh') return set.has('xhigh') ? 'xhigh' : set.has('max') ? 'max' : null;
  if (level === 'max') return set.has('max') ? 'max' : set.has('xhigh') ? 'xhigh' : null;
  return set.has(level) ? level : null;
}

/**
 * Map one declared effort menu onto pi's thinking levels.
 *
 * Every rung is a value the upstream actually declares; a level it does not
 * declare maps to `null` so pi refuses to send it (its clamp drops null levels
 * from the picker instead of emitting a 400). `xhigh` rides `max` when the model
 * declares `max` but not `xhigh`, and `max` falls back to `xhigh` the other way.
 */
export function effortMap(declared: string[]) {
  const set = new Set(declared ?? []);
  const map: Record<string, string | null> = {};
  for (const level of PI_LEVELS) map[level] = piLevelValue(set, level);
  map.off = set.has('none') || set.has('disabled') ? 'none' : null;
  return map;
}

export const STATIC_KILO_MODELS = [
  // `wire` is the upstream's own `vendor/name:free` spelling. The registered id
  // is its safe form, and a turn must carry the wire one — so the fallback path
  // (a listing that fails while chat still works) can rebuild the same map the
  // live listing builds, instead of sending an id Kilo will not route.
  {
    id: 'kilo-auto-free',
    wire: 'kilo-auto/free',
    name: 'Kilo Auto Free (router)',
    contextWindow: 256000,
    maxTokens: 32768,
    canDisable: false,
  },
  {
    id: 'nvidia-nemotron-3.5-super-vl-free',
    wire: 'nvidia/nemotron-3.5-super-vl:free',
    name: 'Nemotron 3.5 Super VL',
    contextWindow: 1000000,
    maxTokens: 131072,
    vision: true,
  },
  {
    id: 'reflection-beam-free',
    wire: 'reflection/beam-free',
    name: 'Beam Free',
    contextWindow: 1048576,
    maxTokens: 131072,
  },
  {
    id: 'stealth-glyph-cluster',
    wire: 'stealth/glyph-cluster',
    name: 'Glyph Cluster',
    contextWindow: 256000,
    maxTokens: 256000,
  },
  {
    id: 'recursive-flint-v1.0-free',
    wire: 'recursive/flint-v1.0:free',
    name: 'Flint v1.0',
    contextWindow: 262144,
    maxTokens: 235929,
  },
  {
    id: 'xingchen-agi-xing4.0-29b-a4b-free',
    wire: 'xingchen-agi/xing4.0-29b-a4b:free',
    name: 'Xing 4.0 29B A4B',
    contextWindow: 262144,
    maxTokens: 235929,
  },
  {
    id: 'dots-studio-dots-3-note-preview-free',
    wire: 'dots-studio/dots-3-note-preview:free',
    name: 'Dots 3 Note Preview',
    contextWindow: 512000,
    maxTokens: 460800,
    vision: true,
  },
  {
    id: 'liquid-lfm-2.5-2.6b-free',
    wire: 'liquid/lfm-2.5-2.6b:free',
    name: 'LFM 2.5 2.6B',
    contextWindow: 65536,
    maxTokens: 8192,
    canDisable: false,
  },
  {
    id: 'nvidia-nemotron-3.5-lightning-free',
    wire: 'nvidia/nemotron-3.5-lightning:free',
    name: 'Nemotron 3.5 Lightning',
    contextWindow: 1000000,
    maxTokens: 65536,
  },
  {
    id: 'cohere-north-mini-code-free',
    wire: 'cohere/north-mini-code:free',
    name: 'North Mini Code',
    contextWindow: 256000,
    maxTokens: 64000,
  },
  {
    id: 'nvidia-nemotron-3.5-content-safety-free',
    wire: 'nvidia/nemotron-3.5-content-safety:free',
    name: 'Nemotron 3.5 Content Safety',
    contextWindow: 128000,
    maxTokens: 8192,
    vision: true,
  },
  {
    id: 'nvidia-nemotron-3-nano-omni-30b-a3b-reasoning-free',
    wire: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    name: 'Nemotron 3 Nano Omni',
    contextWindow: 256000,
    maxTokens: 65536,
    vision: true,
  },
  {
    id: 'openrouter-free',
    wire: 'openrouter/free',
    name: 'OpenRouter Free (router)',
    contextWindow: 200000,
    maxTokens: 32000,
    vision: true,
    canDisable: false,
  },
  {
    id: 'inclusionai-ling-3.1-flash-1019-free',
    wire: 'inclusionai/ling-3.1-flash-1019-free',
    name: 'Ling 3.1 Flash 1019',
    contextWindow: 1000000,
    maxTokens: 262144,
  },
  // 2026-11-02 drift: three ids the free pool started serving. The two
  // `thinkingmachines/` are a mandatory-thinking family (see
  // KILO_REASONING_MANDATORY), so the snapshot marks them canDisable:false and
  // the live path assigns them no off rung either.
  {
    id: 'thinkingmachines-inkling-free',
    wire: 'thinkingmachines/inkling:free',
    name: 'Inkling',
    contextWindow: 1048576,
    maxTokens: 262144,
    vision: true,
    canDisable: false,
  },
  {
    id: 'thinkingmachines-inkling-small-free',
    wire: 'thinkingmachines/inkling-small:free',
    name: 'Inkling Small',
    contextWindow: 1048576,
    maxTokens: 262144,
    vision: true,
    canDisable: false,
  },
  {
    id: 'google-gemma-4-31b-it-free',
    wire: 'google/gemma-4-31b-it:free',
    name: 'Gemma 4 31B IT',
    contextWindow: 262144,
    maxTokens: 32768,
    vision: true,
  },
];

/**
 * `safeId -> wire id` for the offline snapshot, so a turn routed to a snapshot
 * model still carries the upstream's own spelling on the wire. The live listing
 * path builds the same map from `upstreamIdMap`.
 */
export function staticUpstreamIds() {
  const map = new Map();
  for (const row of STATIC_KILO_MODELS) map.set(row.id, row.wire);
  return map;
}

function baseCost() {
  return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
}

/** Kilo's menu with the off rung the auto-routers and mandatory-thinking families lack. */
const KILO_DEFAULT_MAP = {
  off: 'off',
  minimal: null,
  low: 'low',
  medium: 'medium',
  high: 'high',
  xhigh: null,
  max: null,
};

export function staticKiloModels() {
  return STATIC_KILO_MODELS.map((row) => {
    const model: any = {
      id: row.id,
      name: row.name,
      reasoning: true,
      input: row.vision ? ['text', 'image'] : ['text'],
      cost: baseCost(),
      contextWindow: row.contextWindow,
      maxTokens: row.maxTokens,
      compat: { supportsStore: false, maxTokensField: 'max_tokens' },
    };
    if (row.canDisable !== false) model.thinkingLevelMap = { ...KILO_DEFAULT_MAP };
    else model.thinkingLevelMap = { ...KILO_DEFAULT_MAP, off: null };
    return model;
  });
}

/** `safeId -> wire id`, for the lanes whose upstream ids carry `/` and `:`. */
export function upstreamIdMap(rows: any[], mapper: (row: any) => any) {
  const map = new Map();
  for (const row of rows) {
    const model = mapper(row);
    if (model) map.set(model.id, row.id);
  }
  return map;
}
