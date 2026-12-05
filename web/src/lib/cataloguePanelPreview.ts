import * as THREE from 'three';
import { panelPhotoAnchor } from '@lamna/parametric';
import type { LaminateSample } from '@lamna/types';

/** Clean-photo span in metres; same unmeasured-door estimate as catalogue_laminate_mappings. */
export function estimatedCatalogueSpan(width: number, height: number) {
  const aspect = width / height;
  const v = 1.10 * (aspect <= 1 ? Math.max(.60 / aspect, 2.10) : Math.max(2.10 / aspect, .60));
  return [aspect * v, v] as const;
}

/** Start manual editing at the automatic crop of the panel's broad face. */
export function sampleFromCatalogueCrop(panelId: string, [w, h, d]: readonly [number, number, number],
  [widthMm, heightMm]: readonly [number, number]): LaminateSample {
  const thickness = Math.min(w, h, d);
  const [u, v] = panelPhotoAnchor(panelId);
  const offset = (span: number, size: number, anchor: number) => {
    const spare = span - size;
    return spare / 2 - Math.max(0, spare) * anchor;
  };
  return { widthMm, heightMm, lockProportions: true, rotationDeg: 0, wrap: 'mirror',
    offsetXmm: offset(widthMm, w === thickness ? d : w, u),
    offsetYmm: offset(heightMm, h === thickness ? d : h, v) };
}

/** Keep UV0 for authored samples and surface maps. UV1 uses centred metres. */
type Crop = {
  sizeMm: readonly [number, number, number];
  anchor: readonly [number, number];
  outer?: readonly [number, number];
  inner?: readonly [number, number];
  innerFace?: number;
  tapeFaces?: readonly number[];
};

export function addCatalogueMetreUvs(geometry: THREE.BufferGeometry, crop?: Crop) {
  const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal');
  const result = geometry.getAttribute('uv1') ?? new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
  // The texture transform is centred. Translate each face into the same clean
  // photo interval used by the native worker; oversized cuts start at zero.
  const dimensions = (face: number, [w, h, d]: Crop['sizeMm']) =>
    [face < 2 ? d : w, face === 2 || face === 3 ? d : h] as const;
  const shifts = Array.from({ length: 6 }, (_, face) => {
    const span = face === crop?.innerFace ? crop?.inner : crop?.outer;
    if (!crop || !span) return [0, 0] as const;
    const offset = (size: number, axis: 0 | 1) => {
      const spare = span[axis] - size / 1000;
      return crop.anchor[axis] * Math.max(0, spare) - spare / 2;
    };
    const [width, height] = dimensions(face, crop.sizeMm);
    return [offset(width, 0), offset(height, 1)] as const;
  });
  const tape = crop?.tapeFaces?.length ? new Uint8Array(p.count) : undefined;
  if (tape && crop?.tapeFaces) for (const group of geometry.groups) {
    if (group.materialIndex === undefined || !crop.tapeFaces.includes(group.materialIndex)) continue;
    const [width, height] = dimensions(group.materialIndex, crop.sizeMm);
    for (let j = group.start; j < group.start + group.count; j++) {
      tape[geometry.index?.getX(j) ?? j] = width > height ? 2 : 1;
    }
  }
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
    const top = Math.abs(ny) >= Math.max(Math.abs(nx), Math.abs(nz));
    const side = !top && Math.abs(nx) > Math.abs(nz);
    const face = top ? (ny > 0 ? 2 : 3) : side ? (nx > 0 ? 0 : 1) : (nz > 0 ? 4 : 5);
    const u = top ? x : side ? -Math.sign(nx)*z : Math.sign(nz)*x;
    const v = top ? -Math.sign(ny)*z : y;
    if (tape?.[i]) {
      // Match Cycles: photograph V follows the tape's length on any stock face.
      result.setXY(i, .5 + (tape[i] === 2 ? -v : u), .5 + (tape[i] === 2 ? u : v));
      continue;
    }
    const [du, dv] = shifts[face]!;
    result.setXY(i, .5 + du + u, .5 + dv + v);
  }
  geometry.setAttribute('uv1', result);
  result.needsUpdate = true;
  return geometry;
}

export function setCatalogueMetreTransform(texture: THREE.Texture, width: number, height: number,
  [u,v]: readonly [number, number] = estimatedCatalogueSpan(width, height)) {
  texture.channel = 1;
  texture.center.set(.5, .5);
  texture.repeat.set(1/u, 1/v);
  setCatalogueMirrorSampling(texture);
}

export function setCatalogueMirrorSampling(texture: THREE.Texture) {
  texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
  texture.needsUpdate = true;
}
