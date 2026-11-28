import { knownEdgeTapeGaugeMm, parseEdgeTape } from '@lamna/cutlist-engine';
import type { CatalogAccessoryRef, CutlistRow, Module, ProjectSheet, Worktop } from '@lamna/types';
import { isSlidingWardrobe, slidingWardrobeLayout, splitBackJoint } from './carcassConstruction.js';
import { paperMillimetresAtScale } from './planDrawScale.js';
import { sensysArticle } from './manufacturerFittings.js';
import { slidingKitSku } from './issueEnvelope.js';

/** Clear rectangular room area. 3600 × 3000 mm is 10.8 m². */
export function clearAreaM2(widthMm: number, depthMm: number): number {
  return (widthMm * depthMm) / 1_000_000;
}

/** 1:50 prints 1000 mm as 20 mm on the paper. */
export function controlPrintMm(worldMm: number, scale: number): number {
  return paperMillimetresAtScale(worldMm, scale);
}

export interface HardwareDrillDecision {
  sku: string;
  status: 'qualified' | 'unresolved';
  reason: string;
  holes: NonNullable<NonNullable<CatalogAccessoryRef['hardwareVariant']>['holes']>;
  face: string;
}

const PURCHASED_ROLES = new Set(['hinge', 'runner', 'slide', 'sliding-system']);

export interface HardwarePanelBounds {
  panel: string;
  widthMm: number;
  lengthMm: number;
  thickMm: number;
  handedness?: 'left' | 'right';
}

function holeFits(panel: HardwarePanelBounds, hole: { xMm: number; yMm: number; diameterMm: number; depthMm: number }): string | undefined {
  const radius = hole.diameterMm / 2;
  if (hole.xMm - radius < 0 || hole.xMm + radius > panel.widthMm) return 'x is outside the panel';
  if (hole.yMm - radius < 0 || hole.yMm + radius > panel.lengthMm) return 'y is outside the panel';
  if (hole.depthMm > panel.thickMm) return 'depth exceeds the panel';
  return undefined;
}

/** A catalogue name is not a hole table. Qualified drilling requires a bound signed sheet. */
export function hardwareDrillDecision(ref: CatalogAccessoryRef, panel?: HardwarePanelBounds): HardwareDrillDecision | undefined {
  if (!PURCHASED_ROLES.has(ref.role ?? '')) return undefined;
  const sku = ref.hardwareSku ?? ref.catalogItemId;
  const variant = ref.hardwareVariant;
  const holes = variant?.holes ?? [];
  const sheets = variant?.sheets ?? [];
  const unresolved = (reason: string): HardwareDrillDecision => ({ sku, status: 'unresolved', holes: [], face: 'F', reason });
  if (ref.qualification === 'unresolved' || sheets.length === 0) {
    return unresolved(`${sku} is unresolved. Attach the signed manufacturer sheet before issue. Drilling is not taken from the catalogue name.`);
  }
  if (!variant?.documentDigest) return unresolved(`${sku} has no approved document digest. Drilling stays unresolved.`);
  if (!variant.revision) return unresolved(`${sku} has no sheet revision. Drilling stays unresolved.`);
  if (!variant.datum) return unresolved(`${sku} has no hole datum. Drilling stays unresolved.`);
  if (!variant.targetPart) return unresolved(`${sku} is not bound to a part. Drilling stays unresolved.`);
  if (!variant.face) return unresolved(`${sku} is not bound to a face. Drilling stays unresolved.`);
  if (!variant.handedness) return unresolved(`${sku} has no handedness. Drilling stays unresolved.`);
  if (holes.length === 0) return unresolved(`${sku} has a sheet and no hole table. Drilling stays unresolved.`);
  if (panel && variant.targetPart !== panel.panel) {
    return unresolved(`${sku} is bound to ${variant.targetPart}, not ${panel.panel}. Drilling stays unresolved.`);
  }
  if (panel?.handedness && variant.handedness !== 'either' && variant.handedness !== panel.handedness) {
    return unresolved(`${sku} is a ${variant.handedness}-hand table on a ${panel.handedness}-hand part. Drilling stays unresolved.`);
  }
  if (panel) {
    for (const hole of holes) {
      const problem = holeFits(panel, hole);
      if (problem) return unresolved(`${sku} hole ${problem}. Drilling stays unresolved.`);
    }
  }
  return {
    sku,
    status: 'qualified',
    holes,
    face: variant.face,
    reason: `${sku} revision ${variant.revision} uses the signed hole table on ${variant.targetPart} face ${variant.face}.`,
  };
}

