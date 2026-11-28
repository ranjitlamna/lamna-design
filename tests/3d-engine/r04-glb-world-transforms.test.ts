import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { DesignState, Module } from '@lamna/types';
import { panelsOf } from '@lamna/parametric';
import { moduleCarcassCenterYMm } from '../../packages/parametric/src/cabinetStack';
import { moduleToBlenderBoxes } from '../../packages/parametric/src/blenderSceneBoxes';
import { designStateToGlbBlob } from '../../web/src/lib/designStateGlb';
import { baseModule, designFromRooms, rectRoom } from '../../fixtures/helpers';
import { installFileReaderShim, parseGlb, unionBounds, type GlbMeshNode, type ParsedGlb, type Vec3 } from './oracles/glb';

/**
 * R-04 — client GLB must carry world transforms (module X/Y, yaw, floor
 * elevation), every floor's rooms, and material identity.
 */

const M = 0.001;
const TOL = 0.005; // 5 mm in glTF metres

const modA: Module = baseModule('r04-a', 1000, 500, { material: 'mdf-18' });
const modB: Module = baseModule('r04-b', 2500, 1500, {
  width: 800,
  depth: 600,
  height: 2100,
  orientation: 90,
  material: 'oak-veneer',
});

const roomA = rectRoom({ id: 'r04-room-a', name: 'Ground', originX: 0, originY: 0, width: 4000, depth: 3000, modules: [modA] });
const roomB = rectRoom({ id: 'r04-room-b', name: 'Upper', originX: 0, originY: 0, width: 4000, depth: 3000, modules: [modB] });

const ROOMS_SHAPE: DesignState = designFromRooms('R-04 rooms', [roomA, roomB]);
const FLOORS_SHAPE: DesignState = {
  ...designFromRooms('R-04 floors', []),
  floors: [
    { id: 'f0', name: 'Ground', elevation: 0, height: 3000, rooms: [roomA] },
    { id: 'f1', name: 'First', elevation: 3000, height: 3000, rooms: [roomB] },
  ],
};

/**
 * Expected world AABB (metres, three Y-up: X = plan x, Z = plan y). Panels are
 * posed about the module centre with the plan yaw convention shared by
 * `ifcExport.emitModule` (local +X → (cos, sin)) and `blenderSceneBoxes`.
 */
function expectedBounds(mod: Module, elevationMm: number): { min: Vec3; max: Vec3 } {
  const yaw = ((mod.orientation ?? 0) * Math.PI) / 180;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  // The CAD origin is the rear corner. Rotate the offset to the carcass centre as well as the panels.
  const cx = mod.x + (mod.width * c - mod.depth * s) / 2;
  const cz = mod.y + (mod.width * s + mod.depth * c) / 2;
  const cy = elevationMm + moduleCarcassCenterYMm(mod);
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of panelsOf(mod)) {
    for (const sx of [-0.5, 0.5]) {
      for (const sy of [-0.5, 0.5]) {
        for (const sz of [-0.5, 0.5]) {
          const lx = p.origin[0] + sx * p.boxSize[0];
          const ly = p.origin[1] + sy * p.boxSize[1];
          const lz = p.origin[2] + sz * p.boxSize[2];
          const w: Vec3 = [(cx + lx * c - lz * s) * M, (cy + ly) * M, (cz + lx * s + lz * c) * M];
          for (let k = 0; k < 3; k++) {
            min[k] = Math.min(min[k]!, w[k]!);
            max[k] = Math.max(max[k]!, w[k]!);
          }
        }
      }
    }
  }
  return { min, max };
}

function expectBoundsClose(actual: { min: Vec3; max: Vec3 }, expected: { min: Vec3; max: Vec3 }) {
  for (let k = 0; k < 3; k++) {
    expect(Math.abs(actual.min[k]! - expected.min[k]!), `min[${k}] ${actual.min[k]} vs ${expected.min[k]}`).toBeLessThan(TOL);
    expect(Math.abs(actual.max[k]! - expected.max[k]!), `max[${k}] ${actual.max[k]} vs ${expected.max[k]}`).toBeLessThan(TOL);
  }
}

async function exportGlb(state: DesignState): Promise<ParsedGlb> {
  const blob = await designStateToGlbBlob(state);
  return parseGlb(await blob.arrayBuffer());
}

