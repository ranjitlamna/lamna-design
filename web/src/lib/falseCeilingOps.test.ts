import { describe, expect, it } from 'vitest';
import type { FalseCeiling, LightFixture, Space } from '@lamna/types';
import {
  COVE_LIGHT_ID_PREFIX,
  applyCoveToggle,
  ceilingMountZMm,
  coveLightsFromPolygon,
  insertPolygonVertex,
  mergeFalseCeiling,
  removePolygonVertex,
  syncCoveLights,
  traceFalseCeilingPolygon,
  updatePolygonVertex,
} from './falseCeilingOps';

const RECT: Space = {
  id: 'r1',
  name: 'Rect',
  walls: [
    { id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, height: 2700, thickness: 100 },
    { id: 'w2', start: { x: 4000, y: 0 }, end: { x: 4000, y: 3000 }, height: 2700, thickness: 100 },
    { id: 'w3', start: { x: 4000, y: 3000 }, end: { x: 0, y: 3000 }, height: 2700, thickness: 100 },
    { id: 'w4', start: { x: 0, y: 3000 }, end: { x: 0, y: 0 }, height: 2700, thickness: 100 },
  ],
  modules: [],
};

const POLY = [
  { x: 0, y: 0 },
  { x: 4000, y: 0 },
  { x: 4000, y: 3000 },
  { x: 0, y: 3000 },
];

describe('mergeFalseCeiling', () => {
  it('keeps polygon and cove when patching drop', () => {
    const current: FalseCeiling = {
      enabled: true,
      dropMm: 200,
      polygon: POLY,
      coveHeightMm: 80,
      coveInsetMm: 90,
    };
    const next = mergeFalseCeiling(current, { dropMm: 300, color: '#abcdef' });
    expect(next.dropMm).toBe(300);
    expect(next.color).toBe('#abcdef');
    expect(next.polygon).toEqual(POLY);
    expect(next.coveHeightMm).toBe(80);
    expect(next.coveInsetMm).toBe(90);
  });

  it('fills defaults when enabling from empty', () => {
    const next = mergeFalseCeiling(undefined, { enabled: true });
    expect(next.enabled).toBe(true);
    expect(next.dropMm).toBe(200);
  });
});

describe('coveLightsFromPolygon', () => {
  it('emits one cove fixture per edge with fc-cove- ids', () => {
    const lights = coveLightsFromPolygon(POLY, 2500);
    expect(lights).toHaveLength(4);
    expect(lights.every((l) => l.id.startsWith(COVE_LIGHT_ID_PREFIX))).toBe(true);
    expect(lights.every((l) => l.kind === 'cove')).toBe(true);
    const south = lights.find((l) => l.id === `${COVE_LIGHT_ID_PREFIX}0`);
    expect(south?.x).toBeCloseTo(2000, 5);
    expect(south?.y).toBeCloseTo(0, 5);
    expect(south?.z).toBe(2500);
    expect(south?.length).toBeCloseTo(4000, 5);
    expect(south?.iesPreset).toBe('cove-strip');
  });

  it('skips degenerate edges under 50 mm', () => {
    const lights = coveLightsFromPolygon(
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 2000, y: 0 },
        { x: 2000, y: 2000 },
        { x: 0, y: 2000 },
      ],
      2400
    );
    expect(lights.every((l) => (l.length ?? 0) >= 50)).toBe(true);
  });

  it('returns empty for fewer than 3 points', () => {
    expect(coveLightsFromPolygon([{ x: 0, y: 0 }, { x: 1, y: 0 }], 2400)).toEqual([]);
  });
});

describe('syncCoveLights', () => {
  it('keeps the switch and authored photometry on unchanged edges when the drop changes', () => {
    const initial = coveLightsFromPolygon(POLY, 2500);
    const saved = initial.map(l => ({ ...l, on: false, lumens: 120, kelvin: 3300, iesPreset: undefined }));
    const updated = syncCoveLights(saved, coveLightsFromPolygon(POLY, 2300));
    expect(updated).toEqual(saved.map(l => ({ ...l, z: 2300 })));
    const moved = { ...initial[0]!, x: initial[0]!.x + 500 };
    expect(syncCoveLights(saved, [moved])).toEqual([moved]);
  });
  it('drops previous fc-cove-* fixtures and keeps user lights', () => {
    const existing: LightFixture[] = [
      { id: 'user-1', kind: 'recessed', x: 100, y: 100, z: 2400 },
      { id: `${COVE_LIGHT_ID_PREFIX}old`, kind: 'cove', x: 0, y: 0, z: 2400, length: 100 },
    ];
    const nextCove = coveLightsFromPolygon(POLY, 2500);
    const merged = syncCoveLights(existing, nextCove);
    expect(merged.some((l) => l.id === 'user-1')).toBe(true);
    expect(merged.some((l) => l.id === `${COVE_LIGHT_ID_PREFIX}old`)).toBe(false);
    expect(merged.filter((l) => l.id.startsWith(COVE_LIGHT_ID_PREFIX))).toHaveLength(4);
  });
});

describe('applyCoveToggle', () => {
  it('turns cove on with default height/inset and fixtures', () => {
    const { ceiling, coveLights } = applyCoveToggle(
      { enabled: true, dropMm: 180, polygon: POLY },
      true,
      POLY,
      2520
    );
    expect(ceiling.coveHeightMm).toBe(80);
    expect(ceiling.coveInsetMm).toBe(80);
    expect(ceiling.coveColor).toBe('#fff8e7');
    expect(ceiling.polygon).toEqual(POLY);
    expect(coveLights).toHaveLength(4);
  });

  it('turns cove off and clears cove fields + fixtures', () => {
    const { ceiling, coveLights } = applyCoveToggle(
      {
        enabled: true,
        dropMm: 180,
        polygon: POLY,
        coveHeightMm: 80,
        coveInsetMm: 80,
        coveColor: '#fff8e7',
      },
      false,
      POLY,
      2520
    );
    expect(ceiling.coveHeightMm).toBeUndefined();
    expect(ceiling.coveInsetMm).toBeUndefined();
    expect(ceiling.coveColor).toBeUndefined();
    expect(ceiling.polygon).toEqual(POLY);
    expect(coveLights).toEqual([]);
  });
});

describe('traceFalseCeilingPolygon', () => {
  it('walks the room wall ring', () => {
    const poly = traceFalseCeilingPolygon(RECT);
    expect(poly).toHaveLength(4);
  });
});

describe('ceilingMountZMm', () => {
  it('is wall height minus drop', () => {
    expect(ceilingMountZMm(2700, 200)).toBe(2500);
  });
});

describe('polygon vertex edits', () => {
  it('inserts midpoint after the given index', () => {
    const next = insertPolygonVertex(POLY, 0);
    expect(next).toHaveLength(5);
    expect(next[1]).toEqual({ x: 2000, y: 0 });
  });

  it('updates a vertex in place', () => {
    const next = updatePolygonVertex(POLY, 2, { x: 3500, y: 2800 });
    expect(next[2]).toEqual({ x: 3500, y: 2800 });
    expect(next).toHaveLength(4);
  });

  it('refuses to drop below 3 vertices', () => {
    const tri = POLY.slice(0, 3);
    expect(removePolygonVertex(tri, 0)).toEqual(tri);
  });

  it('removes a vertex when 4+ remain', () => {
    const next = removePolygonVertex(POLY, 1);
    expect(next).toHaveLength(3);
    expect(next.find((p) => p.x === 4000 && p.y === 0)).toBeUndefined();
  });
});
