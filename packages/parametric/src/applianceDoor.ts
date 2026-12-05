/** Rolled edges and a shallow convex face on a pressed metal appliance door.
 * Coordinates and normals are in unit-box space for use with the part's size. */
export function formedDoorMesh(width: number, height: number, depth: number, radius: number, crown: number) {
  const size = [width, height, depth] as const;
  const r = Math.min(radius, ...size.map(n => n * .45));
  const bow = Math.min(crown, depth * .4);
  const positions: number[] = [], normals: number[] = [], indices: number[] = [];
  const vertices = new Map<string, number>();
  const grid = size.map((span, axis) => {
    const edge = [-span / 2, -span / 2 + r / 3, -span / 2 + 2 * r / 3, -span / 2 + r];
    const middle = axis === 0 ? Array.from({ length: 15 }, (_, i) => (span - 2*r) * ((i+1)/16 - .5)) : [];
    return [...edge, ...middle, ...edge.map(v => -v).reverse()];
  });
  function vertex(index: number[]) {
    const key = index.join(',');
    const existing = vertices.get(key);
    if (existing !== undefined) return existing;
    const raw = index.map((v, axis) => grid[axis]![v]!);
    const core = raw.map((v, axis) => Math.max(-size[axis]!/2+r, Math.min(size[axis]!/2-r, v)));
    const delta = raw.map((v, axis) => v - core[axis]!);
    const length = Math.hypot(...delta);
    const [nx, ny, nz] = delta.map(v => v/length) as [number, number, number];
    const x = core[0]! + r*nx, y = core[1]! + r*ny, z = core[2]! + r*nz;
    const across = 2*x/width;
    const front = .5 + z/depth;
    const dzdx = -4*bow*across*front/width, dzdz = 1-bow*across*across/depth;
    const normal = [(nx-dzdx*nz/dzdz)*width, ny*height, nz/dzdz*depth];
    const n = Math.hypot(...normal);
    const id = positions.length / 3;
    positions.push(x/width, y/height, (z - bow*across*across*front)/depth);
    normals.push(...normal.map(v => v/n));
    vertices.set(key, id);
    return id;
  }
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis+1)%3, v = (axis+2)%3;
    for (const side of [-1, 1]) {
      const at = (i: number, j: number) => {
        const index = [0, 0, 0];
        index[axis] = side < 0 ? 0 : grid[axis]!.length-1;
        index[u] = i; index[v] = j;
        return vertex(index);
      };
      for (let j = 1; j < grid[v]!.length; j++) for (let i = 1; i < grid[u]!.length; i++) {
        const a = at(i-1,j-1), b = at(i,j-1), c = at(i,j), d = at(i-1,j);
        if (side > 0) indices.push(a,b,c,a,c,d);
        else indices.push(a,c,b,a,d,c);
      }
    }
  }
  return { positions, normals, indices };
}

/** A continuous oval-section pull. The two rounded returns meet the pressed door skin. */
export function appliancePullMesh(width: number, height: number, depth: number) {
  const positions: number[] = [], normals: number[] = [], indices: number[] = [];
  const rx = width / 2, rz = Math.min(depth * .16, height * .04);
  const bendY = Math.min(height * .16, width * 1.6), bendZ = depth-rz;
  const rings: Array<[number, number, number, number]> = [];
  for (const end of [-1, 1]) {
    for (let i = 0; i <= 8; i++) {
      const angle = (end < 0 ? i : 8-i) * Math.PI / 16;
      const y = end * (height/2-rz-bendY*(1-Math.cos(angle)));
      const z = -depth/2 + bendZ*Math.sin(angle);
      const dy = bendY*Math.sin(angle), dz = -end*bendZ*Math.cos(angle);
      const len = Math.hypot(dy, dz);
      rings.push([y, z, dy/len, dz/len]);
    }
  }
  const sides = 16;
  for (const [row, [y, z, dy, dz]] of rings.entries()) {
    for (let i = 0; i < sides; i++) {
      const a = i*2*Math.PI/sides, c = Math.cos(a), s = Math.sin(a);
      positions.push(rx*c/width, (y-rz*s*dz)/height, (z+rz*s*dy)/depth);
      const n = [width*c/rx, -height*s*dz/rz, depth*s*dy/rz];
      const length = Math.hypot(...n);
      normals.push(...n.map(v => v/length));
      if (row > 0) {
        const p = (row-1)*sides+i, q = (row-1)*sides+(i+1)%sides;
        indices.push(p, p+sides, q+sides, p, q+sides, q);
      }
    }
  }
  // Close the mounting ends. Both end faces sit within the gasket-side skin.
  for (const [row, reverse] of [[0, false], [rings.length-1, true]] as const) {
    const offset = row*sides;
    for (let i = 1; i < sides-1; i++)
      indices.push(offset, offset+(reverse ? i+1 : i), offset+(reverse ? i : i+1));
  }
  return { positions, normals, indices };
}
