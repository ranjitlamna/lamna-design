export const CATALOG_FOCUS_EVENT = 'lamna:catalog-focus';

export type CatalogFocusDetail = {
  groupSlug?: string;
  sectionSlug?: string;
};

export function dispatchCatalogFocus(detail: CatalogFocusDetail) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(CATALOG_FOCUS_EVENT, { detail }));
}

export function openHardwareCatalog() {
  dispatchCatalogFocus({ groupSlug: 'hardware', sectionSlug: 'all' });
}

export function openFinishesCatalog() {
  dispatchCatalogFocus({ groupSlug: 'finishes', sectionSlug: 'all' });
}
