import type { QaObject } from './inspector';

export type Box3Mm = { min: [number, number, number]; max: [number, number, number] };

/** A material counts as highlighted when it carries a non-black emissive with positive intensity. */
export function isLitMaterial(m: QaObject['material'][number]): boolean {
  return m.emissive.toLowerCase() !== '#000000' && m.emissiveIntensity > 0;
}

export type OwnedObject = QaObject & { ownerId: string };

function boxInside(inner: Box3Mm, outer: Box3Mm, tolMm: number): boolean {
  return [0, 1, 2].every(
    (i) => inner.min[i]! >= outer.min[i]! - tolMm && inner.max[i]! <= outer.max[i]! + tolMm
  );
}

/**
 * Meshes attributed to a module: tagged with `userData.lamnaModuleId`, or untagged
 * (door leaves, toe kicks, handles) and fully inside one module's tagged union box.
 */
export function moduleMeshes(objs: QaObject[], tolMm = 30): OwnedObject[] {
  const ids = [...new Set(objs.map((o) => o.lamnaModuleId).filter((id): id is string => Boolean(id)))];
  const boxes = ids.map((id) => [id, moduleUnionBox(objs, id)!] as const);
  const out: OwnedObject[] = [];
  for (const o of objs) {
    if (o.lamnaModuleId) {
      out.push({ ...o, ownerId: o.lamnaModuleId });
      continue;
    }
    const owners = boxes.filter(([, b]) => boxInside(o.worldBoxMm, b, tolMm));
    if (owners.length === 1) out.push({ ...o, ownerId: owners[0]![0] });
  }
  return out;
}

/** Module ids that own at least one mesh with a lit material. */
export function litModuleIds(objs: QaObject[]): string[] {
  const ids = new Set<string>();
  for (const o of moduleMeshes(objs)) {
    if (o.material.some(isLitMaterial)) ids.add(o.ownerId);
  }
  return [...ids].sort();
}

/**
 * Lit material uuids that are also bound to meshes of other modules — i.e. a shared
 * (cached) material instance was mutated to highlight one module.
 */
export function sharedMutatedMaterials(
  objs: QaObject[],
  selectedId: string | null
): { uuid: string; modules: string[] }[] {
  const owners = new Map<string, Set<string>>();
  const lit = new Set<string>();
  for (const o of moduleMeshes(objs)) {
    for (const m of o.material) {
      if (!owners.has(m.uuid)) owners.set(m.uuid, new Set());
      owners.get(m.uuid)!.add(o.ownerId);
      if (isLitMaterial(m)) lit.add(m.uuid);
    }
  }
  const out: { uuid: string; modules: string[] }[] = [];
  for (const uuid of lit) {
    const mods = [...owners.get(uuid)!].sort();
    if (mods.some((id) => id !== selectedId)) out.push({ uuid, modules: mods });
  }
  return out;
}

/** World-space union box (mm) of every mesh tagged with `moduleId`. */
export function moduleUnionBox(objs: QaObject[], moduleId: string): Box3Mm | null {
  const own = objs.filter((o) => o.lamnaModuleId === moduleId);
  if (!own.length) return null;
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const o of own) {
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i]!, o.worldBoxMm.min[i]!);
      max[i] = Math.max(max[i]!, o.worldBoxMm.max[i]!);
    }
  }
  return { min, max };
}

function centerOf(b: Box3Mm): [number, number, number] {
  return [0, 1, 2].map((i) => (b.min[i]! + b.max[i]!) / 2) as [number, number, number];
}

function inside(p: [number, number, number], b: Box3Mm, tolMm: number): boolean {
  return [0, 1, 2].every((i) => p[i]! >= b.min[i]! - tolMm && p[i]! <= b.max[i]! + tolMm);
}

/**
 * Parametric W/H/D grip pads (ParametricDimGizmo) — PlaneGeometry + MeshBasicMaterial
 * whose centre sits on the module's bounding box.
 */
export function gizmoPadsNear(objs: QaObject[], box: Box3Mm, tolMm = 25): QaObject[] {
  return objs.filter(
    (o) =>
      o.visible &&
      o.geometry.type === 'PlaneGeometry' &&
      o.material.some((m) => m.name === 'MeshBasicMaterial') &&
      inside(centerOf(o.worldBoxMm), box, tolMm)
  );
}
