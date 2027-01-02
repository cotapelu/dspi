import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import type { Route } from './contract.ts';

export type SavedRoute = Route & { effort?: string };

export function preferencesPath(home?: string) {
  return join(
    resolve(home ?? process.env['DSH_HOME'] ?? join(homedir(), '.dsh')),
    'dspi-model.json'
  );
}
export async function loadModel(path: string): Promise<SavedRoute | undefined> {
  try {
    const raw = JSON.parse(await readFile(path, 'utf8'));
    if (!isValidSavedRoute(raw)) return undefined;
    if (!(await providerIsKnown(raw['provider']))) return undefined;
    return buildSavedRoute(raw);
  } catch (error) {
    if (!(error instanceof SyntaxError) && (error as NodeJS.ErrnoException).code !== 'ENOENT')
      throw error;
  }
  return undefined;
}

async function providerIsKnown(provider: string): Promise<boolean> {
  try {
    const catalog = await import('./catalog.ts');
    const normalized = catalog.normalizeProvider(provider);
    return catalog.providers.includes(provider) || catalog.providers.includes(normalized);
  } catch {
    return true;
  }
}

function buildSavedRoute(raw: SavedRoute): SavedRoute {
  return {
    provider: raw['provider'],
    model: raw['model'],
    ...(typeof raw['effort'] === 'string' && raw['effort'].trim() ? { effort: raw['effort'] } : {}),
  };
}
function isValidSavedRoute(value: unknown): value is SavedRoute {
  const route = value as SavedRoute;
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    typeof route.provider === 'string' &&
    !!route.provider.trim() &&
    typeof route.model === 'string' &&
    !!route.model.trim()
  );
}

export async function saveModel(path: string, route: SavedRoute) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = path + '.' + process.pid + '.tmp';
  const value = {
    provider: route.provider,
    model: route.model,
    ...(route.effort ? { effort: route.effort } : {}),
  };
  await writeFile(temporary, JSON.stringify(value) + '\n', { mode: 0o600 });
  await rename(temporary, path);
}
