import { describe, it, expect, beforeEach } from 'vitest';
import {
  getLiveness,
  getReadiness,
  getComponentHealth,
  setVersion,
  setRuntime,
} from '../src/utils/health.js';

describe('health', () => {
  beforeEach(() => {
    setVersion('test-version');
    setRuntime(undefined as any);
  });

  it('returns healthy liveness', () => {
    const health = getLiveness();
    expect(health.status).toBe('healthy');
    expect(health.version).toBe('test-version');
    expect(health.uptimeMs).toBeGreaterThanOrEqual(0);
    expect(health.checks.process.status).toBe('healthy');
    expect(new Date(health.timestamp)).toBeInstanceOf(Date);
  });

  it('returns readiness with degraded status when no runtime', async () => {
    const health = await getReadiness();
    expect(health.status).toBe('degraded');
    expect(health.checks.dshRuntime.status).toBe('degraded');
    expect(health.checks.filesystem.status).toBe('healthy');
  });

  it('returns component health for known components', async () => {
    const dbHealth = await getComponentHealth('db');
    expect(dbHealth.status).toBe('healthy');

    const cacheHealth = await getComponentHealth('cache');
    expect(cacheHealth.status).toBe('healthy');

    const unknownHealth = await getComponentHealth('unknown');
    expect(unknownHealth.status).toBe('unhealthy');
  });

  it('setVersion updates version in health checks', () => {
    setVersion('v1.2.3');
    const health = getLiveness();
    expect(health.version).toBe('v1.2.3');
  });
});
