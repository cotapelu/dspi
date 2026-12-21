import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The running package version, read once from the manifest that ships next to
 * the bundle. The lookup walks up from this file so it works both from source
 * (`src/utils/`) and from the bundled entry (`dist/cli.mjs`), wherever the
 * package.json actually lives. Falls back to "dev" when no manifest is found,
 * so the header still renders.
 */
let cached: string | undefined;

export function packageVersion(): string {
  if (cached !== undefined) return cached;
  cached = findDspiVersion() ?? 'dev';
  return cached;
}

function findDspiVersion(): string | undefined {
  try {
    let dir = dirname(fileURLToPath(import.meta.url));
    for (let depth = 0; depth < 6; depth++) {
      const version = readVersionAt(dir);
      if (version !== undefined) return version;
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  } catch {}
  return undefined;
}

function readVersionAt(dir: string): string | undefined {
  try {
    const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
      name?: string;
      version?: unknown;
    };
    if (manifest.name === 'dspi' && typeof manifest.version === 'string') {
      return manifest.version;
    }
  } catch {}
  return undefined;
}