export function unresolvedHardwareMessages(mod: Pick<Module, 'id' | 'catalogAccessoryRefs'>): string[] {
  const refs = mod.catalogAccessoryRefs ?? [];
  const lines: string[] = [];
  for (const role of ['hinge', 'runner', 'slide', 'sliding-system']) {
    const matches = refs.filter(ref => ref.role === role);
    const assigned = role === 'hinge' && matches.every(ref => ref.hingeMounts?.length === (ref.qty ?? 1) &&
      sensysArticle({catalogItemId:ref.catalogItemId, sku:ref.hardwareSku,brand:ref.hardwareVariant?.brand}));
    if (matches.length > 1 && !assigned) {
      lines.push(`${mod.id}: ${matches.map(ref => ref.hardwareSku ?? ref.catalogItemId).join(', ')} has an ambiguous ${role} binding. Drilling stays unresolved.`);
    }
  }
  return lines.concat(refs.flatMap(ref => {
    const decision = hardwareDrillDecision(ref);
    return decision?.status === 'unresolved' ? [`${mod.id}: ${decision.reason}`] : [];
  }));
}

/** Shoe, mesh, pantry, and sink lines the fitter reads on the issued sheet. */
export function installDetailLines(mod: Pick<Module, 'id' | 'mechanismNote' | 'shutterGapMm' | 'ventNote' | 'meshDrawer' | 'innerFinish' | 'skirtingSpec' | 'installationImageRemoved'>): string[] {
  const lines: string[] = [];
  if (mod.mechanismNote?.trim()) lines.push(`Mechanism ${mod.mechanismNote.trim()}`);
  if (mod.shutterGapMm != null) lines.push(`Shutter gap ${mod.shutterGapMm} mm`);
  if (mod.meshDrawer) lines.push('Mesh drawer on this unit');
  if (mod.ventNote?.trim()) lines.push(`Vents ${mod.ventNote.trim()}`);
  if (mod.innerFinish?.trim()) lines.push(`Inside finish ${mod.innerFinish.trim()} on this unit only`);
  if (mod.installationImageRemoved) lines.push('Installation image was deleted. Attach it again before issue.');
  return lines;
}

export function worktopFitLines(top: Pick<Worktop, 'waterStopMm' | 'insetFromFrontMm' | 'retainedSlabMm' | 'fixingInstruction' | 'edgeProfile'>): string[] {
  const lines: string[] = [];
  if (top.retainedSlabMm != null) lines.push(`Retained slab ${top.retainedSlabMm} mm in front of the bowl`);
  if (top.waterStopMm != null) lines.push(`Front water stop ${top.waterStopMm} mm`);
  if (top.insetFromFrontMm != null) lines.push(`Sink inset ${top.insetFromFrontMm} mm from the finished front edge`);
  if (top.fixingInstruction?.trim()) lines.push(`Fixing ${top.fixingInstruction.trim()}`);
  else if (top.waterStopMm != null || top.insetFromFrontMm != null) lines.push(`Worktop edge: ${top.edgeProfile}`);
  return lines;
}

export function servicePointLines(points: Array<{ id: string; kind: string; heightAboveFinishedFloorMm: number; note?: string }> | undefined): string[] {
  return (points ?? []).map(point => {
    const note = point.note?.trim() ? `, ${point.note.trim()}` : '';
    return `Service ${point.kind} ${point.id} at ${point.heightAboveFinishedFloorMm} mm above finished floor${note}`;
  });
}

export function sheetPageIdentity(room: string, sheet: string, revision: string | undefined, scale: string): string {
  return [room, sheet, revision ? `Rev ${revision}` : 'Rev —', scale].join(' · ');
}

/** Changing the inside face does not change the decorative face. */
export function faceChange(before: { material?: string; innerFinish?: string }, after: { material?: string; innerFinish?: string }): Array<'decorative' | 'inside'> {
  const changed: Array<'decorative' | 'inside'> = [];
  if ((before.material ?? '') !== (after.material ?? '')) changed.push('decorative');
  if ((before.innerFinish ?? '') !== (after.innerFinish ?? '')) changed.push('inside');
  return changed;
}

export function catalogCommitBlock(item: { name: string; status?: 'qualified' | 'unresolved' | 'retired' }): string | undefined {
  if (item.status === 'unresolved') return `${item.name} is not on the purchasing list. Choose another variant before placing it.`;
  if (item.status === 'retired') return `${item.name} is retired. Historical issues keep it. New placements are blocked.`;
  return undefined;
}

