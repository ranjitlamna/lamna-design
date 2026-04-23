/**
 * WS-P2-13 — scheduled vendor hardware refresh (placeholder).
 * Wire to BullMQ / cron when Redis + worker topology is standard in all envs.
 */
export async function runVendorHardwareSyncJob(): Promise<{ ok: true; note: string }> {
  return { ok: true, note: 'vendor sync stub — implement fetchers under integrations/vendor-hardware/<vendor>/' };
}
