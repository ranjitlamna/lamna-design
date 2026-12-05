/** Shared cloth surface in local unit coordinates, with Y up. */
export type BedLinen = 'duvet' | 'pillow' | 'cushion' | 'throw' | 'quilt' | 'fold' | 'curtain';
export type CurtainPanel = 'left' | 'right';
export type LinenMesh = { positions: number[]; indices: number[]; columns: number; rows: number };

const surfaces = new Map<string, LinenMesh>();

export function bedLinenMesh(kind: BedLinen, panel: CurtainPanel = 'left'): LinenMesh {
  const key = kind === 'curtain' ? kind + '-' + panel : kind;
  const cached = surfaces.get(key);
  if (cached) return cached;
  const positions: number[] = [], indices: number[] = [];
  const nx = 48, nz = kind === 'curtain' ? 60 : 36;
  // Two skins share their perimeter strip. The turned hem remains visible in low views.
  for (const lower of [false, true]) {
    for (let row = 0; row <= nz; row++) {
      const v = 2 * row / nz - 1;
      for (let col = 0; col <= nx; col++) {
        const u = 2 * col / nx - 1;
        let x: number, y: number, z: number;
        if (kind === 'pillow' || kind === 'cushion') {
          const loft = Math.pow(Math.max(0, (1 - u * u) * (1 - v * v)), 0.56);
          x = 0.5 * u * (1 - 0.095 * Math.pow(v, 6));
          z = 0.5 * v * (1 - 0.085 * Math.pow(u, 6));
          const crease = 0.04 * Math.sin(u * 19 + v * 5) * Math.pow(Math.abs(v), 3) * loft;
          y = (lower ? -1 : 1) * (0.025 + 0.45 * loft + crease);
          if (kind === 'pillow') {
            // A filled pillow pushes against the stitched case, with deeper
            // gathers at the short ends and a slightly fuller corner.
            const bunchedEnd = Math.abs(u) ** 5 * Math.sin(9 * v + 4 * u);
            const caseGather = Math.abs(v) ** 5 * Math.sin(15 * u - 2 * v);
            x *= 1 + .022 * v;
            z += .018 * bunchedEnd;
            const roll = .062 * (1 + u) * loft;
            y += roll + (lower ? 0 : loft * (.10 * bunchedEnd + .077 * caseGather));
          }
          if (kind === 'cushion') {
            const edgeDepth = 1 - Math.max(Math.abs(u), Math.abs(v));
            // Pinched corners and a sewn welt carry the silhouette of an upright cushion.
            const welt = .025 * Math.exp(-Math.pow((edgeDepth - .035) / .034, 2));
            const pleat = .052 * Math.sin(24 * u + 3 * v) * Math.exp(-7 * edgeDepth) * loft;
            const face = y + (lower ? -1 : 1) * (welt + pleat);
            const pinch = Math.exp(-((u-.12)**2)/.048) * Math.max(0,-v)**3;
            const gathered = Math.sin(13*u+4*v) * Math.exp(-8*(1-Math.abs(v))) * loft;
            y = -z - .075*pinch - .03*(1-u*u)*Math.max(0,-v)**4;
            z = (face + .08*gathered) * 1.12 + .92*z - .08*pinch;
          }
        } else if (kind === 'curtain') {
          const drop = (1 + v) / 2;
          const hand = panel === 'left' ? 1 : -1;
          const innerEdge = Math.pow((1 + hand * u) / 2, 5);
          const fan = Math.sin(Math.PI * drop * .84);
          // The tape holds the gathers in place. Each panel hangs on its own
          // vertical grain, with some folds merging before reaching the hem.
          const phase = Math.PI * (3.55 * u + .23 * Math.sin(4.65 * u + hand * .9)
            + .55 * fan * Math.sin(3.3 * u + 1.8 * drop + hand) + .19 * hand * drop);
          const wave = Math.sin(phase);
          const tape = 1 - Math.exp(-16 * drop);
          const hem = Math.exp(-Math.pow((1 - drop) / .033, 2));
          const pocket = Math.exp(-Math.pow((drop - .17) / .10, 2));
          const fullness = .27 + .078 * Math.sin(6.1 * u + 4.7 * drop + hand) + .045 * drop;
          x = u * (.425 + .052 * drop) + .025 * fan * Math.sin(3.4 * u + hand)
            - hand * .027 * innerEdge * fan;
          y = -.496 * v + .004 * Math.pow(drop, 4) * (1 + .75 * Math.sin(6.3 * u + hand));
          z = (.065 + tape * fullness) * wave + .025 * pocket * Math.sin(2.3 * phase - hand)
            + .075 * innerEdge * fan + .022 * hem - (lower ? .014 : 0);
        } else if (kind === 'fold') {
          x = u * (.495 - .012 * Math.pow(v, 8));
          z = v * (.493 - .012 * Math.pow(u, 8));
          const round = Math.pow(Math.max(0,(1 - u*u) * (1 - v*v)), .18);
          y = (lower ? -1 : 1) * (.13 + .31 * round) + .022 * Math.sin(13 * u + 3 * v);
        } else {
          const side = Math.min(1, Math.max(0, (Math.abs(u) - 0.78) / 0.22));
          const foot = Math.min(1, Math.max(0, (v - 0.79) / 0.21));
          const hang = Math.max(side * side, foot * foot);
          // Arc around the mattress edge before the loose fabric hangs vertically.
          const roll = (t: number) => Math.sin(t * Math.PI / 2);
          x = Math.sign(u) * (Math.min(Math.abs(u), 0.78) / 0.78 * 0.46 + 0.036 * roll(side));
          z = v < 0.79 ? v * 0.5 : 0.395 + 0.102 * roll(foot);
          const pleat = Math.sin(3 * u + 18 * v) + 0.55 * Math.sin(19 * u - 5 * v);
          x += 0.004 * side * Math.sin(v * 20);
          z += 0.005 * (foot * Math.cos(17 * u) + Math.pow(Math.max(0,-v), 5) * Math.sin(8 * u));
          y = 0.29 + 0.11 * (1 - u * u) + 0.045 * pleat - 0.69 * hang - (lower ? 0.06 : 0);
          if (kind === 'duvet') {
            // The fabric gathers towards one corner. The folds fade across the
            // supported top, then continue down the side and under the hem.
            const turn = v - .24 + .37 * u + .17 * u * u;
            const broadFold = .23 * Math.exp(-((turn / .13) ** 2) - (((u + .21) / .70) ** 2));
            const crease = .08 * Math.exp(-(((turn - .12) / .075) ** 2) - (((u + .16) / .62) ** 2));
            const gatherAt = u + .58 - .28 * v + .24 * v * v;
            const gather = .13 * Math.exp(-((gatherAt / .1) ** 2) - (((v + .22) / .51) ** 2));
            const footGather = Math.exp(-(((u + .55) / .26) ** 2));
            const footFlute = Math.sin(10 * u + 4.7 * u * u + 2) * footGather;
            const sideFlute = Math.sin(9 * v - 3 * v * v + 1.7) * (.55 + .24 * u);
            // Use the same monotonic arc for the hem and its displacement.
            // A linear offset can make faces fold through each other at the end of the arc.
            x += .009 * roll(side) * sideFlute - .004 * side * Math.sin(v * 20);
            z += .018 * roll(foot) * footFlute - .005 * foot * Math.cos(17 * u);
            const hangVariation = .13 * foot * foot * footFlute + .075 * side * side * sideFlute;
            y = .235 + .065 * (1 - u * u) + (broadFold - crease + gather) * (1 - hang)
              - .73 * hang + hangVariation;
            // Hold up the end of the fold where it still rests on the mattress.
            const overhang = Math.max(Math.abs(x) - .464, z - .467, 0);
            y = Math.max(y, .19 - 46 * overhang) - (lower ? .06 : 0);
          } else if (kind === 'quilt') {
            // Let folds bunch along a curved diagonal and taper into the
            // supported fabric. The side and foot still drop over the mattress.
            const diagonal = v - .16 - .24 * u + .1 * u * u;
            const ridge = .16 * Math.exp(-((diagonal / .18) ** 2) - (((u + .18) / .8) ** 2));
            const trough = .060 * Math.exp(-(((diagonal - .21) / .105) ** 2) - (((u + .1) / .72) ** 2));
            const gather = .084 * Math.exp(-(((u + .49 + .19 * v) / .115) ** 2) - (((v + .44) / .48) ** 2));
            const wrinkles = .032 * Math.sin(15 * u + 5 * v + 6 * v * v) * (side + foot);
            const cell = Math.sin(2.5 * Math.PI * (u + 1)) * Math.sin(2 * Math.PI * (v + 1));
            const padding = .045 * cell * cell;
            y = .245 + .09 * (1 - u * u) + ((ridge - trough + gather) * .55 + padding) * (1 - hang)
              - .69 * hang + wrinkles - (lower ? .06 : 0);
          }
          if (kind === 'throw') {
            // The fold fans out from a grabbed corner. Keep the two skins a cloth thickness apart.
            const ridge = Math.exp(-((u + .36*v - .27)**2) / .034);
            y += .19 * ridge * (.68 - .32*v) + .053 * Math.sin(11*u + 4*v*v) * (1 - hang);
            if (lower) y += .046;
          }
        }
        positions.push(x, y, z);
      }
    }
  }
  const stride = nx + 1, skin = stride * (nz + 1);
  for (let row = 0; row < nz; row++) {
    for (let col = 0; col < nx; col++) {
      const a = row * stride + col, b = a + 1, c = a + stride, d = c + 1;
      indices.push(a,c,b, b,c,d, a+skin,b+skin,c+skin, b+skin,d+skin,c+skin);
    }
  }
  const edge = (a: number, b: number) => indices.push(a,b,b+skin, a,b+skin,a+skin);
  for (let col = 0; col < nx; col++) {
    edge(col,col+1);
    edge(nz*stride+col+1,nz*stride+col);
  }
  for (let row = 0; row < nz; row++) {
    edge((row+1)*stride,row*stride);
    edge(row*stride+nx,(row+1)*stride+nx);
  }
  const mesh = { positions, indices, columns: nx + 1, rows: nz + 1 };
  surfaces.set(key, mesh);
  return mesh;
}