/** A manufacturing size that moved by more than 0.5 mm must be approved again. */
export function manufacturingReapprovals(
  issued: Array<{ id: string; width: number; height: number; depth: number }>,
  live: Array<{ id: string; width: number; height: number; depth: number }>,
): string[] {
  const next = new Map(live.map((mod) => [mod.id, mod]));
  const lines: string[] = [];
  for (const before of issued) {
    const after = next.get(before.id);
    if (!after) continue;
    for (const field of ['width', 'height', 'depth'] as const) {
      if (reapprovalRequired(before[field], after[field])) {
        lines.push(`${before.id} ${field} changed from ${before[field]} mm to ${after[field]} mm. Reapproval required.`);
      }
    }
  }
  return lines;
}

/** Hold one material and thickness when its grain directions disagree. */
export function grainHoldForRows(rows: Array<{ material?: string; thick?: number; grain?: string }>): string | undefined {
  const groups = new Map<string, string[]>();
  for (const row of rows) {
    const key = `${row.material ?? ''}|${row.thick ?? ''}`;
    const grains = groups.get(key) ?? [];
    grains.push(row.grain ?? 'none');
    groups.set(key, grains);
  }
  for (const grains of groups.values()) {
    const reason = grainHoldReason(grains);
    if (reason) return reason;
  }
  return undefined;
}

export function wardrobeExportBlocks(mod: Pick<Module, 'id' | 'catalogItemId' | 'slidingFront' | 'catalogAccessoryRefs' | 'width' | 'depth' | 'thick' | 'backJoint' | 'drawers'>): string[] {
  if (!isSlidingWardrobe(mod)) return [];
  const blocks: string[] = [];
  if (!slidingWardrobeLayout(mod)) blocks.push(`${mod.id}: the sliding opening cannot fit the doors. Export is blocked.`);
  if (mod.backJoint && !splitBackJoint(mod)) blocks.push(`${mod.id}: the back has no supported joint. Export is blocked.`);
  if (!slidingKitSku(mod)) blocks.push(`${mod.id}: select a qualified track. Export is blocked.`);
  return blocks;
}

function bandMm(token: string | undefined): number {
  return knownEdgeTapeGaugeMm(token);
}

/** Finished sizes are after banding. The blank adds the edge thickness on each banded side. */
export function partReconciliation(row: Pick<CutlistRow, 'panel' | 'length' | 'width' | 'thick' | 'copies' | 'qty' | 'grain' | 'f' | 'b' | 'l' | 'r' | 'info' | 'moduleId' | 'material'> & { excluded?: boolean }) {
  const tapes = [row.f, row.b, row.l, row.r].map(parseEdgeTape);
  const unknown = tapes.find((tape): tape is { ok: false; reason: string } => !tape.ok);
  return {
    part: row.panel,
    moduleId: row.moduleId,
    material: row.material,
    sawLengthMm: row.length - bandMm(row.l) - bandMm(row.r),
    sawWidthMm: row.width - bandMm(row.f) - bandMm(row.b),
    finishedLengthMm: row.length,
    finishedWidthMm: row.width,
    blankLengthMm: row.length + bandMm(row.l) + bandMm(row.r),
    blankWidthMm: row.width + bandMm(row.f) + bandMm(row.b),
    thickMm: row.thick,
    grain: row.grain ?? 'none',
    quantity: Math.max(1, row.copies) * Math.max(1, row.qty ?? 1),
    boring: row.info?.includes('signed manufacturer sheet required') ? 'unresolved' : row.info?.includes('bore') ? 'machining on the row' : 'none recorded',
    excluded: row.excluded === true,
    ...(unknown ? { tape: unknown.reason } : {}),
  };
}

/**
 * Issued blank adds the gauge. The nest, DXF outline, and saw command use the finished size minus that gauge.
 * For one 2 mm band the two figures differ by 4 mm. That is the same gauge added and subtracted. No trim pass converts one into the other.
 */
export function labelCutLines(row: Parameters<typeof partReconciliation>[0]): {
  finishedMm: { length: number; width: number };
  issuedBlankMm: { length: number; width: number };
  nestedCutMm: { length: number; width: number };
  lines: string[];
} {
  const trace = partReconciliation(row);
  if (trace.tape) throw new Error(trace.tape);
  const nestedCutMm = {
    length: trace.sawLengthMm,
    width: trace.sawWidthMm,
  };
  return {
    finishedMm: { length: trace.finishedLengthMm, width: trace.finishedWidthMm },
    issuedBlankMm: { length: trace.blankLengthMm, width: trace.blankWidthMm },
    nestedCutMm,
    lines: [
      `Saw command ${nestedCutMm.length} × ${nestedCutMm.width} mm`,
      `Finished ${trace.finishedLengthMm} × ${trace.finishedWidthMm} mm`,
      `Issue blank ${trace.blankLengthMm} × ${trace.blankWidthMm} mm is not a saw cut`,
    ],
  };
}

