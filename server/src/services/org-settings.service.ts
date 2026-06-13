import { z } from 'zod';

const PinnedPackSchema = z.object({
  vendor: z.string().min(1).max(64),
  file: z.string().min(1).max(200),
  updated: z.string().max(64).optional(),
});

export const OrgSettingsSchema = z
  .object({
    defaultCatalogChannel: z.string().max(64).optional().nullable(),
    defaultCatalogRegion: z.string().max(64).optional().nullable(),
    pinnedVendorHardware: z.array(PinnedPackSchema).max(32).optional(),
    /**
     * T-W11a — pack JSON filenames under `integrations/vendor-hardware` that
     * this org has **unsubscribed** from (hidden in catalog / store; not deleted).
     */
    hiddenVendorHardwarePackFiles: z.array(z.string().min(1).max(240)).max(32).optional(),
    /**
     * BI-C2 — optional per-pack absolute URLs for signed vendor manifests
     * (merged over `VENDOR_REGISTRY_PACK_URLS` when an admin runs registry sync).
     */
    vendorRegistryPackUrls: z
      .record(z.string().min(1).max(240), z.string().min(12).max(2048))
      .optional()
      .refine((r) => !r || Object.keys(r).length <= 24, 'at most 24 vendorRegistryPackUrls entries'),
    /** Presets for admin/catalog matrix pickers (Phase C). */
    catalogChannelOptions: z.array(z.string().max(64)).max(50).optional(),
    catalogRegionOptions: z.array(z.string().max(64)).max(50).optional(),
    /** Phase 3.4 — org-subscribed marketplace asset pack ids. */
    subscribedAssetPackIds: z.array(z.string().min(1).max(128)).max(32).optional(),
  })
  .strict();

export type OrgSettings = z.infer<typeof OrgSettingsSchema>;

export function parseOrgSettings(raw: string | null | undefined): OrgSettings {
  if (!raw?.trim()) return {} as OrgSettings;
  try {
    const parsed = JSON.parse(raw) as unknown;
    const r = OrgSettingsSchema.safeParse(parsed);
    return r.success ? r.data : ({} as OrgSettings);
  } catch {
    return {} as OrgSettings;
  }
}

export function serializeOrgSettings(s: OrgSettings): string {
  return JSON.stringify(s);
}

export function mergeOrgSettings(
  existing: string | null | undefined,
  patch: Partial<OrgSettings>
): string {
  const cur = parseOrgSettings(existing);
  const merged: Record<string, unknown> = { ...cur, ...patch };
  for (const k of Object.keys(merged)) {
    if (merged[k] === null || merged[k] === undefined) delete merged[k];
  }
  const parsed = OrgSettingsSchema.safeParse(merged);
  return JSON.stringify(parsed.success ? parsed.data : cur);
}
