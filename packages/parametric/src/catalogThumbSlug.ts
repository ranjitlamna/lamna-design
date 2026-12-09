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
  const collection = /^built-in:decor:collection-([a-z]+)-\d+-\d+-\d+$/.exec(catalogId);
  if (collection) return '/catalog-thumbs/collections/'+collection[1]+'.svg';
  if (/^built-in:decor:(studio-|acc-|app-fridge-2d(?:-l)?$|art-(?:vanity-mirror|timber-slat-panel)$|bath-(?:pedestal-basin|close-coupled-wc|shower-column)$|lt-(?:chandelier|pendant|floor|table|task)|plant-(?:medium|foliage-pot|tabletop-haworthia)$|table-coffee-rect$|dining-draped$)/.test(catalogId)) {
    return `/furniture/previews/${catalogThumbFileSlug(catalogId)}.webp`;
  }
  return `/catalog-thumbs/${catalogThumbFileSlug(catalogId)}.webp`;
}
