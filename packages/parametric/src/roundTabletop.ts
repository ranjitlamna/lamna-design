/**
 * Unit-box mesh of a tabletop milled with a radius in physical millimetres.
 * Offsetting the ellipse along its normal keeps the radius uniform on resized tops.
 */
export function easedRoundTabletop(width: number, height: number, depth: number, radius: number) {
  const a = width / 2;
  const b = depth / 2;
  const minor = Math.min(a, b);
  const major = Math.max(a, b);
  const edge = Math.min(radius, height * .49, minor ** 2 / major * .6);
  const silhouette = Math.acos(1 - Math.min(.2 / major, .02));
  const segments = Math.min(256, Math.max(48, 4 * Math.ceil(Math.PI / (4 * silhouette))));
  const steps = 6;
  const angles = Array.from({ length: steps + 1 }, (_, i) => i * Math.PI / (2 * steps));
  const lowerRings = angles.map(angle => ({
    inset: edge * (1 - Math.sin(angle)),
    y: -height / 2 + edge * (1 - Math.cos(angle)),
    radial: Math.sin(angle),
    vertical: -Math.cos(angle),
  }));
  const upperRings = lowerRings.slice().reverse().map(ring => ({ ...ring, y: -ring.y, vertical: -ring.vertical }));
  const rings = [...lowerRings, ...upperRings];
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const ellipse = Array.from({ length: segments }, (_, i) => {
    const angle = i * 2 * Math.PI / segments;
    const x = Math.cos(angle);
    const z = Math.sin(angle);
    const length = Math.hypot(x / a, z / b);
    return { x: x * a, z: z * b, nx: x / a / length, nz: z / b / length };
  });

  for (const ring of rings) for (const point of ellipse) {
    positions.push((point.x - ring.inset * point.nx) / width, ring.y / height,
      (point.z - ring.inset * point.nz) / depth);
    // Store normals in unit-box space so either renderer can apply its normal transform.
    const nx = point.nx * ring.radial * width;
    const ny = ring.vertical * height;
    const nz = point.nz * ring.radial * depth;
    const length = Math.hypot(nx, ny, nz);
    normals.push(nx / length, ny / length, nz / length);
  }

  for (let row = 0; row < rings.length - 1; row++) for (let i = 0; i < segments; i++) {
    const lower = row * segments;
    const upper = lower + segments;
    const next = (i + 1) % segments;
    indices.push(lower + i, upper + i, upper + next, lower + i, upper + next, lower + next);
  }

  const bottom = positions.length / 3;
  const top = bottom + 1;
  const last = (rings.length - 1) * segments;
  positions.push(0, -.5, 0, 0, .5, 0);
  normals.push(0, -1, 0, 0, 1, 0);
  for (let i = 0; i < segments; i++) {
    const next = (i + 1) % segments;
    indices.push(bottom, i, next, top, last + next, last + i);
  }
  return { positions, indices, normals };
}
