import { perMillion } from './merge-rosters.js';

interface KiloModel {
  id: string;
  name: string;
  baseUrl: string;
  api: string;
  reasoning: boolean;
  input: string[];
  cost: { input: number; output: number; cacheRead: number; cacheWrite: number };
  contextWindow: number;
  maxTokens: number;
}

/**
 * Map one Kilo gateway listing row onto pi's model config.
 * Ported from src/providers/kilo-provider.ts (kiloRowToModel).
 * Paid rows only (free rows belong to ofm-kilo).
 */
export function kiloRowToModel(row: Record<string, unknown>): null | KiloModel {
  if (!row || typeof row.id !== 'string' || row.id.trim() === '') return null;
  if (row.isFree === true) return null;
  return buildKiloModel(row);
}

function buildKiloModel(row: Record<string, unknown>): KiloModel {
  const id = row.id as string;
  const arch = (row.architecture as Record<string, unknown> | undefined) ?? {};
  const inputMods: string[] = Array.isArray(arch.input_modalities)
    ? (arch.input_modalities as string[])
    : [];
  const vision = inputMods.includes('image');
  const supported = row.supported_parameters;
  const params: string[] = Array.isArray(supported) ? (supported as string[]) : [];
  const reasoning = params.includes('reasoning') || params.includes('reasoning_effort');

  const top = (row.top_provider as Record<string, unknown> | undefined) ?? {};
  const pricing = (row.pricing as Record<string, unknown> | undefined) ?? {};
  const name = typeof row.name === 'string' && row.name ? row.name : id;

  return {
    id,
    name,
    baseUrl: 'https://api.kilo.ai/api/gateway',
    api: 'openai-completions',
    reasoning,
    input: vision ? ['text', 'image'] : ['text'],
    cost: {
      input: perMillion(pricing.prompt),
      output: perMillion(pricing.completion),
      cacheRead: perMillion(pricing.input_cache_read),
      cacheWrite: perMillion(pricing.input_cache_write),
    },
    contextWindow:
      (row as { context_length?: number }).context_length ??
      (top as { context_length?: number }).context_length ??
      4096,
    maxTokens:
      (top as { max_completion_tokens?: number }).max_completion_tokens ??
      (top as { max_tokens?: number }).max_tokens ??
      4096,
  };
}
