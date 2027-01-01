import { describe, it, expect } from 'vitest';
import {
  initDefaultMetrics,
  registerMetric,
  incrementCounter,
  setGauge,
  observeHistogram,
  recordHttpRequest,
  recordError,
  recordBusinessMetric,
  getPrometheusMetrics,
  updateProcessMetrics,
} from '../src/utils/metrics.js';

describe('metrics', () => {
  it('registers and increments counter', () => {
    registerMetric('test_counter', 'counter', 'Test counter', { label: 'value' });
    incrementCounter('test_counter', { label: 'value' }, 5);
    const metrics = getPrometheusMetrics();
    expect(metrics).toContain('test_counter{label="value"} 5');
  });

  it('sets gauge value', () => {
    registerMetric('test_gauge', 'gauge', 'Test gauge', { label: 'value' });
    setGauge('test_gauge', { label: 'value' }, 42);
    const metrics = getPrometheusMetrics();
    expect(metrics).toContain('test_gauge{label="value"} 42');
  });

  it('observes histogram', () => {
    registerMetric('test_histogram', 'histogram', 'Test histogram', { label: 'value' }, [1, 5, 10]);
    observeHistogram('test_histogram', { label: 'value' }, 3);
    observeHistogram('test_histogram', { label: 'value' }, 7);
    const metrics = getPrometheusMetrics();
    expect(metrics).toContain('test_histogram_bucket');
    expect(metrics).toContain('test_histogram_sum');
    expect(metrics).toContain('test_histogram_count');
  });

  it('records HTTP request metrics', () => {
    recordHttpRequest('GET', '/api/test', 200, 150);
    const metrics = getPrometheusMetrics();
    expect(metrics).toContain('http_requests_total{method="GET",path="/api/test",status="200"}');
    expect(metrics).toContain('http_request_duration_seconds_bucket');
  });

  it('records error metrics', () => {
    recordError('timeout', 'http-client');
    const metrics = getPrometheusMetrics();
    expect(metrics).toContain('errors_total{component="http-client",type="timeout"}');
  });

  it('records business metrics', () => {
    recordBusinessMetric('user_login', { provider: 'github' }, 1);
    const metrics = getPrometheusMetrics();
    expect(metrics).toContain('business_user_login_total{provider="github"} 1');
  });

  it('updates process metrics', () => {
    updateProcessMetrics();
    const metrics = getPrometheusMetrics();
    expect(metrics).toContain('process_uptime_seconds');
    expect(metrics).toContain('process_memory_bytes{type="heapUsed"}');
    expect(metrics).toContain('process_memory_bytes{type="heapTotal"}');
    expect(metrics).toContain('process_memory_bytes{type="external"}');
    expect(metrics).toContain('process_memory_bytes{type="rss"}');
  });

  it('normalizes paths to avoid cardinality explosion', () => {
    recordHttpRequest('GET', '/api/users/12345/posts/67890', 200, 100);
    recordHttpRequest('GET', '/api/users/abc-def/posts/ghi-jkl', 200, 100);
    const metrics = getPrometheusMetrics();
    // Both should normalize to same path pattern
    expect(metrics).toContain('path="/api/users/:id/posts/:id"');
  });

  it('emits exactly one HELP/TYPE per family when a metric has several label variants', () => {
    // process_memory_bytes is registered 4 times (heapUsed/heapTotal/external/rss);
    // Prometheus text format requires exactly one # HELP and one # TYPE per family.
    initDefaultMetrics();
    updateProcessMetrics();
    const metrics = getPrometheusMetrics();
    expect(metrics.split('# HELP process_memory_bytes').length - 1).toBe(1);
    expect(metrics.split('# TYPE process_memory_bytes').length - 1).toBe(1);
    expect(metrics).toContain('process_memory_bytes{type="heapUsed"}');
    expect(metrics).toContain('process_memory_bytes{type="rss"}');
  });

  it('refuses a histogram observation on a differently-typed metric instead of recursing forever', () => {
    registerMetric('conflict_metric', 'counter', 'Conflicting type', { kind: 'x' });
    // Before the guard this recursed until RangeError (stack overflow).
    expect(() => observeHistogram('conflict_metric', { kind: 'x' }, 5)).not.toThrow();
    const metrics = getPrometheusMetrics();
    expect(metrics).toContain('conflict_metric{kind="x"} 0');
    expect(metrics).not.toContain('conflict_metric_bucket');
  });

  it('auto-registers a histogram on first observation', () => {
    observeHistogram('auto_hist', { kind: 'y' }, 2);
    const metrics = getPrometheusMetrics();
    expect(metrics).toContain('# TYPE auto_hist histogram');
    expect(metrics).toContain('auto_hist_count{kind="y"} 1');
    expect(metrics).toContain('auto_hist_sum{kind="y"} 2');
  });
});
