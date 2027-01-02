/**
 * Prometheus Metrics Exposition
 *
 * Provides core metrics in Prometheus text format for scraping.
 * Metrics: http_requests_total, http_request_duration_seconds, errors_total, business metrics
 */

import { logger } from './logger.js';

// Constants for magic numbers
const MS_PER_SECOND = 1000;
const DEFAULT_MAX_AGE_MS = 300_000; // 5 minutes
const DEFAULT_MAX_ENTRIES = 1000;
const DEFAULT_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];
const PROCESS_METRICS_INTERVAL_MS = 10_000;

export type MetricType = 'counter' | 'gauge' | 'histogram' | 'summary';

export interface Metric {
  name: string;
  type: MetricType;
  help: string;
  labels: Record<string, string>;
  value: number;
  buckets?: number[]; // for histogram
  /** Max age of histogram observations in ms (default: 5 min). Older observations are purged. */
  maxAgeMs?: number;
}

interface HistogramEntry {
  value: number;
  timestamp: number;
}

const metrics = new Map<string, Metric>();
const histograms = new Map<string, HistogramEntry[]>();
let processMetricsInterval: ReturnType<typeof setInterval> | null = null;

/** Register a new metric */
export function registerMetric(
  name: string,
  type: MetricType,
  help: string,
  defaultLabels: Record<string, string> = {},
  buckets?: number[],
  maxAgeMs?: number
): void {
  const key = metricKey(name, defaultLabels);
  if (!metrics.has(key)) {
    metrics.set(key, {
      name,
      type,
      help,
      labels: { ...defaultLabels },
      value: 0,
      buckets,
      maxAgeMs,
    });
    if (type === 'histogram') {
      histograms.set(key, []);
    }
  }
}

/** Increment a counter */
export function incrementCounter(
  name: string,
  labels: Record<string, string> = {},
  value = 1
): void {
  const key = metricKey(name, labels);
  const metric = metrics.get(key);
  if (metric && metric.type === 'counter') {
    metric.value += value;
  } else {
    registerMetric(name, 'counter', '', labels);
    metrics.get(metricKey(name, labels))!.value = value;
  }
}

/** Set a gauge value */
export function setGauge(name: string, labels: Record<string, string> = {}, value: number): void {
  const key = metricKey(name, labels);
  const metric = metrics.get(key);
  if (metric && metric.type === 'gauge') {
    metric.value = value;
  } else {
    registerMetric(name, 'gauge', '', labels);
    metrics.get(key)!.value = value;
  }
}

/** Observe a histogram value */
export function observeHistogram(
  name: string,
  labels: Record<string, string> = {},
  value: number
): void {
  const key = metricKey(name, labels);
  const metric = metrics.get(key);
  if (metric && metric.type === 'histogram') {
    recordObservation(metric, key, value);
  } else if (!metric) {
    registerMetric(name, 'histogram', '', labels);
    observeHistogram(name, labels, value);
  } else {
    // The key already exists under a different metric type. Re-registering is
    // a no-op, so recursing here would loop until the stack overflows — the
    // observation is refused and the conflict is logged instead.
    logger.warn('observeHistogram: metric exists with a different type', {
      name,
      existingType: metric.type,
    });
  }
}

/** Append one observation to a registered histogram, purging stale samples. */
function recordObservation(metric: Metric, key: string, value: number): void {
  const now = Date.now();
  const bucket = histograms.get(key) ?? [];
  bucket.push({ value, timestamp: now });
  // Purge observations older than maxAgeMs (default 5 min) and keep max 1000
  const maxAge = metric.maxAgeMs ?? DEFAULT_MAX_AGE_MS;
  const cutoff = now - maxAge;
  let i = 0;
  while (i < bucket.length && bucket[i]!.timestamp < cutoff) i++;
  if (i > 0) bucket.splice(0, i);
  if (bucket.length > DEFAULT_MAX_ENTRIES) bucket.splice(0, bucket.length - DEFAULT_MAX_ENTRIES);
  histograms.set(key, bucket);
  metric.value = value; // Last observed value
}

/** Record HTTP request metrics */
export function recordHttpRequest(
  method: string,
  path: string,
  status: number,
  durationMs: number
): void {
  const labels = { method, path: normalizePath(path), status: String(status) };
  incrementCounter('http_requests_total', labels);
  observeHistogram('http_request_duration_seconds', labels, durationMs / MS_PER_SECOND);
}

/** Record error metric */
export function recordError(type: string, component: string): void {
  incrementCounter('errors_total', { type, component });
  logger.warn('Error recorded', { type, component });
}

/** Record business metric */
export function recordBusinessMetric(
  name: string,
  labels: Record<string, string> = {},
  value = 1
): void {
  incrementCounter(`business_${name}_total`, labels, value);
}

