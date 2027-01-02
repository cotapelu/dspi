import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import type { ServerResponse } from 'node:http';
import type { RuntimeLike } from '../src/utils/health.ts';

const mockListen = vi.fn((_port: number, _host: string, cb: () => void) => cb());
const mockClose = vi.fn((cb: () => void) => cb());
const mockOn = vi.fn();

vi.mock('node:http', () => ({
  createServer: vi.fn(() => ({ listen: mockListen, close: mockClose, on: mockOn })),
}));
vi.mock('../src/utils/logger.js', () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));

import {
  getLiveness,
  getReadiness,
  getComponentHealth,
  setRuntime,
  setVersion,
  startHealthServer,
  stopHealthServer,
  initHealth,
} from '../src/utils/health.ts';
import { createServer } from 'node:http';

beforeEach(async () => {
  await stopHealthServer();
  setVersion('unknown');
  setRuntime(undefined as unknown as RuntimeLike);
  vi.clearAllMocks();
});

afterEach(async () => {
  await stopHealthServer();
});

describe('getLiveness', () => {
  it('returns healthy with process check and version', () => {
    setVersion('1.2.3');
    const status = getLiveness();
    expect(status.status).toBe('healthy');
    expect(status.version).toBe('1.2.3');
    expect(status.checks.process.status).toBe('healthy');
    expect(typeof status.uptimeMs).toBe('number');
    expect(status.uptimeMs).toBeGreaterThanOrEqual(0);
    expect(status.timestamp).toMatch(/\d{4}-\d{2}-\d{2}T/);
  });
});

describe('getReadiness', () => {
  it('degraded when no runtime attached', async () => {
    const status = await getReadiness();
    expect(status.status).toBe('degraded');
    expect(status.checks.dshRuntime?.message).toBe('Runtime not yet attached');
  });

  it('healthy when runtime stats responds', async () => {
    setRuntime({ stats: vi.fn().mockResolvedValue({ sessions: 2 }) });
    const status = await getReadiness();
    expect(status.status).toBe('healthy');
    expect(status.checks.dshRuntime?.status).toBe('healthy');
    expect(status.checks.dshRuntime?.message).toBe('DSH runtime responding');
  });

  it('unhealthy when runtime stats rejects', async () => {
    setRuntime({
      stats: vi.fn().mockRejectedValue(new Error('connection refused')),
    });
    const status = await getReadiness();
    expect(status.status).toBe('unhealthy');
    expect(status.checks.dshRuntime?.status).toBe('unhealthy');
  });
});

describe('getComponentHealth', () => {
  it('db → healthy placeholder', async () => {
    expect(await getComponentHealth('db')).toMatchObject({
      status: 'healthy',
      message: 'No database configured',
    });
  });

  it('cache → healthy placeholder', async () => {
    expect(await getComponentHealth('cache')).toMatchObject({
      status: 'healthy',
      message: 'No external cache configured',
    });
  });

  it('unknown → unhealthy', async () => {
    expect(await getComponentHealth('nope')).toMatchObject({
      status: 'unhealthy',
      message: 'Unknown component: nope',
    });
  });
});

describe('startHealthServer / stopHealthServer', () => {
  it('starts once and rejects duplicate start', async () => {
    await startHealthServer({ port: 9876 });
    expect(createServer).toHaveBeenCalledTimes(1);
    await startHealthServer({ port: 9876 }); // already running → early return
    expect(createServer).toHaveBeenCalledTimes(1);
  });

  it('stops a running server', async () => {
    await startHealthServer({ port: 9877 });
    expect(mockListen).toHaveBeenCalled();
    await stopHealthServer();
    expect(mockClose).toHaveBeenCalled();
  });

  it('stopping with no server is a no-op', async () => {
    await expect(stopHealthServer()).resolves.toBeUndefined();
    expect(mockClose).not.toHaveBeenCalled();
  });
});

describe('initHealth', () => {
  it('is a no-op that never throws', () => {
    expect(() => initHealth()).not.toThrow();
  });
});
