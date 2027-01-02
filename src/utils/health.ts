/**
 * Health Check Endpoints
 *
 * Provides /health/live (liveness) and /health/ready (readiness) endpoints
 * for container orchestration and load balancer integration.
 */

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { logger } from './logger.js';

// HTTP status codes
const HTTP_OK = 200;
const HTTP_SERVICE_UNAVAILABLE = 503;
const HTTP_NOT_FOUND = 404;
const HTTP_INTERNAL_ERROR = 500;

export interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  uptimeMs: number;
  version: string;
  checks: Record<string, ComponentHealth>;
}

export interface ComponentHealth {
  status: 'healthy' | 'degraded' | 'unhealthy';
  latencyMs?: number;
  message?: string;
  details?: Record<string, unknown>;
}

export interface RuntimeLike {
  stats: (connect?: boolean, onSnapshot?: (s: unknown) => void) => Promise<unknown>;
}

export interface HealthServerOptions {
  port: number;
  host?: string;
  path?: string;
}

const startTime = Date.now();
let version = 'unknown';
let runtimeRef: RuntimeLike | null = null;
let healthServer: ReturnType<typeof createServer> | null = null;

export function setVersion(v: string): void {
  version = v;
}

export function setRuntime(runtime: RuntimeLike): void {
  runtimeRef = runtime;
}

/** Liveness probe - process is alive */
export function getLiveness(): HealthStatus {
  return {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptimeMs: Date.now() - startTime,
    version,
    checks: {
      process: { status: 'healthy', message: 'Process is running' },
    },
  };
}

async function checkDshRuntime(): Promise<ComponentHealth> {
  const start = Date.now();
  try {
    const services = await runtimeRef!.stats(false, undefined);
    const serviceKeys = services && typeof services === 'object' ? Object.keys(services) : [];
    return {
      status: 'healthy',
      latencyMs: Date.now() - start,
      message: 'DSH runtime responding',
      details: { services: serviceKeys.length },
    };
  } catch (error) {
    return {
      status: 'unhealthy',
      message: error instanceof Error ? error.message : 'DSH runtime unavailable',
    };
  }
}

async function checkFilesystem(): Promise<ComponentHealth> {
  const start = Date.now();
  try {
    await import('node:fs/promises').then((fs) => fs.access(process.cwd()));
    return {
      status: 'healthy',
      latencyMs: Date.now() - start,
      message: 'Working directory accessible',
    };
  } catch {
    return { status: 'unhealthy', message: 'Working directory not accessible' };
  }
}

/** Readiness probe - all critical dependencies are ready */
export async function getReadiness(): Promise<HealthStatus> {
  const checks: Record<string, ComponentHealth> = {
    process: { status: 'healthy', message: 'Process is running' },
  };

  let overallStatus: HealthStatus['status'] = 'healthy';

  if (runtimeRef) {
    checks['dshRuntime'] = await checkDshRuntime();
    if (checks['dshRuntime'].status === 'unhealthy') overallStatus = 'unhealthy';
  } else {
    checks['dshRuntime'] = { status: 'degraded', message: 'Runtime not yet attached' };
    overallStatus = 'degraded';
  }

  checks['filesystem'] = await checkFilesystem();
  if (checks['filesystem'].status === 'unhealthy') overallStatus = 'unhealthy';

  return {
    status: overallStatus,
    timestamp: new Date().toISOString(),
    uptimeMs: Date.now() - startTime,
    version,
    checks,
  };
}

/** Component-specific health checks */
export async function getComponentHealth(component: string): Promise<ComponentHealth> {
  switch (component) {
    case 'db':
      // No DB in this app, but placeholder for pattern
      return { status: 'healthy', message: 'No database configured' };
    case 'cache':
      // No external cache
      return { status: 'healthy', message: 'No external cache configured' };
    default:
      return { status: 'unhealthy', message: `Unknown component: ${component}` };
  }
}

async function respondLive(res: ServerResponse): Promise<void> {
  const status = getLiveness();
  res.writeHead(HTTP_OK, { 'content-type': 'application/json' });
  res.end(JSON.stringify(status));
}

async function respondReady(res: ServerResponse): Promise<void> {
  const status = await getReadiness();
  const code =
    status.status === 'healthy'
      ? HTTP_OK
      : status.status === 'degraded'
        ? HTTP_OK
        : HTTP_SERVICE_UNAVAILABLE;
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify(status));
}

async function respondComponent(res: ServerResponse, component: string): Promise<void> {
  const status = await getComponentHealth(component);
  res.writeHead(HTTP_OK, { 'content-type': 'application/json' });
  res.end(JSON.stringify(status));
}

function respondNotFound(res: ServerResponse): void {
  res.writeHead(HTTP_NOT_FOUND, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
}

function respondError(res: ServerResponse, error: unknown): void {
  logger.error('Health endpoint error', {
    error: error instanceof Error ? error.message : String(error),
  });
  res.writeHead(HTTP_INTERNAL_ERROR, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error: 'Internal server error' }));
}

async function handleLive(res: ServerResponse): Promise<void> {
  await respondLive(res);
}

async function handleReady(res: ServerResponse): Promise<void> {
  await respondReady(res);
}

async function handleComponent(res: ServerResponse, path: string, url: URL): Promise<void> {
  const component = url.pathname.slice(path.length + 1);
  await respondComponent(res, component);
}

async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  path: string,
  port: number,
  host: string
): Promise<void> {
  const url = new URL(req.url ?? '/', `http://${host}:${port}`);

  try {
    if (url.pathname === `${path}/live` && req.method === 'GET') {
      await handleLive(res);
      return;
    }

    if (url.pathname === `${path}/ready` && req.method === 'GET') {
      await handleReady(res);
      return;
    }

    if (url.pathname.startsWith(`${path}/`) && req.method === 'GET') {
      await handleComponent(res, path, url);
      return;
    }

    respondNotFound(res);
  } catch (error) {
    respondError(res, error);
  }
}

/** Start HTTP server for health endpoints */
export async function startHealthServer(options: HealthServerOptions): Promise<void> {
  if (healthServer) return; // Already running

  const { port, host = '127.0.0.1', path = '/health' } = options;

  return new Promise((resolve, reject) => {
    healthServer = createServer((req: IncomingMessage, res: ServerResponse) => {
      void handleRequest(req, res, path, port, host);
    });

    healthServer.listen(port, host, () => {
      logger.info('Health server started', { port, host, path });
      resolve();
    });

    healthServer.on('error', (error) => {
      logger.error('Health server error', { error: error.message });
      reject(error);
    });
  });
}

/** Stop health HTTP server */
export function stopHealthServer(): Promise<void> {
  if (!healthServer) return Promise.resolve();

  return new Promise((resolve) => {
    healthServer!.close(() => {
      healthServer = null;
      logger.info('Health server stopped');
      resolve();
    });
  });
}

/** Initialize health checks */
export function initHealth(): void {
  // Health checks are initialized on load
}
