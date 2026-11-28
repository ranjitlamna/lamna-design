import type { DecorInstance } from '@lamna/types';
import { DECOR_SEED } from './decorCatalog.js';

export function placedFurnitureModel(item: DecorInstance) {
  return item.catalogModel ?? DECOR_SEED.find(entry => entry.id === item.catalogItemId);
}

export function sectionalKind(id: string) {
  if (id === 'built-in:decor:sofa-sectional-L') return 'L';
  if (id === 'built-in:decor:sofa-sectional-U') return 'U';
}

export function furnitureInstallationNote(item: DecorInstance) {
  const kind = sectionalKind(item.catalogItemId);
  if (kind === 'L') return 'Chaise on ' + (item.chaiseSide ?? 'left') + ' facing sofa';
  if (kind === 'U') return 'Chaise on both ends';
  return /^built-in:decor:app-(hob|induction|cooktop)-/.test(item.catalogItemId) ? 'Check supplier cutout template' : '';
}

/** The catalogue specifies outer dimensions. Model the main run at standard sofa depth and each return as one seat and arm. */
function sofaLayout(item: DecorInstance, width: number, depth: number) {
  const kind = sectionalKind(item.catalogItemId);
  const seats = Math.max(1, Math.round(width / 720));
  const arm = width * .09, pitch = (width - 2 * arm) / seats;
  const left = kind === 'U' || (kind === 'L' && item.chaiseSide !== 'right');
  const right = kind === 'U' || (kind === 'L' && item.chaiseSide === 'right');
  return { seats, arm, pitch, left, right, run: kind ? Math.min(900, depth) : depth, returnWidth: arm + pitch };
}

/** Nominal catalogue footprint in plan millimetres. It is independent of the manufacturer's cutting template. */
export function catalogFurnitureOutline(item: DecorInstance) {
  const entry = placedFurnitureModel(item);
  if (!entry) return [];
  const w = entry.defaultWidth * item.scale / 2, d = entry.defaultDepth * item.scale / 2;
  const yaw = item.orientation * Math.PI / 180, cos = Math.cos(yaw), sin = Math.sin(yaw);
  const { run, left, right, returnWidth } = sofaLayout(item, entry.defaultWidth, entry.defaultDepth);
  const front = -d + run * item.scale, wing = returnWidth * item.scale;
  const corners: [number, number][] = [[-w, -d], [w, -d]];
  if (right) corners.push([w,d], [w-wing,d], [w-wing,front]);
  else corners.push([w,front]);
  if (left) corners.push([-w+wing,front], [-w+wing,d], [-w,d]);
  else corners.push([-w,front]);
  const sx = item.sizeFactors?.width ?? 1, sz = item.sizeFactors?.depth ?? 1;
  if (item.catalogItemId === 'built-in:decor:desk-l-shape') {
    const leg = 600 * item.scale;
    corners.splice(0, corners.length, [-w,-d], [w,-d], [w,-d+leg], [-w+leg,-d+leg], [-w+leg,d], [-w,d]);
  }
  const round = (entry.decorKind === 'dining' || entry.decorKind === 'rug') && item.catalogItemId.includes('-round');
  const outline = round ? Array.from({ length: 48 }, (_, i) => {
    const angle = i * 2 * Math.PI / 48;
    return [w * Math.cos(angle), d * Math.sin(angle)] as const;
  }) : corners;
  return outline.map(([x, y]) => ({
    x: item.position.x + cos * x * sx + sin * y * sz,
    y: item.position.y + cos * y * sz - sin * x * sx,
  }));
}

export interface FurniturePart {
  shape: 'box' | 'cylinder' | 'sphere';
  center: [number, number, number]; // Editor X, height, plan depth, in mm.
  size: [number, number, number];
  yaw: number;
  color: string;
  roughness: number;
  metalness?: number;
  cornerRadiusMm?: number;
  sheen?: number;
}

