import type { Tool } from '../stores/workspace.store';

/** Tools a sales-mode dealer may use (C5). No CAD trim/fillet/massing. */
export const SALES_TOOL_IDS: ReadonlySet<Tool> = new Set([
  'select',
  'move',
  'wall',
  'arc-wall',
  'door',
  'window',
  'furnish',
  'measure',
  'pan',
  'zoom',
  'orbit',
]);

export function envForcesSalesMode(raw: string | undefined): boolean {
  const v = (raw ?? '').trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'yes';
}

export function isSalesMode(storeFlag: boolean, envRaw?: string): boolean {
  return storeFlag || envForcesSalesMode(envRaw);
}
