import { describe, expect, it } from 'vitest';
import type { CutlistRow, Module, Space } from '@lamna/types';
import { applySheetSchedule } from './boardStock.js';
import { collectFloorRollouts } from './floorRollouts.js';
import { applyHardwareMachiningToModuleRows } from './hardwareMachining.js';
import { roomIssueConflicts } from './layoutConflicts.js';
import {
  catalogCommitBlock,
  changedStockPieces,
  grainHoldForRows,
  manufacturingReapprovals,
  clearAreaM2,
  controlPrintMm,
  describeFieldConflict,
  faceChange,
  factoryFailure,
  grainHoldReason,
  hardwareDrillDecision,
  labelCutLines,
  manufacturingContentKey,
  partReconciliation,
  partTraceFailure,
  reapprovalRequired,
  recoveryGap,
  releaseTrace,
  retiredLabelDisposition,
  sheetPageIdentity,
} from './parityPilot.js';
import { panelsOf } from './panelsOf.js';
import { buildSchedule, insideFacePurchaseM2 } from './schedules.js';

const sheet = {
  projectId: 2, materialId: 9, catalogueName: 'Oak / Ash BWR', finish: 'Oak', core: 'BWR' as const,
  thick: 18, width: 1525, length: 3050, hasGrain: false,
};

const row = (over: Partial<CutlistRow> = {}): CutlistRow => ({
  panel: 'Side-L', length: 720, width: 560, thick: 18, copies: 1, material: 'Oak', f: '2', b: '0', l: '1', r: '0', info: '', ...over,
});

