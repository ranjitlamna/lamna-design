export { rowToPgmx, buildMachineCamCsv, type CncFormatOpts } from '@lamna/cutlist-engine';
// Machining DSL (bore/dado/system32) moved to `@lamna/cutlist-engine`
// (ADR-0001 / Phase 0.2); imported for local use and re-exported for API
// stability.
import {
  parseMachiningOps,
  parsedMachiningToOps,
  machiningOpsToInfo,
  type PanelBore,
  type PanelDado,
  type PanelSystem32,
  type ParsedMachining,
} from '@lamna/cutlist-engine';
export { parseMachiningOps, parsedMachiningToOps, machiningOpsToInfo };
export type { PanelBore, PanelDado, PanelSystem32, ParsedMachining };

/** Formats supported by `POST /cnc/bundle` (server) and listed for operators. */
export const CNC_BUNDLE_FORMATS = [
  'cix',
  'mpr',
  'pgmx',
  'csv',
  'xxl',
  'felder',
  'gcode',
  'ban',
  'tcn',
] as const;
export type CncBundleFormat = (typeof CNC_BUNDLE_FORMATS)[number];

export function isCncBundleFormat(s: string): s is CncBundleFormat {
  return (CNC_BUNDLE_FORMATS as readonly string[]).includes(s);
}

