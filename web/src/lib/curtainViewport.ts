import type { bedLinenMesh } from '@lamna/parametric';
import type { DecorInstance } from '@lamna/types';

type Cloth = ReturnType<typeof bedLinenMesh>;

export function curtainViewportSheet(mesh: Cloth): Cloth {
  const skin = mesh.columns * mesh.rows;
  if (mesh.positions.length !== 6 * skin) return mesh;
  const indices: number[] = [];
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const a = mesh.indices[i]!, b = mesh.indices[i + 1]!, c = mesh.indices[i + 2]!;
    if (a < skin && b < skin && c < skin) indices.push(a, b, c);
  }
  return { ...mesh, positions: mesh.positions.slice(0, 3 * skin), indices };
}

/** Approximate direct visibility through the weave, not the fabric's diffuse transmission. */
export function curtainViewportOpacity(fabric: DecorInstance['curtainFabric']): number {
  // Midpoints of the native opening ranges, with opaque dim-out cloth.
  return fabric === 'sheer' ? .815 : fabric === 'dim-out' ? 1 : .9665;
}

export function curtainWeaveUv(sheet: Cloth, sizeMm: readonly [number, number, number]): Float32Array {
  const { columns: cols, rows, positions } = sheet;
  const uv = new Float32Array(cols * rows * 2);
  const down = new Float64Array(cols);
  const distance = (a: number, b: number) => Math.hypot(
    (positions[3*a]! - positions[3*b]!) * sizeMm[0],
    (positions[3*a+1]! - positions[3*b+1]!) * sizeMm[1],
    (positions[3*a+2]! - positions[3*b+2]!) * sizeMm[2],
  ) / 500;
  for (let row = 0; row < rows; row++) {
    let across = 0;
    for (let col = 0; col < cols; col++) {
      const i = row*cols + col;
      if (col) across += distance(i - 1, i);
      if (row) down[col] = down[col]! + distance(i - cols, i);
      uv[2*i] = across;
      uv[2*i+1] = down[col]!;
    }
    // Like the native chart, start each row at minus half its folded span.
    for (let col = 0; col < cols; col++) uv[2*(row*cols+col)]! -= across/2;
  }
  return uv;
}
