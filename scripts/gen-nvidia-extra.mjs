import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const URL = 'https://integrate.api.nvidia.com/v1/models';
const OUT = resolve('src/runtime/custom-providers/nvidia-extra.ts');

function displayName(id) {
  const tail = id.split('/').pop() ?? id;
  return tail
    .split(/[-_]/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

async function main() {
  const res = await fetch(URL);
  if (!res.ok) throw new Error(`NVIDIA models fetch failed: ${res.status} ${res.statusText}`);

  const data = await res.json();
  const rows = data.data ?? [];
  if (!Array.isArray(rows)) throw new Error("NVIDIA response 'data' is not an array");

  const { getBuiltinModels } = await import('@earendil-works/pi-ai/providers/all');
  const builtinIds = new Set(getBuiltinModels('nvidia').map((m) => m.id));

  const extra = [];

  for (const r of rows) {
    const id = r.id ?? '';
    if (!id || builtinIds.has(id)) continue;

    const contextWindow = Number(r.context_window ?? 0) || 1_000_000;
    const maxTokens = Number(r.context_window ?? 65536);
    const input = r.model_type === 'vlm' ? ['text', 'image'] : ['text'];
    const reasoning = r.supports_thinking === true;

    extra.push([id, displayName(id), contextWindow, maxTokens, input, reasoning]);
  }

  extra.sort((a, b) => a[0].localeCompare(b[0]));

  const lines = [
    '/**',
    ' * NVIDIA extra models — AUTO-GENERATED from https://integrate.api.nvidia.com/v1/models',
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
  console.log(`wrote ${extra.length} extra NVIDIA models to ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
