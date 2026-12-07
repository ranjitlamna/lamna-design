import { BufferAttribute, type BufferGeometry } from 'three';

export const furnitureBrush = { anisotropy: .62, anisotropyRotation: Math.PI / 2 };

export function addHorizontalFurnitureBrushTangents(geometry: BufferGeometry | null) {
  addFurnitureBrushTangents(geometry, true);
}

export function addFurnitureBrushTangents(geometry: BufferGeometry | null, horizontal = false) {
  if (!geometry) return;
  const normal = geometry.getAttribute('normal');
  const tangent = new Float32Array(normal.count * 4);
  for (let i = 0; i < normal.count; i++) {
    // Cross the long brush axis with the surface normal. The material rotates the lobe back along the axis.
    const x = horizontal ? 0 : normal.getZ(i);
    const y = horizontal ? -normal.getZ(i) : 0;
    const z = horizontal ? normal.getY(i) : -normal.getX(i);
    const length = Math.hypot(x, y, z);
    tangent.set(length > 1e-6 ? [x / length, y / length, z / length, 1] : horizontal ? [0, 1, 0, 1] : [1, 0, 0, 1], i * 4);
  }
  geometry.setAttribute('tangent', new BufferAttribute(tangent, 4));
}
