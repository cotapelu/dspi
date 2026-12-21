/** One row in a provider model roster. */
interface RosterEntry {
  id: string;
  name: string;
  baseUrl?: string;
  reasoning?: unknown;
  input?: unknown;
  cost?: unknown;
  contextWindow?: unknown;
  maxTokens?: unknown;
  [key: string]: unknown;
}

/**
 * Merge build-time roster with live fetch rows.
 *
 * Ported from `src/providers/kilo-provider.ts` (mergeRosters).
 * Adds new ids, updates existing ones, never drops models already known.
 */
export function mergeRosters(base: RosterEntry[], live: RosterEntry[]): RosterEntry[] {
  const merged = base.map((m) => ({ ...m }));
  const byId = new Map(merged.map((m) => [m.id, m]));
  applyLiveRosters(merged, byId, live);
  return merged;
}

function applyLiveRosters(
  merged: RosterEntry[],
  byId: Map<string, RosterEntry>,
  live: RosterEntry[]
): void {
  for (const lm of live) {
    const existing = byId.get(lm.id);
    if (existing) {
      Object.assign(existing, {
        name: lm.name,
        baseUrl: lm.baseUrl || existing.baseUrl,
        reasoning: lm.reasoning,
        input: lm.input,
        cost: lm.cost,
        contextWindow: lm.contextWindow,
        maxTokens: lm.maxTokens,
      });
    } else {
      merged.push({ ...lm });
      byId.set(lm.id, merged[merged.length - 1]);
    }
  }
}

/**
 * Convert a per-token pricing string (e.g. "0.000004") into a per-1M figure.
 * Ported from `src/providers/kilo-provider.ts` (perMillion).
 */
export function perMillion(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return n * 1_000_000;
}
