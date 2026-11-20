/* eslint-disable */
/** Generated from server/src/openapi/openapi.generated.json — do not edit. */
export const GENERATED_OPENAPI_PATHS = [
  "/admin/api-keys",
  "/admin/api-keys/{id}/revoke",
  "/admin/audit",
  "/admin/business-units",
  "/admin/catalog-items",
  "/admin/lamnaplus-sync",
  "/admin/mes-usage",
  "/admin/oem-partners",
  "/admin/org-settings",
  "/admin/overview",
  "/admin/project-hub",
  "/admin/project-hub/wip",
  "/admin/render-credits/grant",
  "/admin/render-sla",
  "/admin/sales-channels",
  "/admin/sales-channels/{id}",
  "/admin/sso/status",
  "/admin/users",
  "/admin/vendor-packs",
  "/admin/vendor-packs/sync",
  "/admin/vendor-registry/pull",
  "/admin/vendor-registry/status",
  "/admin/vendor-registry/sync-cache",
  "/admin/webhook-deliveries",
  "/admin/webhook-deliveries/{id}/retry",
  "/admin/webhooks",
  "/admin/webhooks/{id}",
  "/admin/webhooks/{id}/test",
  "/ai/assist",
  "/ai/generate-prop",
  "/ai/status",
  "/asset-packs",
  "/asset-packs/subscriptions",
  "/asset-packs/{id}/manifest",
  "/asset-packs/{id}/subscribe",
  "/branding",
  "/catalog",
  "/catalog/brands",
  "/catalog/brands/{brandId}",
  "/catalog/bulk",
  "/catalog/hidden-builtins",
  "/catalog/sales-channels",
  "/catalog/taxonomy",
  "/catalog/{id}",
  "/cnc/bundle",
  "/cnc/formats",
  "/comments",
  "/comments/{id}",
  "/construction-methods",
  "/construction-methods/type-defaults",
  "/construction-methods/type-defaults/{moduleType}",
  "/construction-methods/{id}",
  "/custom-modules",
  "/custom-modules/publish-to-org-catalog",
  "/custom-modules/{id}",
  "/design-templates",
  "/design-templates/{id}",
  "/design-templates/{id}/clone",
  "/designs",
  "/designs/me/wip",
  "/designs/{id}",
  "/designs/{id}/acceptances",
  "/designs/{id}/acceptances/{acceptanceId}/signature.png",
  "/designs/{id}/bake/all",
  "/designs/{id}/bake/status",
  "/designs/{id}/bake/{roomId}",
  "/designs/{id}/dwg",
  "/designs/{id}/dwg-import",
  "/designs/{id}/dxf",
  "/designs/{id}/dxf-import",
  "/designs/{id}/export.blend",
  "/designs/{id}/export.ifc",
  "/designs/{id}/factory-blocker",
  "/designs/{id}/ifc-import",
  "/designs/{id}/lamnaplus-link",
  "/designs/{id}/lock",
  "/designs/{id}/lock/request-release",
  "/designs/{id}/lock/takeover",
  "/designs/{id}/payments/{sessionId}",
  "/designs/{id}/pipeline-stage",
  "/designs/{id}/push-cutlist",
  "/designs/{id}/quote",
  "/designs/{id}/quote.pdf",
  "/designs/{id}/quote/save",
  "/designs/{id}/quotes",
  "/designs/{id}/quotes/diff",
  "/designs/{id}/quotes/{revision}",
  "/designs/{id}/quotes/{revision}/payment-link",
  "/designs/{id}/quotes/{revision}/quote.pdf",
  "/designs/{id}/quotes/{revision}/state",
  "/designs/{id}/release-to-factory",
  "/designs/{id}/restore/{versionId}",
  "/designs/{id}/revoke-share",
  "/designs/{id}/sales-channel",
  "/designs/{id}/send-to-production",
  "/designs/{id}/share-links",
  "/designs/{id}/versions",
  "/designs/{id}/versions/{va}/diff/{vb}",
  "/designs/{id}/versions/{versionId}/export.glb",
  "/designs/{id}/versions/{versionId}/export.ifc",
  "/designs/{id}/workflow-lock",
  "/designs/{id}/world",
  "/health",
  "/ies-profiles",
  "/ies-profiles/{key}",
  "/imports",
  "/imports/{jobId}",
  "/integrations/lamnaplus/events",
  "/lamnaplus/cutlist/replace",
  "/lamnaplus/cutlists/artifacts",
  "/lamnaplus/designs/{designId}/links",
  "/lamnaplus/designs/{designId}/project-link",
  "/lamnaplus/labels/design-batch",
  "/lamnaplus/labels/resolve-station",
  "/lamnaplus/material-mappings",
  "/lamnaplus/material-mappings/{id}",
  "/lamnaplus/materials",
  "/lamnaplus/materials/ensure",
  "/lamnaplus/projects",
  "/lamnaplus/projects/{projectId}/boq-sections",
  "/lamnaplus/projects/{projectId}/edge-banding-masters",
  "/lamnaplus/projects/{projectId}/hardware",
  "/lamnaplus/projects/{projectId}/materials",
  "/lamnaplus/projects/{projectId}/spaces",
  "/lamnaplus/quotes/payment-links",
  "/lamnaplus/quotes/publish",
  "/lamnaplus/space-items",
  "/lamnaplus/space-items/{lpSpaceItemId}",
  "/lamnaplus/spaces",
  "/lamnaplus/spaces/{lpSpaceId}",
  "/lamnaplus/stock-modules/promote",
  "/lamnaplus/sync/retry-failed",
  "/lamnaplus/sync/status",
  "/materials",
  "/materials/{id}",
  "/materials/{id}/albedo",
  "/me",
  "/me/layout",
  "/me/push-config",
  "/me/push-subscriptions",
  "/mfg-rules/sandbox",
  "/nesting",
  "/notifications",
  "/notifications/prefs",
  "/notifications/read",
  "/notifications/test",
  "/production-designs",
  "/production-designs/{id}/verify-publish",
  "/projects",
  "/projects/{id}",
  "/projects/{id}/lamnaplus-link",
  "/public/label-verify/{id}",
  "/render",
  "/render/ai-viewport",
  "/render/credits",
  "/render/worker-health",
  "/render/{id}",
  "/render/{id}/refine",
  "/render/{id}/refine/accept",
  "/render/{id}/retry",
  "/share/designs/{id}",
  "/share/designs/{id}/accept",
  "/share/designs/{id}/ar.glb",
  "/share/designs/{id}/ar.usdz",
  "/share/designs/{id}/quote",
  "/share/designs/{id}/revoke",
  "/share/designs/{id}/share-links",
  "/share/designs/{id}/tours/{tourId}",
  "/stations/{kind}/queue",
  "/stations/{kind}/queue/{id}/claim",
  "/stations/{kind}/queue/{id}/complete",
  "/stylepacks",
  "/stylepacks/designs/{id}/apply",
  "/stylepacks/{slug}",
  "/tracing/dwg",
  "/tracing/dwg-render",
  "/tracing/dxf",
  "/tracing/upload",
  "/vendor-hardware",
  "/vendor-hardware/flat",
  "/vendor-hardware/pack-visibility",
  "/vendor-hardware/store-summary",
  "/vendor-hardware/versions/{packId}",
  "/work-orders",
  "/work-orders/{id}",
  "/work-orders/{id}/artifacts",
  "/work-orders/{id}/cnc-bundle",
  "/work-orders/{id}/coverage",
  "/work-orders/{id}/edgeband-bundle",
  "/work-orders/{id}/panels/mark-cut",
  "/work-orders/{id}/panels/mark-stage",
  "/work-orders/{id}/resync",
  "/work-orders/{id}/transition",
  "/world/plot-import",
] as const;

