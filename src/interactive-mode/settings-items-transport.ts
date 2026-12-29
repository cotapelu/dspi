import type { SettingRow } from './settings-items-types.ts';

/** Transport settings rows. */
export function TransportRows(): SettingRow[] {
  return [
    // ── Transport ──
    [
      'transport',
      'Transport',
      'Stored only — transport is chosen by the provider runtime',
      'transport',
      'info',
    ],
    [
      'sessionShareDestination',
      'Session share destination',
      'Stored only — share target is not configurable yet',
      'transport',
      'info',
    ],
    [
      'httpIdleTimeoutMs',
      'HTTP idle timeout (ms)',
      'Stored only — owned by the HTTP transport',
      'transport',
      'info',
    ],
    [
      'cacheWarmingMode',
      'Cache warming mode',
      'Stored only — cache warming is provider-managed',
      'transport',
      'info',
    ],
  ];
}
