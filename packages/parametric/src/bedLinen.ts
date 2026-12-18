import type { CurtainFold } from '@lamna/types';

/** Shared cloth surface in local unit coordinates, with Y up. */
export type BedLinen = 'duvet' | 'relaxed-duvet' | 'pillow' | 'cushion' | 'throw' | 'quilt' | 'fold' | 'curtain';
export type CurtainPanel = 'left' | 'right';
export type LinenMesh = { positions: number[]; indices: number[]; columns: number; rows: number };

const surfaces = new Map<string, LinenMesh>();
const curtainSurfaces = new Map<string, LinenMesh>();
const curtainGatherFits = new Map<string, number>();
const curtainFitDrops = [.25, .5, .75];
const maximumCurtainGather = 4;

export function curtainPanelWidth(railWidth: number, openingPercent: number): number {
  return railWidth * (.25 + .31 * (1 - openingPercent / 100));
}

function curtainSection(u: number, drop: number, hand: number, gather: number, foldStyle?: CurtainFold) {
  if (foldStyle === 'wave') {
    const guide = 1 - Math.exp(-15 * drop);
    const x = u * (.425 + .050 * drop);
    const phase = Math.PI * 3.55 * u * (1 + (gather - 1) * guide);
    return { x, z: (.065 + .28 * guide) * Math.sin(phase) };
  }
  const innerEdge = ((1 + hand * u) / 2) ** 5;
  const fan = Math.sin(Math.PI * drop * .84);
  // The heading stays at the ring positions as folds collect below the tape.
  const phaseScale = 1 + (gather - 1) * (1 - Math.exp(-15 * drop));
  const basePhase = Math.PI * (3.55 * u + .23 * Math.sin(4.65 * u + hand * .9)
    + .55 * fan * Math.sin(3.3 * u + 1.8 * drop + hand) + .19 * hand * drop);
  const phase = basePhase + Math.PI * 3.55 * (phaseScale - 1) * u;
  const tape = 1 - Math.exp(-16 * drop);
  const hem = Math.exp(-(((1 - drop) / .033) ** 2));
  const pocket = Math.exp(-(((drop - .17) / .10) ** 2));
  const fullness = .27 + .078 * Math.sin(6.1 * u + 4.7 * drop + hand) + .045 * drop;
  const x = u * (.425 + .052 * drop) + .025 * fan * Math.sin(3.4 * u + hand) - hand * .027 * innerEdge * fan;
  const fold = (angle: number) => (.065 + tape * fullness) * Math.sin(angle)
    + .025 * pocket * Math.sin(2.3 * angle - hand);
  // Keep the side hems on their drape as more pleats collect inside the panel.
  const edgeDistance = Math.min(1, (1 - Math.abs(u)) / .18);
  const interior = edgeDistance * edgeDistance * (3 - 2 * edgeDistance);
  const baseline = fold(basePhase);
  const z = baseline + interior * (fold(phase) - baseline) + .075 * innerEdge * fan + .022 * hem;
  return { x, z };
}

function averageCurtainWidth(width: number, depth: number, hand: number, gather: number, foldStyle?: CurtainFold): number {
  const steps = 144;
  let length = 0;
  for (const drop of curtainFitDrops) {
    let previous = curtainSection(-1, drop, hand, gather, foldStyle);
    for (let i = 1; i <= steps; i++) {
      const point = curtainSection(2 * i / steps - 1, drop, hand, gather, foldStyle);
      length += Math.hypot((point.x - previous.x) * width, (point.z - previous.z) * depth);
      previous = point;
    }
  }
  return length / curtainFitDrops.length;
}

/** Retain the developed fabric width across the panel body as it opens. */
export function curtainGatherForWidth(width: number, depth: number, closedWidth: number, panel: CurtainPanel, foldStyle?: CurtainFold): number {
  if (!(width > 0 && depth > 0 && closedWidth > width)) return 1;
  const key = [width, depth, closedWidth, panel, foldStyle ?? 'relaxed'].join(':');
  const cached = curtainGatherFits.get(key);
  if (cached !== undefined) return cached;
  const hand = panel === 'left' ? 1 : -1;
  const target = averageCurtainWidth(closedWidth, depth, hand, 1, foldStyle);
  let low = 1, high = maximumCurtainGather;
  for (let i = 0; i < 13; i++) {
    const middle = (low + high) / 2;
    if (averageCurtainWidth(width, depth, hand, middle, foldStyle) < target) low = middle;
    else high = middle;
  }
  const gather = Math.round((low + high) * 50) / 100;
  if (curtainGatherFits.size >= 128) curtainGatherFits.delete(curtainGatherFits.keys().next().value!);
  curtainGatherFits.set(key, gather);
  return gather;
}

type CurtainHeading = { width: number; depth: number; closedWidth: number };

export function curtainLinenMesh(part: {
  size: readonly [number, number, number];
  curtainPanel?: CurtainPanel;
  curtainGather?: number;
  curtainFold?: CurtainFold;
  curtainClosedWidth?: number;
}): LinenMesh {
  const [width, , depth] = part.size;
  const closedWidth = part.curtainClosedWidth;
  return bedLinenMesh('curtain', part.curtainPanel, part.curtainGather, part.curtainFold,
    closedWidth !== undefined && closedWidth > width && width > 0 && depth > 0
      ? { width, depth, closedWidth } : undefined);
}

