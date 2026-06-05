/**
 * BI-C1 — filesystem-safe slug for `packages/parametric/assets/thumbs/<slug>.webp`
 * and the same basename under `web/public/catalog-thumbs/` (served as `/catalog-thumbs/<slug>.webp`).
 */
export function catalogThumbFileSlug(catalogId: string): string {
  const s = catalogId
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 180);
  return s.length > 0 ? s : 'sku';
}

/** Root-relative URL the web app serves for a catalog id. */
export function catalogThumbWebPath(catalogId: string): string {
  return `/catalog-thumbs/${catalogThumbFileSlug(catalogId)}.webp`;
}
