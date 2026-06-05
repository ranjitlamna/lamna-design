/**
 * Designer-facing work-order / production URLs (IV-Q2).
 * Server still owns artifacts; the portal is the manifest entry point.
 */
export const PRODUCTION_PORTAL_PATH = '/production';

export function workOrderFocusUrl(workOrderId: string): string {
  return `${PRODUCTION_PORTAL_PATH}?wo=${encodeURIComponent(workOrderId)}`;
}
