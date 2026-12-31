import { writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { resolve } from 'node:path';

const NVIDIA_URL = 'https://integrate.api.nvidia.com/v1/models';
const MODELS_DEV_URL = 'https://models.dev/models.json';
const OUT = resolve('src/runtime/custom-providers/nvidia-extra.generated.ts');

// Default values when upstream data is missing.
const DEFAULT_CONTEXT = 1_000_000;
const DEFAULT_OUTPUT = 65_536;

// Yêu cầu: tất cả model NVIDIA extra đều reasoning = high.
const REASONING_HIGH = true;

function displayName(id) {
  const tail = id.split('/').pop() ?? id;
  return tail
    .split(/[-_]/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`fetch ${url} failed: ${res.status} ${res.statusText}`);
  return res.json();
}

async function main() {
  // Link 1: danh sách 33 model NVIDIA (chính)
  const nvidiaData = await fetchJson(NVIDIA_URL);
  const rows = nvidiaData.data ?? [];
  if (!Array.isArray(rows)) throw new Error("NVIDIA response 'data' is not an array");
  const nvidiaIds = rows.map((r) => r.id).filter(Boolean);

  // Link 2: tra cứu thông số chi tiết (context, output)
  let modelsDevIndex = {};
  try {
    const modelsDev = await fetchJson(MODELS_DEV_URL);
    for (const [id, model] of Object.entries(modelsDev)) {
      modelsDevIndex[id] = model;
    }
  } catch (e) {
    console.warn('Warning: could not fetch models.dev, using defaults:', e.message);
  }

  const { getBuiltinModels } = await import('@earendil-works/pi-ai/providers/all');
  const builtinIds = new Set(getBuiltinModels('nvidia').map((m) => m.id));

  const extra = [];
  let fromDev = 0;
  let fromDefault = 0;

  for (const id of nvidiaIds) {
    if (!id || builtinIds.has(id)) continue;

    const dev = modelsDevIndex[id];
    let contextWindow, maxTokens, input;

    if (dev && dev.limit) {
      contextWindow = dev.limit.context ?? DEFAULT_CONTEXT;
      maxTokens = dev.limit.output ?? DEFAULT_OUTPUT;
      const modalities = dev.modalities?.input ?? [];
      input =
        modalities.includes('image') || modalities.includes('video') ? ['text', 'image'] : ['text'];
      fromDev++;
    } else {
      contextWindow = DEFAULT_CONTEXT;
      maxTokens = DEFAULT_OUTPUT;
      input = ['text'];
      fromDefault++;
    }

    // Ép reasoning = high cho tất cả model NVIDIA extra.
    extra.push([id, displayName(id), contextWindow, maxTokens, input, REASONING_HIGH]);
  }

  extra.sort((a, b) => a[0].localeCompare(b[0]));

  const lines = [
    '/**',
    ' * NVIDIA extra models — AUTO-GENERATED from https://integrate.api.nvidia.com/v1/models',
    ' * supplemented by https://models.dev/models.json',
    ' * Run: npm run gen:nvidia-extra',
    ' *',
    ' * DO NOT EDIT BY HAND — your changes will be overwritten.',
    ' */',
    '',
    "export const NVIDIA_EXTRA_MODELS: readonly [string, string, number, number, readonly ('text' | 'image')[], boolean][] = [",
  ];

  for (const [id, name, cw, mt, input, reasoning] of extra) {
    lines.push(
      `  ['${id}', '${name}', ${cw}, ${mt}, [${input.map((i) => `'${i}'`).join(', ')}], ${reasoning}],`
    );
  }

  lines.push('];', '');

  writeFileSync(OUT, lines.join('\n'));
  execSync(`vp fmt --write ${OUT}`, { stdio: 'inherit' });
  console.log(`wrote ${extra.length} extra NVIDIA models to ${OUT}`);
  console.log(`  from models.dev: ${fromDev}`);
  console.log(`  from defaults:   ${fromDefault}`);
  console.log(`  all reasoning = high: true`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
