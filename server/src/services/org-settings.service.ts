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
    /** Presets for admin/catalog matrix pickers (Phase C). */
    catalogChannelOptions: z.array(z.string().max(64)).max(50).optional(),
    catalogRegionOptions: z.array(z.string().max(64)).max(50).optional(),
  })
  .strict();

export type OrgSettings = z.infer<typeof OrgSettingsSchema>;

export function parseOrgSettings(raw: string | null | undefined): OrgSettings {
  if (!raw?.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    const r = OrgSettingsSchema.safeParse(parsed);
    return r.success ? r.data : {};
  } catch {
    return {};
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
