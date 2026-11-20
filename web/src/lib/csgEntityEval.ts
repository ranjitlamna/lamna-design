import * as THREE from 'three';
import { booleanOp } from './csg';
import { importMeshToBufferGeometry, bufferGeometryToImportMesh } from './meshPushPull';
import type { Module, Space, SweepSolid, CsgOp, CsgEntityRef } from '@lamna/types';
import { latheSolid, resolveBoundSweep, resolveSweepProfile, sweepProfile } from '@lamna/parametric';

const M = 0.001;

function moduleBoxGeometry(mod: Module): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(mod.width * M, mod.height * M, mod.depth * M);
  g.translate(mod.width * M * 0.5, mod.height * M * 0.5, mod.depth * M * 0.5);
  return g;
}

function sweepSolidGeometry(sweep: SweepSolid): THREE.BufferGeometry | null {
  const profile = resolveSweepProfile(
    sweep.profileId,
    sweep.customProfile ?? null,
    sweep.profileSizeMm ?? 40
  );
  const path = (sweep.path ?? []).map((p, i) => ({
    x: (p.x + (sweep.offsetX ?? 0)) * 1,
    y: sweep.pathElevations?.[i] ?? sweep.elevation ?? 0,
    z: (p.y + (sweep.offsetY ?? 0)) * 1,
  }));
  if (path.length < 2 && sweep.mode !== 'lathe') return null;
  let meshData;
  if (sweep.mode === 'lathe' && sweep.latheCenter) {
    const cx = sweep.latheCenter.x + (sweep.offsetX ?? 0);
    const cy = sweep.latheCenter.y + (sweep.offsetY ?? 0);
    const center = { x: cx, y: sweep.elevation ?? 0, z: cy };
    meshData = latheSolid(profile, center, sweep.latheSegments ?? 32);
  } else {
    meshData = sweepProfile(profile, path, {
      closedPath: sweep.closedPath === true,
      capEnds: sweep.closedPath !== true,
    });
  }
  if (meshData.positions.length === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(meshData.positions.map((v) => v * M), 3)
  );
  g.setIndex(meshData.indices);
  g.computeVertexNormals();
  if (sweep.rotationDeg) {
    g.rotateY((sweep.rotationDeg * Math.PI) / 180);
  }
  return g;
}

export function resolveEntityGeometry(
  room: Space,
  ref: CsgEntityRef
): THREE.BufferGeometry | null {
  if (ref.kind === 'module') {
    const mod = room.modules.find((m) => m.id === ref.entityId);
    if (!mod) return null;
    if (mod.importMeshGeometry) {
      return importMeshToBufferGeometry(mod.importMeshGeometry);
    }
    return moduleBoxGeometry(mod);
  }
  const sw = room.sweepSolids?.find((s) => s.id === ref.entityId);
  if (!sw) return null;
  return sweepSolidGeometry(resolveBoundSweep(sw, { modules: room.modules, walls: room.walls }));
}

/** Replay csgOps on a module; returns new import mesh payload or null. */
export function evaluateModuleCsgOps(
  room: Space,
  mod: Module
): NonNullable<Module['importMeshGeometry']> | null {
  const ops = mod.csgOps;
  if (!ops?.length) return mod.importMeshGeometry ?? null;
  let geom = mod.importMeshGeometry
    ? importMeshToBufferGeometry(mod.importMeshGeometry)
    : moduleBoxGeometry(mod);
  for (const op of ops) {
    const toolGeom = resolveEntityGeometry(room, op.toolRef);
    if (!toolGeom) continue;
    const next = booleanOp(geom, toolGeom, op.op);
    geom.dispose();
    toolGeom.dispose();
    if (!next) {
      return mod.importMeshGeometry ?? null;
    }
    geom = next;
  }
  return bufferGeometryToImportMesh(geom);
}

export function applyCsgOpToTarget(
  room: Space,
  targetRef: CsgEntityRef,
  toolRef: CsgEntityRef,
  op: CsgOp['op'],
  newOpId: string
): boolean {
  if (targetRef.kind !== 'module') return false;
  const mod = room.modules.find((m) => m.id === targetRef.entityId);
  if (!mod) return false;
  const csgOps = [...(mod.csgOps ?? []), { id: newOpId, op, toolRef }];
  const patched = { ...mod, csgOps };
  const baked = evaluateModuleCsgOps(room, patched);
  if (!baked) return false;
  return true;
}
