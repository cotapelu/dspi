import { getBuiltinModels, getBuiltinProviders } from './provider-catalog.ts';
import { normalizeProvider } from './provider.ts';
import { KILO_MODELS } from './custom-providers/kilo-models.generated.js';
import { KILO_PROVIDER_ID, kiloRoutes } from './custom-providers/kilo-config.js';
import { OFM_KILO_MODELS } from './custom-providers/ofm-kilo-models.generated.js';
import { OFM_KILO_PROVIDER_ID, ofmKiloRoutes } from './custom-providers/ofm-kilo-config.js';
import { OFM_OPENCODE_MODELS } from './custom-providers/ofm-opencode-models.js';
import {
  OFM_OPENCODE_PROVIDER_ID,
  ofmOpenencodeRoutes,
} from './custom-providers/ofm-opencode-config.js';
import { NVIDIA_EXTRA_MODELS } from './custom-providers/nvidia-extra.generated.js';
import type { PiAiModelProfile, PiAiProviderProfile } from './custom-providers/types.js';

export { normalizeProvider } from './provider.ts';

/**
 * Routes mounted by our own provider declarations rather than pi-ai's catalog.
 *
 * `ofm-opencode` is a DIRECT-TO-CLOUD route: it is declared as ordinary
 * `llm-pi-ai` configuration (openai-completions) pointing straight at
 * `https://opencode.ai/inference/openai/v1`, so DSH owns tool execution and no
 * local `opencode serve` daemon shim is involved. The free-tier cloud gate is a
 * separate problem; the route carries the fullest client fingerprint it can
 * (see `ofm-opencode-config.ts` + the request-headers hook in `runtime.ts`).
 */
export const CUSTOM_PROVIDERS = [KILO_PROVIDER_ID, OFM_KILO_PROVIDER_ID, OFM_OPENCODE_PROVIDER_ID];

const preferred = [
  'deepseek-official',
  'opencode-go',
  'opencode',
  'openai-codex',
  'kilo',
  'nvidia',
];
export const providers = [
  'deepseek-official',
  ...CUSTOM_PROVIDERS,
  ...getBuiltinProviders().filter((id) => getBuiltinModels(id).length),
].sort((a, b) => {
  const rank = (id: string) => (preferred.includes(id) ? preferred.indexOf(id) : preferred.length);
  return rank(a) - rank(b) || a.localeCompare(b);
});

function nvidiaModels() {
  const builtin = getBuiltinModels('nvidia') as Array<{
    id: string;
    name: string;
    contextWindow: number;
    maxTokens: number;
    input: readonly string[];
  }>;
  return [
    ...builtin.map((m) => ({
      id: m.id,
      name: m.name,
      contextWindow: m.contextWindow,
      maxTokens: m.maxTokens,
      inputModalities: [...m.input],
    })),
    ...NVIDIA_EXTRA_MODELS.map(([id, name, cw, mt, input]) => ({
      id,
      name,
      contextWindow: cw,
      maxTokens: mt,
      inputModalities: [...input],
    })),
  ];
}

export function models(provider: string) {
  if (provider === KILO_PROVIDER_ID) return mapKiloModels(KILO_MODELS);
  if (provider === OFM_KILO_PROVIDER_ID) return mapOfmKiloModels(OFM_KILO_MODELS);
  if (provider === OFM_OPENCODE_PROVIDER_ID) return mapOfmOpenencodeModels(OFM_OPENCODE_MODELS);
  if (provider === 'nvidia') return nvidiaModels();
  return getBuiltinModels(
    (provider === 'deepseek-official' ? 'deepseek' : provider) as Parameters<
      typeof getBuiltinModels
    >[0]
  );
}

function mapKiloModels(models: typeof KILO_MODELS) {
  return models.map((model) => ({
    id: model.id,
    name: model.name,
    contextWindow: model.contextWindow,
    maxTokens: model.maxTokens,
    inputModalities: [...model.input],
  }));
}

function mapOfmKiloModels(models: typeof OFM_KILO_MODELS) {
  return models.map((model) => ({
    id: model.id,
    name: model.name,
    contextWindow: model.contextWindow,
    maxTokens: model.maxTokens,
    inputModalities: model.vision ? ['text', 'image'] : ['text'],
  }));
}

