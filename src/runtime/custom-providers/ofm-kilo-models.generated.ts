/**
 * OFM Kilo Free Models
 *
 * Auto-generated from the live Kilo gateway free pool at build time.
 * Run: npm run gen-custom-kilo-models
 *
 * DO NOT EDIT BY HAND — your changes will be overwritten.
 */

export interface OfmKiloModelConfig {
  id: string;
  name: string;
  reasoning: boolean;
  canDisable: boolean;
  vision: boolean;
  contextWindow: number;
  maxTokens: number;
}
export const OFM_KILO_MODELS = [
  {
    id: 'prime-intellect/intellect-4:free',
    name: 'Prime Intellect: INTELLECT-4 (free)',
    reasoning: true,
    canDisable: true,
    vision: false,
    contextWindow: 1048576,
    maxTokens: 131072,
  },
  {
    id: '~recursive/flint-latest:free',
    name: 'Recursive: Flint Latest (free)',
    reasoning: true,
    canDisable: true,
    vision: false,
    contextWindow: 262144,
    maxTokens: 235929,
  },
  {
    id: 'recursive/flint-v1.1:free',
    name: 'Recursive: Flint 1.1 (free)',
    reasoning: true,
    canDisable: true,
    vision: false,
    contextWindow: 262144,
    maxTokens: 235929,
  },
  {
    id: 'scaledown/toolcall:free',
    name: 'ScaleDown: Toolcall (free)',
    reasoning: false,
    canDisable: true,
    vision: false,
    contextWindow: 1000000,
    maxTokens: 900000,
  },
  {
    id: 'liquid/lfm-3-1.7b:free',
    name: 'LiquidAI: LFM3-1.7B (free)',
    reasoning: true,
    canDisable: false,
    vision: false,
    contextWindow: 262144,
    maxTokens: 8192,
  },
  {
    id: 'particle-ai/particle-1:free',
    name: 'Particle AI: Particle-1 (free)',
    reasoning: true,
    canDisable: true,
    vision: true,
    contextWindow: 1048576,
    maxTokens: 943718,
  },
  {
    id: 'nvidia/nemotron-3.5-super-vl:free',
    name: 'NVIDIA: Nemotron 3.5 Super VL (free)',
    reasoning: true,
    canDisable: true,
    vision: true,
    contextWindow: 1000000,
    maxTokens: 131072,
  },
  {
    id: 'nvidia/nemotron-3.5-lightning:free',
    name: 'NVIDIA: Nemotron 3.5 Lightning (free)',
    reasoning: true,
    canDisable: true,
    vision: false,
    contextWindow: 1000000,
    maxTokens: 65000,
  },
  {
    id: 'nvidia/nemotron-3-ultra-550b-a55b:free',
    name: 'NVIDIA: Nemotron 3 Ultra (free)',
    reasoning: true,
    canDisable: true,
    vision: false,
    contextWindow: 1000000,
    maxTokens: 65536,
  },
  {
    id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    name: 'NVIDIA: Nemotron 3 Nano Omni (free)',
    reasoning: true,
    canDisable: true,
    vision: true,
    contextWindow: 256000,
    maxTokens: 65536,
  },
  {
    id: 'reflection/beam-contributor',
    name: 'Reflection: Beam 1.0 Contributor',
    reasoning: true,
    canDisable: true,
    vision: false,
    contextWindow: 1048576,
    maxTokens: 131072,
  },
  {
    id: 'stealth/glyph-cluster',
    name: 'Glyph Cluster',
    reasoning: true,
    canDisable: true,
    vision: false,
    contextWindow: 256000,
    maxTokens: 256000,
  },
];