export type GeneratedOpenApiPath = (typeof GENERATED_OPENAPI_PATHS)[number];

export interface GeneratedClientOptions {
  baseUrl: string;
  getToken: () => string;
}

function fillPath(p: string, params?: Record<string, string>): string {
  if (!params) return p;
  let outPath = p;
  for (const [k, v] of Object.entries(params)) {
    outPath = outPath.replace(`{${k}}`, encodeURIComponent(v));
  }
  return outPath;
}

export function createGeneratedClient(opts: GeneratedClientOptions) {
  const base = opts.baseUrl.replace(/\/$/, '');
  return {
    async request(
      method: string,
      path: GeneratedOpenApiPath | string,
      init?: {
        pathParams?: Record<string, string>;
        query?: Record<string, string | number | undefined>;
        body?: unknown;
      }
    ): Promise<unknown> {
      const rel = fillPath(path, init?.pathParams);
      const url = new URL(base + (rel.startsWith('/') ? rel : `/${rel}`));
      for (const [k, v] of Object.entries(init?.query ?? {})) {
        if (v === undefined) continue;
        url.searchParams.set(k, String(v));
      }
      const headers: Record<string, string> = {
        Authorization: `Bearer ${opts.getToken()}`,
        Accept: 'application/json',
      };
      const hasBody = init?.body !== undefined && method.toUpperCase() !== 'GET';
      if (hasBody) headers['Content-Type'] = 'application/json';
      const res = await fetch(url.toString(), {
        method: method.toUpperCase(),
        headers,
        body: hasBody ? JSON.stringify(init?.body) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${method} ${rel}`);
      }
      return json;
    },
  };
}

export type GeneratedClient = ReturnType<typeof createGeneratedClient>;