/** Get all metrics in Prometheus text format */
export function getPrometheusMetrics(): string {
  const lines: string[] = [];
  const emittedNames = new Set<string>();

  for (const metric of metrics.values()) {
    if (!emittedNames.has(metric.name)) {
      emittedNames.add(metric.name);
      lines.push(`# HELP ${metric.name} ${metric.help || 'No description'}`);
      lines.push(`# TYPE ${metric.name} ${metric.type}`);
    }

    const labelStr = formatLabels(metric.labels);
    if (metric.type === 'histogram') {
      lines.push(...formatHistogram(metric, labelStr));
    } else {
      lines.push(`${metric.name}{${labelStr}} ${metric.value}`);
    }
  }

  return lines.join('\n') + '\n';
}

function formatHistogram(metric: Metric, labelStr: string): string[] {
  const entries = histograms.get(metricKey(metric.name, metric.labels)) ?? [];
  if (entries.length === 0) return [];
  const observations = entries.map((e) => e.value).sort((a, b) => a - b);
  const count = observations.length;
  const sum = observations.reduce((a, b) => a + b, 0);

  const buckets = metric.buckets ?? DEFAULT_BUCKETS;
  const bucketCounts = countBucketObservations(observations, buckets);

  const lines: string[] = [];
  for (const [bucket, count] of bucketCounts) {
    lines.push(`${metric.name}_bucket{${labelStr},le="${bucket}"} ${count}`);
  }
  lines.push(`${metric.name}_bucket{${labelStr},le="+Inf"} ${count}`);
  lines.push(`${metric.name}_sum{${labelStr}} ${sum.toFixed(6)}`);
  lines.push(`${metric.name}_count{${labelStr}} ${count}`);
  return lines;
}

function countBucketObservations(observations: number[], buckets: number[]): Map<number, number> {
  const bucketCounts = new Map<number, number>();
  for (const b of buckets) bucketCounts.set(b, 0);

  for (const obs of observations) {
    for (const b of buckets) {
      if (obs <= b) bucketCounts.set(b, (bucketCounts.get(b) ?? 0) + 1);
    }
  }
  return bucketCounts;
}

function metricKey(name: string, labels: Record<string, string>): string {
  const sortedLabels = Object.entries(labels).sort(([a], [b]) => a.localeCompare(b));
  return name + '{' + sortedLabels.map(([k, v]) => `${k}="${v}"`).join(',') + '}';
}

function formatLabels(labels: Record<string, string>): string {
  return Object.entries(labels)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}="${escapeLabelValue(v)}"`)
    .join(',');
}

function escapeLabelValue(v: string): string {
  return v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

function normalizePath(path: string): string {
  // Replace UUIDs, IDs, etc. with placeholders to avoid cardinality explosion
  return path
    .replace(/\/[0-9a-f-]{36}/g, '/:uuid')
    .replace(/\/\d+/g, '/:id')
    .replace(/\/[a-zA-Z0-9_-]{20,}/g, '/:hash');
}

/** Initialize default metrics */
export function initDefaultMetrics(): void {
  registerMetric('http_requests_total', 'counter', 'Total HTTP requests', {
    method: 'GET',
    path: '/',
    status: '200',
  });
  registerMetric(
    'http_request_duration_seconds',
    'histogram',
    'HTTP request duration in seconds',
    { method: 'GET', path: '/', status: '200' },
    DEFAULT_BUCKETS
  );
  registerMetric('errors_total', 'counter', 'Total errors', {
    type: 'unknown',
    component: 'unknown',
  });
  registerMetric('process_uptime_seconds', 'gauge', 'Process uptime in seconds', {});
  registerMetric('process_memory_bytes', 'gauge', 'Process memory usage in bytes', {
    type: 'heapUsed',
  });
  registerMetric('process_memory_bytes', 'gauge', 'Process memory usage in bytes', {
    type: 'heapTotal',
  });
  registerMetric('process_memory_bytes', 'gauge', 'Process memory usage in bytes', {
    type: 'external',
  });
  registerMetric('process_memory_bytes', 'gauge', 'Process memory usage in bytes', { type: 'rss' });
}

/** Update process metrics (call periodically) */
export function updateProcessMetrics(): void {
  const usage = process.memoryUsage();
  setGauge('process_uptime_seconds', {}, process.uptime());
  setGauge('process_memory_bytes', { type: 'heapUsed' }, usage.heapUsed);
  setGauge('process_memory_bytes', { type: 'heapTotal' }, usage.heapTotal);
  setGauge('process_memory_bytes', { type: 'external' }, usage.external);
  setGauge('process_memory_bytes', { type: 'rss' }, usage.rss);
}

/** Initialize metrics system */
export function init(): void {
  initDefaultMetrics();
  // Update process metrics every 10 seconds
  processMetricsInterval = setInterval(updateProcessMetrics, PROCESS_METRICS_INTERVAL_MS);
}

/** Shutdown metrics system (clears intervals) */
export function shutdown(): void {
  if (processMetricsInterval) {
    clearInterval(processMetricsInterval);
    processMetricsInterval = null;
  }
}

// Initialize on load
init();
