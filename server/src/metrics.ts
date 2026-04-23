import { Registry, Counter, Histogram, collectDefaultMetrics } from 'prom-client';

const isTest = process.env.NODE_ENV === 'test';

const register = new Registry();

if (!isTest) {
  collectDefaultMetrics({ register, prefix: 'lamna_process_' });
}

/** HTTP request duration for `/api/*` (path label = Express route template when known). */
export const httpRequestDuration = new Histogram({
  name: 'lamna_http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30],
  registers: [register],
});

/** Mirrors structured `logOpsEvent` calls for Prom scrape + alerting. */
export const opsEventsTotal = new Counter({
  name: 'lamna_ops_events_total',
  help: 'Count of ops-domain events (design, quote, WO, render, CNC, share)',
  labelNames: ['domain', 'event'],
  registers: [register],
});

export async function renderPrometheusText(): Promise<string> {
  return register.metrics();
}

export function prometheusContentType(): string {
  return register.contentType;
}
