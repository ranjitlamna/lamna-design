import { describe, expect, it } from 'vitest';
import {
  assemblyToCutlistRows,
  evaluateAssembly,
  moduleDefinitionFromParametric,
} from './evaluate.js';

const base = {
  width: 600,
  height: 720,
  depth: 580,
  thick: 18,
  skirtingHeight: 0,
  material: 'White',
  internalLaminate: 'White',
  shutterLaminate: 'White',
  exposeLaminate: 'White',
  skirtingLaminate: 'White',
  general: { hasBackPanel: true, backPanelThickness: 8 as const, hasShutter: true, numberOfShutters: 1 },
  fixedShelves: { has: false, count: 0, fullWidth: true },
  adjustableShelves: { has: false, count: 0, fullWidth: true },
  verticalPartitions: { has: false, count: 0, fullWidth: true },
  drawers: { has: false, count: 0, layout: 'top_bottom' as const },
};

describe('assembly kernel', () => {
  it('emits stable part ids and carcass rows', () => {
    const def = moduleDefinitionFromParametric(base);
    const a = evaluateAssembly(def);
    const b = evaluateAssembly(def);
    expect(a.parts.map((p) => p.partId)).toEqual(b.parts.map((p) => p.partId));
    const rows = assemblyToCutlistRows(a);
    expect(rows.map((r) => r.panel).sort()).toEqual(
      ['Back Panel', 'Bottom Panel', 'Left Panel', 'Right Panel', 'Shutter 1', 'Top Panel'].sort(),
    );
    expect(a.joints.some((j) => j.kind === 'butt')).toBe(true);
    expect(a.joints.some((j) => j.kind === 'hinge')).toBe(true);
    expect(a.joints.some((j) => j.kind === 'groove')).toBe(true);
  });
});
