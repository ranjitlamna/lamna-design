import { createHash } from 'node:crypto';
import { canonicalizeCutlistRows, type HashableCutlistRow } from '@lamna/parametric';
import type { DesignState } from '@lamna/types';
import { buildProductionRowsFromState } from './production-cutlist.service.js';

export function hashCutlistRows(rows: HashableCutlistRow[]): string {
  return `sha256:${createHash('sha256').update(canonicalizeCutlistRows(rows)).digest('hex')}`;
}

export function hashDesignCutlist(state: DesignState): string {
  return hashCutlistRows(buildProductionRowsFromState(state));
}
