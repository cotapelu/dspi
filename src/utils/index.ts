/**
 * Shared Utilities Barrel Export
 */

import * as metricsFunctions from './metrics.js';
import * as healthFunctions from './health.js';
import type { HealthServerOptions } from './health.js';

// Create a metrics namespace object with wrapper methods
export const metrics = {
  // Direct exports
  ...metricsFunctions,
  // Wrapper methods for common use cases
  increment: (name: string, labels?: Record<string, string>) =>
    metricsFunctions.incrementCounter(name, labels),
  histogram: (name: string, value: number, labels?: Record<string, string>) =>
    metricsFunctions.observeHistogram(name, labels ?? {}, value),
  init: () => metricsFunctions.init(),
  recordHttpRequest: (method: string, path: string, status: number, durationMs: number) =>
    metricsFunctions.recordHttpRequest(method, path, status, durationMs),
  recordError: (type: string, component: string) => metricsFunctions.recordError(type, component),
  recordBusinessMetric: (name: string, labels: Record<string, string> = {}, value = 1) =>
    metricsFunctions.recordBusinessMetric(name, labels, value),
  getPrometheusMetrics: () => metricsFunctions.getPrometheusMetrics(),
};

// Create a health namespace object with wrapper methods
export const health = {
  ...healthFunctions,
  init: () => healthFunctions.initHealth(),
  getLiveness: () => healthFunctions.getLiveness(),
  getReadiness: () => healthFunctions.getReadiness(),
  getComponentHealth: (component: string) => healthFunctions.getComponentHealth(component),
  startHealthServer: (options: HealthServerOptions) => healthFunctions.startHealthServer(options),
  stopHealthServer: () => healthFunctions.stopHealthServer(),
};

export * from './constants.js';
export * from './format.js';
export * from './limits.js';
export * from './stats.js';
export * from './logger.js';
export * from './health.js';
export * from './metrics.js';
export * from './resilience.js';
export * from './cache.js';

export type { HealthServerOptions } from './health.js';
