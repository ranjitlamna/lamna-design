/**
 * OpenAPI 3.1 document: rich metadata here + **generated** paths from
 * `npm run openapi:generate` → `openapi.generated.json` (merged at runtime).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function mergePathOperations(
  base: Record<string, Record<string, unknown>>,
  extra: Record<string, Record<string, unknown>>
): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = { ...base };
  for (const [p, ops] of Object.entries(extra)) {
    out[p] = { ...(out[p] ?? {}), ...ops };
  }
  return out;
}

export function getOpenApiDocument(): Record<string, unknown> {
  const manualPaths: Record<string, Record<string, unknown>> = {
    '/health': {
      get: {
        summary: 'Liveness',
        responses: { '200': { description: 'OK' } },
      },
    },
    '/catalog': {
      get: {
        summary: 'List org catalog items',
        parameters: [
          { name: 'channel', in: 'query', schema: { type: 'string' } },
          { name: 'region', in: 'query', schema: { type: 'string' } },
          { name: 'admin', in: 'query', schema: { type: 'string', enum: ['all'] } },
          { name: 'businessUnitId', in: 'query', schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Catalog list' } },
      },
    },
    '/admin/org-settings': {
      get: { summary: 'Read org platform settings', responses: { '200': { description: 'OK' } } },
      patch: {
        summary: 'Update org catalog defaults, vendor pins, channel/region presets',
        responses: { '200': { description: 'OK' } },
      },
    },
    '/admin/catalog-items': {
      get: { summary: 'Admin catalog matrix export', responses: { '200': { description: 'OK' } } },
    },
    '/admin/api-keys': {
      get: { summary: 'List org integrator API keys (prefix only)', responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create API key — plaintext shown once', responses: { '201': { description: 'Created' } } },
    },
    '/admin/api-keys/{id}/revoke': {
      post: { summary: 'Revoke an API key', responses: { '200': { description: 'OK' } } },
    },
    '/admin/business-units': {
      get: { summary: 'List org business units (X3)', responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create business unit', responses: { '201': { description: 'Created' } } },
    },
    '/admin/oem-partners': {
      get: { summary: 'List OEM partner registry', responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create OEM partner', responses: { '201': { description: 'Created' } } },
    },
    '/admin/render-sla': {
      get: { summary: 'Render/bake wait stats + inflight cap (7d)', responses: { '200': { description: 'OK' } } },
    },
    '/mfg-rules/sandbox': {
      post: { summary: 'Run MfgRule.script in the 50ms vm sandbox', responses: { '200': { description: 'OK' } } },
    },
    '/admin/webhooks': {
      get: { summary: 'List webhook subscriptions', responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create webhook', responses: { '201': { description: 'Created' } } },
    },
    '/admin/webhook-deliveries': {
      get: {
        summary: 'Webhook delivery log (retries / DLQ)',
        parameters: [
          { name: 'subscriptionId', in: 'query', schema: { type: 'string' } },
          { name: 'status', in: 'query', schema: { type: 'string' } },
          { name: 'limit', in: 'query', schema: { type: 'integer' } },
        ],
        responses: { '200': { description: 'OK' } },
      },
    },
    '/admin/webhook-deliveries/{id}/retry': {
      post: { summary: 'Re-queue a dead-letter delivery', responses: { '200': { description: 'OK' } } },
    },
    '/design-templates': {
      get: { summary: 'List design templates', responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create template from design', responses: { '201': { description: 'Created' } } },
    },
  };

  const doc: Record<string, unknown> = {
    openapi: '3.1.0',
    info: {
      title: 'Lamna Design API',
      version: '0.1.0',
      description:
        'Authenticated JSON under `/api/v1` (Bearer or `auth_token` cookie). Paths below merge **hand-written** summaries with a **generated** route index from the Express routers (`openapi.generated.json`).',
    },
    servers: [{ url: '/api/v1', description: 'Version 1' }],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        apiKeyAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'lmk',
          description: 'Integrator API key (`Authorization: Bearer lmk_…`). Minted in Admin → API keys.',
        },
      },
    },
    security: [{ bearerAuth: [] }, { apiKeyAuth: [] }],
    paths: { ...manualPaths },
  };

  const genPath = path.join(__dirname, 'openapi.generated.json');
  try {
    if (fs.existsSync(genPath)) {
      const raw = JSON.parse(fs.readFileSync(genPath, 'utf8')) as {
        paths?: Record<string, Record<string, unknown>>;
      };
      doc.paths = mergePathOperations(
        manualPaths,
        (raw.paths ?? {}) as Record<string, Record<string, unknown>>
      );
    }
  } catch {
    // keep manual paths only
  }

  return doc;
}
