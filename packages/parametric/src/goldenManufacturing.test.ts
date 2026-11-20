import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { DesignState, Module } from '@lamna/types';
import { DesignStateSchema, ModuleSchema } from '@lamna/types';
import { generateCutlist } from './engine.js';
import { designToIfc } from './ifcExport.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadFixture(name: string): Module {
  return JSON.parse(
    readFileSync(path.join(__dirname, 'fixtures', name), 'utf8')
  ) as Module;
}

/** Golden fixtures — multi-cabinet matrix for X1/X-33 regression coverage. */
const goldenModule: Module = loadFixture('golden-base-module.json');
const goldenWall: Module = loadFixture('golden-wall-module.json');
const goldenCorner: Module = loadFixture('golden-corner-module.json');

describe('golden manufacturing snapshots (X1)', () => {
  it('matches expected cutlist panel labels for the golden base module', () => {
    expect(generateCutlist([goldenModule]).map((r) => r.panel)).toEqual([
      'Left Panel',
      'Right Panel',
      'Top Panel',
      'Bottom Panel',
      'Back Panel',
      'Shelf 1',
      'Drawer Front 1',
      'Drawer 1 Left Side',
      'Drawer 1 Right Side',
      'Drawer 1 Box Front',
      'Drawer 1 Back',
      'Drawer 1 Bottom',
      'Drawer Front 2',
      'Drawer 2 Left Side',
      'Drawer 2 Right Side',
      'Drawer 2 Box Front',
      'Drawer 2 Back',
      'Drawer 2 Bottom',
      'Front Skirting',
      'Left Skirting',
      'Right Skirting',
      'Back Skirting',
    ]);
  });

  it('wall module has no drawers and N shelf rows', () => {
    const rows = generateCutlist([goldenWall]);
    expect(rows.map((r) => r.panel)).toEqual([
      'Left Panel',
      'Right Panel',
      'Top Panel',
      'Bottom Panel',
      'Back Panel',
      'Shelf 1',
      'Shelf 2',
      'Shutter',
    ]);
    expect(rows.every((r) => r.material === 'BWR Ply')).toBe(true);
  });

  it('corner module emits both shelf and drawer fronts', () => {
    const rows = generateCutlist([goldenCorner]);
    expect(rows.map((r) => r.panel)).toContain('Shelf 1');
    expect(rows.map((r) => r.panel)).toContain('Drawer Front 1');
  });

  it('multi-fixture mix aggregates without panel collisions', () => {
    const rows = generateCutlist([goldenModule, goldenWall, goldenCorner]);
    // Different (material, dims) means no rows are merged across fixtures.
    expect(rows.length).toBeGreaterThanOrEqual(20);
    expect(new Set(rows.map((r) => r.material))).toEqual(
      new Set(['White Laminate', 'BWR Ply', 'Walnut Veneer'])
    );
  });

  it('IFC export contains project + building + furnishing for a minimal room (no walls)', () => {
    const state: DesignState = DesignStateSchema.parse({
      designName: 'GoldenIFC',
      rooms: [
        {
          id: 'golden-room-1',
          name: 'Kitchen',
          walls: [],
          modules: [goldenModule],
        },
      ],
    });
    const step = designToIfc(state, 'Golden Project');
    expect(step).toContain('IFCPROJECT');
    expect(step).toContain('IFCBUILDING');
    expect(step).toContain('IFCFURNISHINGELEMENT');
  });

  it('IFC export uses tessellation when a module has importMeshGeometry', () => {
    const modWithMesh = ModuleSchema.parse({
      ...goldenModule,
      importMeshGeometry: {
        positions: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
        index: [0, 1, 2, 0, 2, 3, 0, 3, 1, 1, 3, 2],
      },
    });
    const state: DesignState = DesignStateSchema.parse({
      designName: 'GoldenIFCMesh',
      rooms: [
        {
          id: 'golden-room-mesh',
          name: 'Kitchen',
          walls: [],
          modules: [modWithMesh],
        },
      ],
    });
    const step = designToIfc(state, 'Golden Mesh');
    expect(step).toContain('IFCTRIANGULATEDFACESET');
    expect(step).toContain('IFCCARTESIANPOINTLIST3D');
    expect(step).toContain("'Body','Tessellation'");
  });

  it('IFC export emits IfcBuildingElementProxy for massing modules', () => {
    const massing = ModuleSchema.parse({
      id: 'massing-golden-1',
      type: 'massing',
      x: 100,
      y: 200,
      width: 800,
      height: 2200,
      depth: 500,
      thick: 18,
      shelves: 0,
      drawers: 0,
      material: 'mdf-18',
      orientation: 30,
      massingPitchDeg: 12,
      massingRollDeg: -5,
    });
    const state: DesignState = DesignStateSchema.parse({
      designName: 'GoldenIFCMassing',
      rooms: [
        {
          id: 'room-m',
          name: 'Room',
          walls: [],
          modules: [massing],
        },
      ],
    });
    const step = designToIfc(state, 'Golden Massing');
    expect(step).toContain('IFCBUILDINGELEMENTPROXY');
    expect(step).toContain('Massing massing-golden-1');
  });

  it('IFC export emits IfcArbitraryClosedProfileDef for massing with polygon profile', () => {
    const ring: { u: number; v: number }[] = [];
    for (let i = 0; i < 16; i += 1) {
      const t = (i / 16) * Math.PI * 2;
      ring.push({ u: 250 * Math.cos(t), v: 250 * Math.sin(t) });
    }
    const massing = ModuleSchema.parse({
      id: 'massing-cyl-1',
      type: 'massing',
      x: 0,
      y: 0,
      width: 500,
      height: 1800,
      depth: 500,
      thick: 18,
      shelves: 0,
      drawers: 0,
      material: 'mdf-18',
      orientation: 0,
      massingProfile: { kind: 'polygon', uvPoints: ring },
    });
    const state: DesignState = DesignStateSchema.parse({
      designName: 'GoldenIFCMassingProfile',
      rooms: [
        { id: 'room-c', name: 'Cyl', walls: [], modules: [massing] },
      ],
    });
    const step = designToIfc(state, 'Golden Massing Polygon');
    expect(step).toContain('IFCARBITRARYCLOSEDPROFILEDEF');
    expect(step).toContain('IFCPOLYLINE');
    // Should NOT fall back to a rectangle profile.
    expect(step).not.toContain('IFCRECTANGLEPROFILEDEF(.AREA.,$,#');
  });
});
