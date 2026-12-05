import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Sheet, Space } from '@lamna/types';
import { buildSheetsPdfDocument, sheetsToPdfArrayBuffer } from './pdfExport';

const room = {
  id: 'hall',
  name: 'Kitchen',
  walls: [{ id: 'A', start: { x: 0, y: 0 }, end: { x: 3600, y: 0 }, thickness: 150, height: 2700 }],
  modules: [
    {
      id: 'mod-base',
      type: 'base',
      x: 100,
      y: 80,
      width: 600,
      height: 720,
      depth: 580,
      thick: 18,
      shelves: 1,
      drawers: 0,
      material: 'White Laminate',
      catalogAccessoryRefs: [{ catalogItemId: 'BLUM-110', qty: 2, role: 'hinge' }],
      skirtingSpec: { material: 'white-plinth', thicknessMm: 18 },
    },
  ],
  worktops: [
    {
      id: 'wt',
      polygon: [
        { x: 0, y: 0 },
        { x: 600, y: 0 },
        { x: 600, y: 580 },
      ],
      topZ: 872,
      thickness: 40,
      overhang: 20,
      edgeProfile: 'eased',
      material: 'quartz-white',
      cutouts: [[{ x: 80, y: 80 }, { x: 400, y: 80 }, { x: 400, y: 400 }]],
    },
  ],
  lights: [{ id: 'L1', kind: 'spot', x: 200, y: 200, z: 2400 }],
  sectionPlanes: [{ id: 'sp1', start: { x: 0, y: 250 }, end: { x: 3600, y: 250 }, name: 'A-A' }],
} as Space;

const sheet = {
  id: 's1',
  name: 'Section',
  paper: 'A3',
  orientation: 'landscape',
  viewports: [
    {
      id: 'v1',
      kind: 'section',
      sourceId: 'hall',
      sectionPlaneId: 'sp1',
      position: { x: 12, y: 20 },
      width: 250,
      height: 160,
      scale: 50,
      title: 'Section A-A',
    },
  ],
} as Sheet;