export function partTraceFailure(
  row: Parameters<typeof partReconciliation>[0],
  issued: { blankLengthMm: number; blankWidthMm: number; quantity: number; grain: string },
): string | undefined {
  const trace = partReconciliation(row);
  const problems: string[] = [];
  if (trace.tape) problems.push(trace.tape);
  if (trace.sawWidthMm <= 0 || trace.sawLengthMm <= 0) problems.push('edge tape consumes the complete saw dimension');
  if (trace.excluded) problems.push('excluded part is in the issue');
  if (trace.blankLengthMm !== issued.blankLengthMm) problems.push(`blank length ${trace.blankLengthMm} mm does not match issued ${issued.blankLengthMm} mm`);
  if (trace.blankWidthMm !== issued.blankWidthMm) problems.push(`blank width ${trace.blankWidthMm} mm does not match issued ${issued.blankWidthMm} mm`);
  if (trace.quantity !== issued.quantity) problems.push(`quantity ${trace.quantity} does not match issued ${issued.quantity}`);
  if (trace.grain !== issued.grain) problems.push(`grain ${trace.grain} does not match issued ${issued.grain}`);
  if (trace.boring === 'unresolved') problems.push('boring is unresolved');
  return problems.length ? `${trace.part}: ${problems.join('; ')}` : undefined;
}

/** Stable manufacturing text. Timestamps are not part of the key. */
export function manufacturingContentKey(pieces: Array<{ copyId: string; material: string; lengthMm: number; widthMm: number; blankLengthMm?: number; blankWidthMm?: number; grain?: string }>): string {
  return pieces.map(piece => [piece.copyId, piece.material, piece.lengthMm, piece.widthMm, piece.blankLengthMm ?? '', piece.blankWidthMm ?? '', piece.grain ?? ''].join('|')).join('\n');
}

export function retiredLabelDisposition(scannedRevision: number, issuedRevisions: number[]): string {
  const issued = [...new Set(issuedRevisions)].sort((a, b) => a - b);
  const replacement = [...issued].reverse().find(revision => revision !== scannedRevision);
  const issuedText = issued.join(', ') || 'none';
  const replacementText = replacement == null ? '' : ` Replacement is revision ${replacement}.`;
  return `Retired label from revision ${scannedRevision}. Issued revision ${issuedText}.${replacementText} Do not cut another copy.`;
}

export function recoveryGap(acknowledgedRevision: number, localRevision: number) {
  return {
    acknowledgedRevision,
    laterLocalEdits: Math.max(0, localRevision - acknowledgedRevision),
  };
}

export function describeFieldConflict(field: string, local: unknown, shared: unknown): string | undefined {
  if (Object.is(local, shared)) return undefined;
  return `${field} conflict. This session had ${String(local)}. The shared value is ${String(shared)}.`;
}

export function grainHoldReason(grains: string[]): string | undefined {
  if (grains.length >= 2 && new Set(grains).size > 1) {
    return 'Mirrored veneer grain does not match. The pattern is held until the operator accepts it.';
  }
  return undefined;
}

export function changedStockPieces(before: Array<{ copyId: string; materialId?: number }>, after: Array<{ copyId: string; materialId?: number }>): string[] {
  const next = new Map(after.map(piece => [piece.copyId, piece.materialId]));
  return before.filter(piece => next.has(piece.copyId) && next.get(piece.copyId) !== piece.materialId).map(piece => piece.copyId);
}

export function reapprovalRequired(issuedMm: number, liveMm: number): boolean {
  return Math.abs(issuedMm - liveMm) > 0.5;
}

export function factoryFailure(input: { stage: string; room: string; unit: string; part: string; supplier: string; revision: string | number; action: string }): string {
  return `${input.stage} failed for ${input.room}, ${input.unit}, ${input.part}. Supplier ${input.supplier}. Revision ${input.revision}. ${input.action} This is not an accepted factory issue.`;
}

export interface ReleaseTrace {
  schema: 'lamna.release.v1';
  designVersion: string;
  parametricVersion: string;
  cutlistEngineVersion: string;
  git: string;
  releaseKey?: string;
}

export function releaseTrace(input: Omit<ReleaseTrace, 'schema'>): ReleaseTrace {
  return { schema: 'lamna.release.v1', ...input };
}