const panelsA = panelsOf(modA).length;
const panelsB = panelsOf(modB).length;

describe('R-04 GLB world transforms', () => {
  let roomsGlb: ParsedGlb;
  let floorsGlb: ParsedGlb;

  beforeAll(async () => {
    installFileReaderShim();
    roomsGlb = await exportGlb(ROOMS_SHAPE);
    floorsGlb = await exportGlb(FLOORS_SHAPE);
  });

  it('oracle self-check: a correctly posed scene satisfies the expected bounds', async () => {
    const scene = new THREE.Scene();
    for (const [mod, elev] of [
      [modA, 0],
      [modB, 3000],
    ] as const) {
      for (const b of moduleToBlenderBoxes(mod).slice(0, panelsOf(mod).length)) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.width * M, b.height * M, b.depth * M));
        mesh.position.set((b.x + b.width / 2) * M, (elev + (b.y ?? b.height / 2)) * M, (b.z + b.depth / 2) * M);
        mesh.rotation.y = -((b.rotation ?? 0) * Math.PI) / 180;
        scene.add(mesh);
      }
    }
    const out = await new GLTFExporter().parseAsync(scene, { binary: true });
    const glb = parseGlb(out as ArrayBuffer);
    expect(glb.meshNodes).toHaveLength(panelsA + panelsB);
    expectBoundsClose(unionBounds(glb.meshNodes.slice(0, panelsA)), expectedBounds(modA, 0));
    expectBoundsClose(unionBounds(glb.meshNodes.slice(panelsA)), expectedBounds(modB, 3000));
  });

  it('emits a valid glTF 2.0 binary with one mesh node per compiled panel (top-level rooms)', () => {
    expect(roomsGlb.version).toBe(2);
    expect(roomsGlb.json.asset.version).toBe('2.0');
    expect(roomsGlb.bin).not.toBeNull();
    expect(panelsA).toBeGreaterThan(0);
    expect(panelsB).toBeGreaterThan(0);
    expect(roomsGlb.meshNodes).toHaveLength(panelsA + panelsB);
  });

  // Known bug R-04: designStateMeshBoxes iterates only state.rooms, so floors[].rooms export nothing.
  it('exports modules stored under floors[].rooms', () => {
    expect(floorsGlb.meshNodes).toHaveLength(panelsA + panelsB);
  });

  // Known bug R-04: panel-local origins are written as world positions (no module x/y or yaw applied).
  it('applies module translation and yaw to world bounds', () => {
    const nodesA: GlbMeshNode[] = roomsGlb.meshNodes.slice(0, panelsA);
    const nodesB: GlbMeshNode[] = roomsGlb.meshNodes.slice(panelsA, panelsA + panelsB);
    expectBoundsClose(unionBounds(nodesA), expectedBounds(modA, 0));
    expectBoundsClose(unionBounds(nodesB), expectedBounds(modB, 0));
  });

  // Known bug R-04: floor elevation is never applied, and floor rooms are skipped entirely.
  it('places each floor at its elevation and keeps both floors', () => {
    const upper = floorsGlb.meshNodes.filter((n) => n.min[1] >= 3.0 - TOL);
    const lower = floorsGlb.meshNodes.filter((n) => n.max[1] <= 3.0 + TOL);
    expect(lower).toHaveLength(panelsA);
    expect(upper).toHaveLength(panelsB);
    expectBoundsClose(unionBounds(lower), expectedBounds(modA, 0));
    expectBoundsClose(unionBounds(upper), expectedBounds(modB, 3000));
  });

  // Known bug R-04: meshes are exported with three's default material, dropping panel material names.
  it('preserves panel material identity', () => {
    const expectedA = new Set(panelsOf(modA).map((s) => s.material));
    const expectedB = new Set(panelsOf(modB).map((s) => s.material));
    const namesA = new Set(roomsGlb.meshNodes.slice(0, panelsA).flatMap((n) => n.materialNames));
    const namesB = new Set(roomsGlb.meshNodes.slice(panelsA).flatMap((n) => n.materialNames));
    for (const m of expectedA) expect(namesA.has(m), `missing material ${m} on module A`).toBe(true);
    for (const m of expectedB) expect(namesB.has(m), `missing material ${m} on module B`).toBe(true);
  });
});
