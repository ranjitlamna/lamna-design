import { logger } from '../logger.js';
import { opsEventsTotal } from '../metrics.js';

export type OpsDomain =
  | 'share'
  | 'work_order'
  | 'render'
  | 'cnc'
  | 'design'
  | 'quote'
  | 'mes_usage'
  | 'vendor_pack';

/**
 * Structured ops breadcrumbs (no secrets). Prefer small string keys; avoid
 * dumping request bodies or tokens.
 */
export function logOpsEvent(
  domain: OpsDomain,
  event: string,
  meta: Record<string, string | number | boolean | null | undefined> = {}
) {
  logger.info({ ops: true, domain, event, ...meta }, `[ops:${domain}] ${event}`);
  try {
    opsEventsTotal.inc({ domain, event });
  } catch {
    // tests / double-init guard
  }
}

export function logOpsWarn(
  domain: OpsDomain,
  event: string,
  meta: Record<string, string | number | boolean | null | undefined> = {}
) {
  logger.warn({ ops: true, domain, event, ...meta }, `[ops:${domain}] ${event}`);
}