/** Plan-aligned bounds of the placed geometry used for automatic room framing. */
export function furnitureSubject(parts: FurniturePart[]) {
  if (!parts.length) return undefined;
  let minX = Infinity, minZ = Infinity, bottom = Infinity;
  let maxX = -Infinity, maxZ = -Infinity, top = -Infinity;
  for (const { center: [x, y, z], size: [w, h, d], yaw } of parts) {
    const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
    const dx = (c * w + s * d) / 2, dz = (s * w + c * d) / 2;
    minX = Math.min(minX, x - dx); maxX = Math.max(maxX, x + dx);
    minZ = Math.min(minZ, z - dz); maxZ = Math.max(maxZ, z + dz);
    bottom = Math.min(bottom, y - h / 2); top = Math.max(top, y + h / 2);
  }
  return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, width: maxX - minX, depth: maxZ - minZ, bottom, top, yaw: 0 };
}

/** Cabinet-independent catalogue furniture. Both preview and final rendering consume these parts. */
export function catalogFurnitureParts(item: DecorInstance): FurniturePart[] {
  const catalog = placedFurnitureModel(item);
  if (!catalog) return [];
  const w = catalog.defaultWidth, h = catalog.defaultHeight, d = catalog.defaultDepth;
  const yaw = item.orientation * Math.PI / 180, scale = item.scale;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const tint = item.tint ?? '#94a3b8', wood = '#7c5a3a', leg = '#253038';
  const parts: FurniturePart[] = [];
  const sx = scale * (item.sizeFactors?.width ?? 1);
  const sy = scale * (item.sizeFactors?.height ?? 1);
  const sz = scale * (item.sizeFactors?.depth ?? 1);
  function box(x: number, y: number, z: number, width: number, height: number, depth: number, color: string, roughness = 0.6, shape: FurniturePart['shape'] = 'box', metalness = 0) {
    parts.push({
      shape, center: [item.position.x + cos * x * sx + sin * z * sz, item.z + sy * y,
      item.position.y + cos * z * sz - sin * x * sx], size: [width * sx, height * sy, depth * sz], yaw, color, roughness,
      ...(metalness > 0 && { metalness }),
    });
  }
  function legs(height: number, thickness: number) {
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      box(x * (w / 2 - thickness), height / 2, z * (d / 2 - thickness), thickness, height, thickness, leg);
    }
  }
  switch (catalog.decorKind) {
    case 'sofa': {
      const { seats, arm, pitch, left, right, run, returnWidth } = sofaLayout(item, w, d);
      const back = -d / 2, runCentre = back + run / 2, extra = d - run;
      const returns = [ ...(left ? [-1] : []), ...(right ? [1] : []) ];
      for (const side of [-1, 1]) for (const z of [back + 45, back + run - 45]) {
        box(side * (w / 2 - 45), h * .05, z, 45, h * .10, 45, leg);
      }
      for (const side of returns) for (const inset of [45, returnWidth - 45]) {
        box(side * (w / 2 - inset), h * .05, d / 2 - 45, 45, h * .10, 45, leg);
      }
      const upholstered = parts.length;
      box(0, h * .25, runCentre, w, h * .30, run, tint, .85);
      for (const side of returns) box(side * (w - returnWidth) / 2, h * .25, d / 2 - extra / 2, returnWidth, h * .30, extra, tint, .85);
      box(0, h * .67, back + run * .07, w, h * .66, run * .14, tint, .85);
      for (const side of [-1, 1]) {
        const depth = returns.includes(side) ? d : run;
        box(side * (w - arm) / 2, h * .48, back + depth / 2, arm, h * .42, depth, tint, .85);
      }
      for (let i = 0; i < seats; i++) {
        const seatX = (i + .5 - seats / 2) * pitch;
        const extension = ((left && i === 0) || (right && i === seats - 1)) ? extra : 0;
        box(seatX, h * .45, runCentre + run * .065 + extension / 2, pitch - 7, h * .12, run * .84 + extension, tint, .85);
        box(seatX, h * .72, runCentre - run * .30, pitch - 9, h * .44, run * .18, tint, .85);
      }
      for (const part of parts.slice(upholstered)) {
        part.cornerRadiusMm = Math.min(50 * Math.min(sx, sy, sz), Math.min(...part.size) * .30);
        part.roughness = item.upholstery === 'leather' ? .42 : item.upholstery === 'velvet' ? .92 : .85;
        if (item.upholstery === 'velvet') part.sheen = .8;
      }
      break;
    }
    case 'bed': {
      const id = item.catalogItemId;
      if (id.endsWith(':bed-headboard')) {
        box(0, h / 2, 0, w, h, d, tint, .85);
        break;
      }
      if (id.endsWith(':bed-bunk') || id.endsWith(':bed-loft')) {
        const post = 50, upper = h - 340;
        for (const x of [-1, 1]) for (const z of [-1, 1])
          box(x * (w - post) / 2, h / 2, z * (d - post) / 2, post, h, post, wood);
        const decks = id.endsWith(':bed-bunk') ? [270, upper] : [upper];
        for (const elevation of decks) {
          box(0, elevation - 30, 0, w - 2 * post, 60, d, wood);
          box(0, elevation + 65, 0, w - 2 * post, 130, d - 2 * post, tint, .85);
        }
        box(-(w - post) / 2, h - 65, 0, post, 85, d - 2 * post, wood);
        box((w - post) / 2, h - 65, -200, post, 85, d - 400, wood);
        for (const x of [-165, 165]) box(x, upper / 2, (d - post) / 2, post, upper, post, wood);
        for (let y = 240; y < upper; y += 240) box(0, y, (d - post) / 2, 330, 30, post, wood);
        break;
      }
      const divan = id.includes(':bed-divan') || id.endsWith(':bed-platform');
      const base = divan ? h * .65 : h * .4;
      box(0, base / 2, 0, w, base, d, wood);
      const mattress = divan ? h - base : h * .2;
      box(0, base + mattress / 2, 0, w * .96, mattress, d * .96, tint, .85);
      if (!divan) box(0, h / 2, -d / 2 + 40, w, h, 80, wood);
      break;
    }
    case 'chair': {
      const id = item.catalogItemId;
      if (id.includes(':chair-ottoman')) {
        box(0, h * .45, 0, w, h * .9, d, tint, .85);
        box(0, h * .95, 0, w, h * .1, d, tint, .85);
        break;
      }
      if (id.includes('-stool') || id.includes(':chair-bench-')) {
        legs(h - 45, 35);
        box(0, h - 22.5, 0, w, 45, d, item.tint ?? wood);
        break;
      }
      const seat = h * .48;
      legs(seat - 20, 35);
      box(0, seat, 0, w, 40, d, item.tint ?? wood);
      box(0, (h + seat) / 2, -d / 2 + 20, w, h - seat, 40, item.tint ?? wood);
      break;
    }
    case 'dining': {
      if (item.catalogItemId === 'built-in:decor:desk-l-shape') {
        const runDepth = 600, rail = 45;
        box(0, h - rail / 2, (runDepth - d) / 2, w, rail, runDepth, item.tint ?? wood);
        box((runDepth - w) / 2, h - rail / 2, runDepth / 2, runDepth, rail, d - runDepth, item.tint ?? wood);
        for (const [cx, cz] of [[-w/2+rail, -d/2+rail], [w/2-rail, -d/2+rail], [w/2-rail, -d/2+runDepth-rail], [-w/2+rail, d/2-rail], [-w/2+runDepth-rail, d/2-rail]] as const) {
          box(cx, (h - rail) / 2, cz, rail, h - rail, rail, leg);
        }
        break;
      }
      const round = item.catalogItemId.includes('-round');
      if (round) {
        for (const x of [-1, 1]) for (const z of [-1, 1])
          box(x * w * .28, (h - 45) / 2, z * d * .28, 45, h - 45, 45, leg);
      } else legs(h - 45, 45);
      box(0, h - 22.5, 0, w, 45, d, item.tint ?? wood, .6, round ? 'cylinder' : 'box');
      break;
    }
    case 'art':
      box(0, 1500, 0, w, h, Math.max(d, 40), tint);
      break;
    case 'rug':
      box(0, h / 2, 0, w, h, d, tint, .95, item.catalogItemId.includes('round') ? 'cylinder' : 'box');
      break;
    case 'plant':
      box(0, h * .18, 0, w * .65, h * .36, d * .65, '#50382b', .85, 'cylinder');
      box(0, h * .65, 0, w, h * .7, d, '#467642', .75, 'sphere');
      break;
    case 'appliance': {
      const id = item.catalogItemId;
      const steel = item.tint ?? '#cbd5e1', glass = '#10161e';
      const body = (height = h, elevation = 0) => box(0, elevation + height / 2, 0, w, height, d, steel, .35, 'box', .7);
      if (catalog?.category === 'appliance-cooling') {
        body();
        if (id.endsWith('sbs') || id.endsWith('french')) {
          box(0, h / 2, d / 2 + 1, 4, h, 2, glass);
          for (const side of [-1, 1]) box(side * 32, h * .55, d / 2 + 10, 15, h * .28, 20, glass, .4, 'box', .55);
        } else {
          if (id.includes('2d')) box(0, h * .65, d / 2 + 1, w, 5, 2, glass);
          box(w * .35, h * .48, d / 2 + 10, 15, h * .25, 20, glass, .4, 'box', .55);
          if (id.includes('2d')) box(w * .35, h * .78, d / 2 + 10, 15, h * .17, 20, glass, .4, 'box', .55);
        }
      } else if (/app-(hob|induction|cooktop)/.test(id)) {
        box(0, h / 2, 0, w, h, d, glass, .2, 'box', .3);
        const count = Number(id.match(/-(\d+)$/)?.[1] ?? 2);
        const zones: [number, number][] = count === 2 ? [[0, -.23], [0, .23]] :
          count === 3 ? [[-.25, -.23], [-.25, .23], [.25, 0]] : [[-.27, -.23], [-.27, .23], [.27, -.23], [.27, .23]];
        if (count === 5) zones.push([0, 0]);
        const diameter = Math.min(w, d) * .24;
        for (const [x, z] of zones) {
          box(x * w, h + 1, z * d, diameter, 2, diameter, '#87939e', .45, 'cylinder', .5);
          box(x * w, h + 3, z * d, diameter * .82, 2, diameter * .82, glass, .4, 'cylinder');
        }
      } else if (id.includes('hood')) {
        body(h * .4);
        box(0, h * .7, 0, w * .45, h * .6, d * .5, steel, .35, 'box', .7);
      } else if (catalog?.category === 'appliance-cleaning' || catalog?.category === 'appliance-cooking') {
        body();
        box(0, h * .92, d / 2 + 5, w * .5, 12, 12, glass, .4, 'box', .6);
        box(0, h * .45, d / 2 + 1, w * .7, h * .55, 2, glass, .15, 'box', .3);
      } else if (catalog?.category === 'appliance-elec' && /tv/i.test(catalog.name)) {
        box(0, h * .1, 0, w * .4, 20, d * .5, steel, .35, 'box', .7);
        box(0, h * .11, 0, 30, h * .1, 30, steel, .35, 'cylinder', .7);
        box(0, h * .6, 0, w, h * .8, Math.max(d, 40), glass, .15, 'box', .3);
      } else {
        body(h, catalog?.category === 'appliance-comfort' && /split|cassette/i.test(catalog.name) ? 2200 - h / 2 : 0);
      }
      break;
    }
  }
  return parts;
}