describe('section sheet pdf', () => {
  it('prints the specified clear gap and fractional cut height of stacked drawer fronts', () => {
    const cabinet = { ...room.modules[0]!, type: 'base' as const, width: 800, height: 720, drawers: 2, drawerFrontGapMm: 4.5 };
    const detail: Sheet = { ...sheet, viewports: [{ ...sheet.viewports[0]!, kind: 'assembly', moduleId: cabinet.id }] };
    const text = Buffer.from(sheetsToPdfArrayBuffer([detail], [{ ...room, modules: [cabinet] }])!).toString('latin1');
    expect(text).toContain('Clear gap between fronts: 4.5 mm');
    // Full-height drawer stack with a 1 mm reveal at top and bottom.
    const frontHeight = (cabinet.height - 2 - cabinet.drawerFrontGapMm) / cabinet.drawers;
    expect(text).toContain(`Drawer Front 1: 798 x ${frontHeight}`);
    expect(text).toContain(`Drawer Front 2: 798 x ${frontHeight}`);
  });
  it('links the exterior elevation to the two finished cut parts and their measured gap', () => {
    const cabinet = { ...room.modules[0]!, width: 1000, material: 'BWR plywood 18',
      faceFinish: { front: 'White Laminate' }, frontFinishes: { 'shutter-2': { material: 'Oak Veneer' } } };
    const detail: Sheet = { ...sheet, viewports: [{ ...sheet.viewports[0]!, kind: 'assembly', moduleId: cabinet.id }] };
    const testRoom: Space = { ...room, modules: [cabinet], moduleStyles: [{
      moduleId: cabinet.id, doorStyle: 'slab', revealMm: 1.5, shutterGapMm: 3,
    }] };
    const text = Buffer.from(sheetsToPdfArrayBuffer([detail], [testRoom])!).toString('latin1');
    expect(text).toContain('(F1)');
    expect(text).toContain('(F2)');
    expect(text).toContain('Clear gap between fronts: 3 mm');
    expect(text).toContain('F1  Shutter 1: 497 x 717, left hinge / White');
    expect(text).toContain('F2  Shutter 2: 497 x 717, right hinge / Oak');
  });

  it('checks saved title scales against the geometry at issue time', () => {
    const base = sheet.viewports[0]!;
    const narrow = { ...base, width: 48 };
    const issued = (viewports: Sheet['viewports']) => Buffer.from(sheetsToPdfArrayBuffer(
      [{ ...sheet, titleBlock: { projectName: 'Gallery', scale: '1:50' }, viewports }], [room]
    )!).toString('latin1');
    expect(issued([narrow])).toContain('(Scale: NTS)');
    expect(issued([narrow, base])).toContain('(Scale: as noted)');
    expect(issued([base])).toContain('(Scale: 1:50)');
  });
  it('keeps every cabinet specification in print when the assembly rail fills up', () => {
    const mod = {
      ...room.modules[0]!,
      catalogAccessoryRefs: Array.from({ length: 45 }, (_, i) => ({
        catalogItemId: 'QA-PICK-' + String(i + 1).padStart(2, '0'), role: 'handle', qty: 1,
      })),
      installationDetail: 'Keep the removable access cover on the right.',
    };
    const assembly: Sheet = {
      ...sheet, paper: 'A4', name: 'Crowded assembly',
      titleBlock: { projectName: 'Kitchen trial', sheetNumber: 'GA-01', revisionStamp: 'B' },
      viewports: [{ ...sheet.viewports[0]!, kind: 'assembly', moduleId: mod.id, width: 275, height: 135 }],
    };
    const ranges: number[][] = [];
    const doc = buildSheetsPdfDocument([assembly, sheet], [{ ...room, modules: [mod] }], (_, start, end) => ranges.push([start, end]));
    expect(ranges).toEqual([[1, 4], [5, 5]]);
    const text = Buffer.from(doc!.output('arraybuffer')).toString('latin1');
    expect(text).toContain('Specification sheets follow.');
    expect(text).toContain('GA-01-C1');
    expect(text).toContain('GA-01-C2');
    expect(text.match(/\(Revision B\)/g)!.length).toBeGreaterThan(1);
    expect(text.match(/QA-PICK-\d{2}/g)).toEqual(mod.catalogAccessoryRefs.map(ref => ref.catalogItemId));
    expect(text).toContain('Installation set-out');
    expect(text).toContain('Fixing specification');
    expect(text).toContain(mod.installationDetail);
  });

  it('prints the cut, the sink, the service, and a blank fitter line', () => {
    const bytes = sheetsToPdfArrayBuffer([sheet], [room]);
    expect(bytes).toBeTruthy();
    const text = Buffer.from(bytes!).toString('latin1');
    expect(text.startsWith('%PDF')).toBe(true);
    expect(text).toContain('Cut: A-A');
    expect(text).toContain('Worktop opening, plan extents');
    expect(text).toContain('Services: spot L1');
    expect(text).toContain('Wall A');
    expect(text).toContain('Finish White Laminate');
    expect(text).toContain('Hinge BLUM-110');
    expect(text).toContain('Fixing: detail required');
    expect(text).toContain('Worktop edge: eased');
    expect(text).toContain('Skirting white-plinth 18 mm');
    expect(text).not.toContain('Leader: Wall A to White Laminate');
    expect(text).not.toContain('Revision cloud: none recorded');
    expect(text).toContain('Fitter sign-off: ________');
    expect(text).toContain('manufacturer sheet before issue');
    const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../qa/reports/ld13-section.pdf');
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, Buffer.from(bytes!));
  });

  it('prints the shoe, mesh, pantry, and sink details when the model has them', () => {
    const detailed = {
      ...room,
      servicePoints: [{ id: 'S1', kind: 'socket' as const, x: 400, y: 100, heightAboveFinishedFloorMm: 450, note: 'moved with the wall' }],
      modules: [{
        ...room.modules[0]!,
        mechanismNote: 'shoe pull-out',
        shutterGapMm: 3,
        meshDrawer: true,
        ventNote: 'two slots',
        innerFinish: 'grey laminate',
        catalogAccessoryRefs: [],
      }],
      worktops: [{
        ...room.worktops![0]!,
        waterStopMm: 12,
        insetFromFrontMm: 65,
        retainedSlabMm: 50,
        fixingInstruction: 'bed the bowl in silicone',
      }],
    };
    const text = Buffer.from(sheetsToPdfArrayBuffer([sheet], [detailed])!).toString('latin1');
    expect(text).toContain('shoe pull-out');
    expect(text).toContain('Shutter gap 3 mm');
    expect(text).toContain('Mesh drawer');
    expect(text).toContain('two slots');
    expect(text).toContain('grey laminate');
    expect(text).toContain('Front water stop 12 mm');
    expect(text).toContain('Sink inset 65 mm');
    expect(text).toContain('Retained slab 50 mm');
    expect(text).toContain('silicone');
    expect(text).toContain('socket S1 at 450 mm');
    expect(text).toContain('Fitter sign-off: ________');
  });
});