describe('parity pilot checks', () => {
  it('measures the trial room and the 1:50 control', () => {
    expect(clearAreaM2(3600, 3000)).toBeCloseTo(10.8);
    expect(clearAreaM2(4200, 3000)).toBeCloseTo(12.6);
    expect(controlPrintMm(1000, 50)).toBe(20);
    expect(controlPrintMm(5000, 50)).toBe(100);
  });

  it('keeps two equal-finish sheets distinct and stops a withdrawn sheet', () => {
    const compact = { ...sheet, materialId: 10, width: 1220, length: 2440 };
    const pinned = applySheetSchedule([
      { ...row(), finishMaterial: 'Oak', stockCore: 'BWR', stockSelection: compact },
    ], [sheet, compact]);
    expect(pinned[0]!.stockSelection).toEqual(compact);
    const withdrawn = applySheetSchedule([
      { ...row(), finishMaterial: 'Oak', stockCore: 'BWR', stockSelection: { ...compact, withdrawn: true } },
    ], [sheet]);
    expect(withdrawn[0]!.stockSelection).toBeUndefined();
    expect(changedStockPieces([{ copyId: 'a#1', materialId: 10 }], [{ copyId: 'a#1', materialId: 9 }])).toEqual(['a#1']);
  });

  it('does not drill a named hinge from the catalogue name', () => {
    const ref = { catalogItemId: 'BLUM-110', role: 'hinge' as const };
    expect(hardwareDrillDecision(ref)?.status).toBe('unresolved');
    const mod: Module = {
      id: 'm1', type: 'base', x: 0, y: 0, width: 600, height: 720, depth: 560, thick: 18,
      shelves: 0, drawers: 0, material: 'White', catalogAccessoryRefs: [ref],
    };
    const [cut] = applyHardwareMachiningToModuleRows([row({ panel: 'Shutter', width: 564, length: 700 })], mod);
    expect(cut?.info).toContain('signed manufacturer sheet');
    expect(cut?.info).not.toContain('d=35');
    const room = { id: 'k', name: 'Kitchen', walls: [], modules: [mod] } as Space;
    expect(roomIssueConflicts(room).join(' ')).toContain('BLUM-110');
  });

  it('stops a synthetic sheet on the wrong part, the opposite hand, and two runners', () => {
    const sheets = [{ fileName: 'synthetic.pdf', url: '/uploads/1/hardware-specs/synthetic.pdf' }];
    const holes = [{ xMm: 32, yMm: 100, diameterMm: 35, depthMm: 13 }];
    const variant = {
      typeId: 1, sizeId: 1, name: 'Synthetic', sizeLabel: '110', revision: 'SYN-1',
      datum: 'front-bottom-left', documentDigest: 'a'.repeat(64), face: 'F', holes, sheets,
    };
    const panel = { panel: 'Shutter', widthMm: 564, lengthMm: 700, thickMm: 18, handedness: 'left' as const };
    expect(hardwareDrillDecision({
      catalogItemId: 'SYN', role: 'hinge', hardwareSku: 'SYN', qualification: 'qualified',
      hardwareVariant: { ...variant, handedness: 'left', targetPart: 'Side' },
    }, panel)?.reason).toContain('not Shutter');
    expect(hardwareDrillDecision({
      catalogItemId: 'SYN', role: 'hinge', hardwareSku: 'SYN', qualification: 'qualified',
      hardwareVariant: { ...variant, handedness: 'right', targetPart: 'Shutter' },
    }, panel)?.reason).toContain('right-hand');
    const runner = (sku: string) => ({
      catalogItemId: sku, role: 'runner', hardwareSku: sku, qualification: 'qualified' as const,
      hardwareVariant: { ...variant, handedness: 'either' as const, targetPart: 'Drawer Front 1' },
    });
    const drawer: Module = {
      id: 'd1', type: 'base', x: 0, y: 0, width: 600, height: 720, depth: 560, thick: 18,
      shelves: 0, drawers: 1, material: 'White', catalogAccessoryRefs: [runner('RUN-A'), runner('RUN-B')],
    };
    const [front] = applyHardwareMachiningToModuleRows([row({ panel: 'Drawer Front 1', width: 564, length: 140 })], drawer);
    expect(front?.info).toContain('ambiguous');
    expect(front?.info).not.toContain('bore');
  });

  it('separates an inside-face change from the decorative face', () => {
    expect(faceChange({ material: 'Oak', innerFinish: 'White' }, { material: 'Oak', innerFinish: 'Grey' })).toEqual(['inside']);
    const cabinet = {
      id: 'pantry', type: 'base' as const, x: 0, y: 0, width: 600, height: 720, depth: 560, thick: 18,
      shelves: 0, drawers: 0, material: 'Oak', innerFinish: 'White laminate',
    };
    const rows = buildSchedule({ kind: 'finish', rooms: [{ id: 'r', name: 'Kitchen', walls: [], modules: [cabinet, { ...cabinet, id: 'other', innerFinish: 'Grey' }] }] });
    const insides = rows.map(item => item.cells.find(cell => cell.key === 'Inside finish')?.value);
    expect(insides).toContain('White laminate');
    expect(insides).toContain('Grey');
    expect(rows.every(item => item.cells.some(cell => cell.key === 'Panel finish' && cell.value === 'Oak'))).toBe(true);
    const solids = panelsOf(cabinet);
    const interior = solids.filter(panel => panel.role !== 'shutter' && panel.role !== 'drawer-front' && panel.role !== 'front');
    const expected = Math.round(interior.reduce((sum, panel) => sum + panel.width * panel.length, 0)) / 1_000_000;
    expect(insideFacePurchaseM2(cabinet)).toBe(expected);
    expect(insideFacePurchaseM2({ ...cabinet, innerFinish: 'Grey laminate' })).toBe(expected);
    expect(expected).toBeGreaterThan(0);
    expect(solids.some(panel => panel.role === 'shutter')).toBe(true);
    const area = rows.find(item => item.cells.some(cell => cell.key === 'Inside finish' && cell.value === 'White laminate'));
    expect(area?.cells.find(cell => cell.key === 'Inside face (m2)')?.value).toBe(expected);
    const boq = buildSchedule({ kind: 'boq', rooms: [{ id: 'r', name: 'Kitchen', walls: [], modules: [{ ...cabinet, innerFinish: 'Grey laminate' }] }] });
    expect(boq.some(item => item.cells.some(cell => cell.key === 'Material' && cell.value === 'Oak'))).toBe(true);
    expect(boq.every(item => item.cells.every(cell => cell.value !== 'Grey laminate'))).toBe(true);
  });

  it('keeps an upper-floor room off the ground floor', () => {
    const kitchen = { id: 'kit', name: 'Kitchen', walls: [], modules: [] };
    const bedroom = { id: 'bed', name: 'Bedroom', walls: [], modules: [] };
    const floors = collectFloorRollouts({
      designName: 'Trial',
      rooms: [bedroom],
      activeFloorId: 'f2',
      floors: [
        { id: 'f1', name: 'Ground', elevation: 0, height: 3000, rooms: [kitchen] },
        { id: 'f2', name: 'First', elevation: 3000, height: 3000, rooms: [bedroom] },
      ],
    } as never);
    expect(floors.find(floor => floor.floorId === 'f1')?.rooms.map(room => room.id)).toEqual(['kit']);
    expect(floors.find(floor => floor.floorId === 'f2')?.rooms.map(room => room.id)).toEqual(['bed']);
  });

  it('records factory, label, grain, and recovery decisions', () => {
    const part = partReconciliation(row());
    expect(part.blankLengthMm).toBe(721);
    expect(part.blankWidthMm).toBe(562);
    expect(retiredLabelDisposition(1, [2])).toContain('Do not cut another copy');
    expect(recoveryGap(4, 6).laterLocalEdits).toBe(2);
    expect(describeFieldConflict('width', 600, 640)).toContain('conflict');
    expect(grainHoldReason(['length', 'width'])).toContain('held');
    expect(reapprovalRequired(600, 640)).toBe(true);
    expect(reapprovalRequired(600, 600.2)).toBe(false);
    expect(manufacturingReapprovals(
      [{ id: 'base', width: 600, height: 720, depth: 560 }],
      [{ id: 'base', width: 640, height: 720, depth: 560.2 }],
    )).toEqual(['base width changed from 600 mm to 640 mm. Reapproval required.']);
    expect(grainHoldForRows([
      { material: 'Oak', thick: 18, grain: 'length' },
      { material: 'Oak', thick: 18, grain: 'width' },
      { material: 'White', thick: 18, grain: 'none' },
    ])).toContain('held');
    expect(catalogCommitBlock({ name: 'Old hinge', status: 'retired' })).toContain('retired');
    expect(factoryFailure({
      stage: 'Labels', room: 'Kitchen', unit: 'Unit 01', part: 'Side-L', supplier: 'Oak', revision: 'B', action: 'Retry the same issue.',
    })).toContain('not an accepted factory issue');
    expect(sheetPageIdentity('Kitchen', 'A-201', 'B', 'SCALE 1:50')).toContain('Rev B');
    expect(releaseTrace({ designVersion: '0.0.0', parametricVersion: '0.1.0', cutlistEngineVersion: '0.1.0', git: 'unpinned' }).schema).toBe('lamna.release.v1');
    expect(retiredLabelDisposition(1, [1, 2])).toContain('Replacement is revision 2');
  });

  it('binds a synthetic hole table to one part and face, and blocks a bad table', () => {
    const sheets = [{ fileName: 'synthetic.pdf', url: '/uploads/1/hardware-specs/synthetic.pdf' }];
    const variant = {
      typeId: 1, sizeId: 1, name: 'Synthetic cup hinge', sizeLabel: '110', revision: 'SYN-1',
      datum: 'front-bottom-left', documentDigest: 'ab'.repeat(32), handedness: 'either' as const,
      targetPart: 'Shutter', face: 'F', holes: [{ xMm: 32, yMm: 100, diameterMm: 35, depthMm: 13 }], sheets,
    };
    const ref = { catalogItemId: 'SYN-HINGE', role: 'hinge' as const, hardwareSku: 'SYN-HINGE', qualification: 'qualified' as const, hardwareVariant: variant };
    const panel = { panel: 'Shutter', widthMm: 564, lengthMm: 700, thickMm: 18, handedness: 'left' as const };
    expect(hardwareDrillDecision(ref, panel)?.status).toBe('qualified');
    expect(hardwareDrillDecision({ ...ref, hardwareVariant: { ...variant, documentDigest: undefined } }, panel)?.reason).toContain('document digest');
    expect(hardwareDrillDecision({ ...ref, hardwareVariant: { ...variant, holes: [{ xMm: 2, yMm: 100, diameterMm: 35, depthMm: 13 }] } }, panel)?.reason).toContain('outside the panel');
    const mod: Module = {
      id: 'm-syn', type: 'base', x: 0, y: 0, width: 600, height: 720, depth: 560, thick: 18,
      shelves: 0, drawers: 0, material: 'White', catalogAccessoryRefs: [ref],
    };
    const [cut] = applyHardwareMachiningToModuleRows([row({ panel: 'Shutter', width: 564, length: 700 })], mod);
    expect(cut?.info).toContain('bore F x=32 y=100 d=35 z=13');
    const ambiguous: Module = { ...mod, catalogAccessoryRefs: [ref, { ...ref, catalogItemId: 'SYN-HINGE-B', hardwareSku: 'SYN-HINGE-B' }] };
    const [blocked] = applyHardwareMachiningToModuleRows([row({ panel: 'Shutter', width: 564, length: 700 })], ambiguous);
    expect(blocked?.info).toContain('ambiguous binding');
    expect(blocked?.info).not.toContain('d=35');
    expect(roomIssueConflicts({ id: 'k', name: 'Kitchen', walls: [], modules: [ambiguous] } as Space).join(' ')).toContain('ambiguous');
  });

  it('fails an unexplained part and keeps revision A distinct from revision B', () => {
    const part = row({ length: 700, width: 560, l: '1', r: '2', f: '0.8', b: '0', copies: 2, grain: 'width', info: 'bore F x=32' });
    const trace = partReconciliation(part);
    expect(trace.blankLengthMm).toBe(703);
    expect(trace.blankWidthMm).toBe(560.8);
    const named = partReconciliation(row({ length: 600, width: 400, l: 'ABS*2*22', r: '2', f: 'C1*0.8*22', b: '0' }));
    expect(named.blankLengthMm).toBe(600 + 2 + 2);
    expect(named.blankWidthMm).toBe(400 + 0.8);
    const labelled = labelCutLines(row({ length: 600, width: 400, f: 'ABS-WHITE*2*22', b: '0', l: '0', r: '0' }));
    expect(labelled.issuedBlankMm).toEqual({ length: 600, width: 402 });
    expect(labelled.nestedCutMm).toEqual({ length: 600, width: 398 });
    expect(labelled.lines.join(' ')).toContain('Saw command 600 × 398 mm');
    expect(labelled.lines.join(' ')).toContain('Issue blank 600 × 402 mm is not a saw cut');
    expect(() => labelCutLines(row({ l: 'blue' }))).toThrow(/not a known notation/);
    expect(partTraceFailure(row({ l: 'blue' }), { blankLengthMm: 720, blankWidthMm: 562, quantity: 1, grain: 'none' })).toMatch(/not a known notation/);
    expect(trace.quantity).toBe(2);
    expect(partTraceFailure(part, { blankLengthMm: 700, blankWidthMm: 560, quantity: 1, grain: 'length' })).toMatch(/blank length/);
    expect(partTraceFailure({ ...part, excluded: true }, { blankLengthMm: 703, blankWidthMm: 560.8, quantity: 2, grain: 'width' })).toMatch(/excluded/);
    const piece = { copyId: 'Side-L#1', material: 'Oak', lengthMm: 700, widthMm: 560, blankLengthMm: 703, blankWidthMm: 560.8, grain: 'width' as const };
    const revisionA = manufacturingContentKey([piece]);
    expect(manufacturingContentKey([piece])).toBe(revisionA);
    expect(manufacturingContentKey([{ ...piece, lengthMm: 710, blankLengthMm: 713 }])).not.toBe(revisionA);
  });
});