function mapOfmOpenencodeModels(models: typeof OFM_OPENCODE_MODELS) {
  return models.map((model) => ({
    id: model.id,
    name: model.name,
    contextWindow: model.contextWindow,
    maxTokens: model.maxTokens,
    inputModalities: model.vision ? ['text', 'image'] : ['text'],
  }));
}

// Declaring maxTokens in a profile entry makes it BOTH the model's output
// capability and the per-request default (PiAiModelProfile docs), and
// compaction-basic reserves that default (reservedCompletionTokens =
// header.config.maxTokens ?? defaultMaxTokens ?? 0). Catalog entries whose
// maxTokens fills the whole window (nemotron-lightning, minimax, step-5: 262144/262144)
// would then reserve everything and leave no message budget. So only declare
// maxTokens when it strictly undersubscribes the window; otherwise omit it and
// let the materialized model keep the installed catalog's capability.
function outputCap(
  contextWindow: number,
  maxTokens: number
): { maxTokens: number } | Record<string, never> {
  return maxTokens > 0 && maxTokens < contextWindow ? { maxTokens } : {};
}

// Build the combined nvidia model list (built-in 13 + fetched extras) as
// declared profiles. `apiKeyEnv` is deliberately omitted from the route (see
// nvidiaRoute): a declared credential reference is resolved only through
// ctx.credentials and asks for a key, while omission keeps the installed
// pi-ai provider's own ambient auth (NVIDIA_API_KEY).
function nvidiaProfiles(): PiAiModelProfile[] {
  const builtin = getBuiltinModels('nvidia') as Array<{
    id: string;
    name: string;
    contextWindow: number;
    maxTokens: number;
    input: readonly string[];
  }>;

  return [
    ...builtin.map((m) => ({
      id: m.id,
      name: m.name,
      contextWindow: m.contextWindow,
      ...outputCap(m.contextWindow, m.maxTokens),
      input: [...m.input] as unknown as ('text' | 'image')[],
      reasoningEfforts: { low: 'low', medium: 'medium', high: 'high' } as const,
    })),
    ...NVIDIA_EXTRA_MODELS.map(([id, name, cw, mt, input, reasoning]) => ({
      id,
      name,
      contextWindow: cw,
      ...outputCap(cw, mt),
      input: input as unknown as ('text' | 'image')[],
      reasoningEfforts: reasoning
        ? ({ low: 'low', medium: 'medium', high: 'high' } as const)
        : (false as const),
    })),
  ];
}

// Overwrite the built-in nvidia route only to EXTEND its model list
// (built-in 13 + fetched extras). `apiKeyEnv` is deliberately omitted: a
// declared credential reference is resolved only through ctx.credentials and
// asks for a key, while omission keeps the installed pi-ai provider's own
// ambient auth (the NVIDIA_API_KEY env var) — the key already in use keeps
// working untouched.
function nvidiaRoute(): PiAiProviderProfile {
  return {
    displayName: 'NVIDIA',
    // Route-wide default reasoning level: every NVIDIA model starts at `high`
    // instead of the provider's own (often absent) default.
    reasoning: 'high',
    models: nvidiaProfiles(),
  };
}

export function providerPatch() {
  // Custom-provider routes are declared in `custom-providers/` and handed to
  // `llm-pi-ai` as configuration, exactly like the built-in pi-ai catalog
  // routes. A shallow merge would drop one set, so the two tables union by key.
  const builtin = Object.fromEntries(
    providers
      .filter(
        (id) => id !== 'deepseek-official' && id !== 'nvidia' && !CUSTOM_PROVIDERS.includes(id)
      )
      .map((id) => [id, {}])
  );

  return [
    {
      id: 'llm-pi-ai',
      config: {
        providers: {
          ...builtin,
          nvidia: nvidiaRoute(),
          ...kiloRoutes(),
          ...ofmKiloRoutes(),
          ...ofmOpenencodeRoutes(),
        },
      },
    },
  ];
}

export function validateRoute(provider: string, model: string, customPatches: string[] = []) {
  provider = normalizeProvider(provider);
  if (!providers.includes(provider) && !customPatches.length) {
    throw new Error(`Unknown provider: ${provider}. Use --list or configure a route with --patch.`);
  }
  if (!model?.trim()) throw new Error('A model ID is required. Use --list to see the catalog.');
  // Exact model validation belongs to dsh: a user --patch can add models newer
  // than this catalog, so we only require a non-empty model id here.
  return { provider, model };
}
