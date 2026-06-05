import { prisma } from '../db.js';

/**
 * Per-org branding for public share pages (Phase 11 — q4). Designed to round-
 * trip safely between admin UI and the public payload, with conservative
 * defaults so an unconfigured org renders Lamna's default look.
 */
export interface OrgBranding {
  /** Display name override (defaults to Org.name if absent). */
  displayName?: string;
  /** Public URL for a logo PNG/SVG. We don't host uploads here yet. */
  logoUrl?: string;
  /** Favicon (png/ico) URL for share pages and public tabs. */
  faviconUrl?: string;
  /** Hex `#rrggbb` for primary buttons / link accents. */
  primaryColor?: string;
  /** Hex `#rrggbb` for the page background gradient. */
  accentColor?: string;
  /** Free-text shown below the design title, e.g. "Quote valid until 30 May". */
  expiryNotice?: string;
  /** Public mailto/footer line. */
  supportEmail?: string;
  /** Phase 11 — Tagline shown in the share-page header. */
  tagline?: string;

  // Phase 12 — full white-label theme tokens. Applied across the workspace
  // (not just public share pages) via the `BrandingProvider` on the client.
  /** Hex `#rrggbb` for the surface chrome (panels, dock). */
  surfaceColor?: string;
  /** Hex `#rrggbb` for primary text. */
  foregroundColor?: string;
  /** Hex `#rrggbb` for muted text. */
  mutedForegroundColor?: string;
  /** Hex `#rrggbb` for borders / dividers. */
  borderColor?: string;
  /** Hex `#rrggbb` for destructive buttons / error toasts. */
  dangerColor?: string;
  /** CSS font-family stack, e.g. `"Inter, system-ui, sans-serif"`. */
  fontFamily?: string;
  /** Optional product name to replace "Lamna Design" across the workspace. */
  productName?: string;
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/** Normalise + strip any unexpected fields before returning to clients. */
export function sanitize(input: unknown): OrgBranding {
  if (!input || typeof input !== 'object') return {};
  const i = input as Record<string, unknown>;
  const out: OrgBranding = {};
  if (typeof i.displayName === 'string' && i.displayName.length <= 80) out.displayName = i.displayName;
  if (typeof i.logoUrl === 'string' && i.logoUrl.length <= 1024 && /^https?:\/\//.test(i.logoUrl))
    out.logoUrl = i.logoUrl;
  if (typeof i.faviconUrl === 'string' && i.faviconUrl.length <= 1024 && /^https?:\/\//.test(i.faviconUrl))
    out.faviconUrl = i.faviconUrl;
  if (typeof i.primaryColor === 'string' && HEX_RE.test(i.primaryColor)) out.primaryColor = i.primaryColor;
  if (typeof i.accentColor === 'string' && HEX_RE.test(i.accentColor)) out.accentColor = i.accentColor;
  if (typeof i.expiryNotice === 'string' && i.expiryNotice.length <= 240) out.expiryNotice = i.expiryNotice;
  if (typeof i.supportEmail === 'string' && i.supportEmail.length <= 120 && i.supportEmail.includes('@'))
    out.supportEmail = i.supportEmail;
  if (typeof i.tagline === 'string' && i.tagline.length <= 200) out.tagline = i.tagline;
  if (typeof i.surfaceColor === 'string' && HEX_RE.test(i.surfaceColor)) out.surfaceColor = i.surfaceColor;
  if (typeof i.foregroundColor === 'string' && HEX_RE.test(i.foregroundColor))
    out.foregroundColor = i.foregroundColor;
  if (typeof i.mutedForegroundColor === 'string' && HEX_RE.test(i.mutedForegroundColor))
    out.mutedForegroundColor = i.mutedForegroundColor;
  if (typeof i.borderColor === 'string' && HEX_RE.test(i.borderColor)) out.borderColor = i.borderColor;
  if (typeof i.dangerColor === 'string' && HEX_RE.test(i.dangerColor)) out.dangerColor = i.dangerColor;
  if (typeof i.fontFamily === 'string' && i.fontFamily.length <= 200 && !/[<>;{}]/.test(i.fontFamily))
    out.fontFamily = i.fontFamily;
  if (typeof i.productName === 'string' && i.productName.length <= 80) out.productName = i.productName;
  return out;
}

export async function getBranding(orgId: string): Promise<OrgBranding> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const org = await (prisma as any).org.findUnique({
    where: { id: orgId },
    select: { branding: true, name: true },
  });
  if (!org) return {};
  let parsed: OrgBranding = {};
  if (org.branding) {
    try {
      parsed = sanitize(JSON.parse(org.branding));
    } catch {
      parsed = {};
    }
  }
  if (!parsed.displayName) parsed.displayName = org.name;
  return parsed;
}

export async function setBranding(orgId: string, input: OrgBranding): Promise<OrgBranding> {
  const clean = sanitize(input);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (prisma as any).org.update({
    where: { id: orgId },
    data: { branding: JSON.stringify(clean) },
  });
  return getBranding(orgId);
}