function fittedCurtainHeading(columns: number, rows: number, hand: number, gather: number,
  foldStyle: CurtainFold | undefined, { width, depth, closedWidth }: CurtainHeading) {
  const sections = Array.from({ length: rows + 1 }, (_, row) => Array.from({ length: columns + 1 }, (_, column) =>
    curtainSection(2 * column / columns - 1, row / rows, hand, gather, foldStyle)));
  let nearest = 0, farthest = 0;
  for (const section of sections) {
    for (const { z } of section) {
      nearest = Math.min(nearest, z);
      farthest = Math.max(farthest, z);
    }
  }

  const headingRows = Math.ceil(rows * .30);
  return sections.slice(0, headingRows).map((section, row) => {
    let previous = curtainSection(-1, row / rows, hand, 1, foldStyle);
    let targetWidth = 0;
    for (let column = 1; column <= columns; column++) {
      const current = curtainSection(2 * column / columns - 1, row / rows, hand, 1, foldStyle);
      targetWidth += Math.hypot((current.x - previous.x) * closedWidth, (current.z - previous.z) * depth);
      previous = current;
    }

    // Take up the heading fabric between the existing carriers. They sit at
    // 12% of the projected panel width and stay at their original depth.
    const pleat = section.map(({ x }, column) => {
      const carrier = x / .12;
      const interval = Math.floor(carrier);
      const position = carrier - interval;
      const edge = Math.min(1, Math.min(column, columns - column) / (columns * .12));
      return hand * (Math.abs(interval) % 2 ? -1 : 1) * Math.sin(10 * Math.PI * position)
        * Math.sin(Math.PI * position) * edge * edge * (3 - 2 * edge);
    });
    const developedWidth = (amount: number) => {
      let length = 0;
      for (let column = 1; column <= columns; column++) {
        const a = section[column - 1]!, b = section[column]!;
        const displacement = amount * (pleat[column]! - pleat[column - 1]!);
        length += Math.hypot((b.x - a.x) * width, (b.z - a.z + displacement) * depth);
      }
      return length;
    };
    let amount = 0;
    if (developedWidth(0) < targetWidth) {
      // Do not increase the panel's overall projection toward the window or room.
      let limit = .20 * Math.min(1, (headingRows - row) / (rows * .10));
      for (const [column, { z }] of section.entries()) {
        const direction = pleat[column]!;
        if (direction > 0) limit = Math.min(limit, (farthest - z) / direction);
        if (direction < 0) limit = Math.min(limit, (nearest - z) / direction);
      }
      let low = 0, high = limit;
      for (let i = 0; i < 18; i++) {
        const mid = (low + high) / 2;
        if (developedWidth(mid) < targetWidth) low = mid;
        else high = mid;
      }
      amount = high;
    }
    return section.map(({ z }, column) => z + amount * pleat[column]!);
  });
}

export function bedLinenMesh(kind: BedLinen, panel: CurtainPanel = 'left', gather = 1, foldStyle?: CurtainFold,
  heading?: CurtainHeading): LinenMesh {
  const isCurtain = kind === 'curtain';
  const fitHeading = isCurtain && gather > 1 ? heading : undefined;
  const key = isCurtain ? [panel, gather, foldStyle ?? 'relaxed', fitHeading?.width, fitHeading?.depth,
    fitHeading?.closedWidth].join(':') : kind;
  const cache = isCurtain ? curtainSurfaces : surfaces;
  const cached = cache.get(key);
  if (cached) return cached;
  const positions: number[] = [], indices: number[] = [];
  const baseColumns = isCurtain ? Math.max(48, Math.min(144, Math.ceil(48 * gather))) : 48;
  const nx = fitHeading ? baseColumns * 3 : baseColumns;
  const nz = isCurtain ? 60 : 36;
  const headerDepth = fitHeading && fittedCurtainHeading(nx, nz, panel === 'left' ? 1 : -1, gather, foldStyle, fitHeading);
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
          const section = curtainSection(u, drop, hand, gather, foldStyle);
          x = section.x;
          y = -.496 * v + (foldStyle === 'wave' ? 0 : .004 * Math.pow(drop, 4) * (1 + .75 * Math.sin(6.3 * u + hand)));
          z = (headerDepth?.[row]?.[col] ?? section.z) - (lower ? .014 : 0);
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
          if (kind === 'duvet' || kind === 'relaxed-duvet') {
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
            if (kind === 'relaxed-duvet') {
              // Push past the bed frame before the unsupported hem drops.
              x += Math.sign(u) * .034 * roll(side);
              z += .052 * roll(foot);
              // Folds spread from the tucked corners and decay across the top.
              // Both skins receive the same displacement to keep the hem closed.
              const rightFold = u - .69 + .23 * (1 - v) - .13 * v * v;
              const leftFold = u + .71 - .25 * (1 - v) + .12 * v * v;
              const rightBunch = .21 * Math.exp(-((rightFold / .095) ** 2) - (((v - .22) / .57) ** 2));
              const leftBunch = .16 * Math.exp(-((leftFold / .09) ** 2) - (((v + .33) / .54) ** 2));
              const crossing = v + .36 - .26 * u + .19 * u * u;
              const crossFold = .14 * Math.exp(-((crossing / .07) ** 2) - (((u - .3) / .61) ** 2));
              const folds = (rightBunch + leftBunch + crossFold) * (1 - hang);
              y += .40 * broadFold * (1 - hang) - .68 * hang
                + folds + .15 * foot * foot * footFlute + .10 * side * side * sideFlute;
              const overhang = Math.max(Math.abs(x) - .488, z - .499, 0);
              y = Math.max(y, .19 - 76 * overhang) - (lower ? .06 : 0);
            } else {
              // Hold up the end of the fold where it still rests on the mattress.
              const overhang = Math.max(Math.abs(x) - .464, z - .467, 0);
              y = Math.max(y, .19 - 46 * overhang) - (lower ? .06 : 0);
            }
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
  if (isCurtain && cache.size >= 24) cache.delete(cache.keys().next().value!);
  cache.set(key, mesh);
  return mesh;
}
