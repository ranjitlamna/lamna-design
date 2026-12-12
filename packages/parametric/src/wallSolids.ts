import type { Door, Point2D, Space, Wall, WallSideTreatment, WallTreatment, WindowOpening } from '@lamna/types';
import { modulePlanCorners } from './planDrawScale.js';
import { isArcWall, wallLength, wallPointAtDistance } from './arcs.js';
import { pointInPolygon } from './placementWarnings.js';
import { ROOM_WALL_JOIN_MM } from './roomPerimeter.js';
import { wallPlasterVariationPercent } from './materialAppearance.js';
import { buildWindowArch, type WindowProfileGeometry } from './windowArch.js';

/** A solid wall chord, measured in plan millimetres with heights above finished floor. */
export function wallChord(wall: Wall, start: number, length: number, bottom: number, height: number) {
  const a = wallPointAtDistance(wall, start);
  const b = wallPointAtDistance(wall, start + length);
  return { wallId: wall.id, x: a.x, z: a.y, length: Math.hypot(b.x - a.x, b.y - a.y),
    angleDeg: Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI,
    thickness: wall.thickness, bottom, height };
}

export function wallChordPlanCorners(part: ReturnType<typeof wallChord>) {
  const a = part.angleDeg * Math.PI / 180, half = part.thickness / 2;
  return modulePlanCorners({ x: part.x + Math.sin(a) * half, y: part.z - Math.cos(a) * half,
    width: part.length, depth: part.thickness, orientation: part.angleDeg });
}

export function openingFrameDimensions(o: Door | WindowOpening, wall: Wall | undefined, window: boolean) {
  return {
    frame: o.frameThickness ?? (window ? 50 : 60),
    depth: o.jambDepth ?? (wall ? wall.thickness * 1.05 : null),
    header: o.headerHeight ?? 80,
  };
}

export function windowLevelsAndProjection(w: WindowOpening) {
  return { sill: w.sillHeight ?? 900, projection: w.sillProjection ?? 40 };
}

/** Closed leaf or pane shown in a presentation. This does not change the scheduled rough opening. */
export function openingInfill(wall: Wall, opening: Door | WindowOpening, kind: 'door' | 'window') {
  const part = wallChord(wall, opening.position, opening.width, 0, opening.height);
  const angle = part.angleDeg * Math.PI / 180;
  const frame = openingFrameDimensions(opening, wall, kind === 'window').frame;
  const width = Math.max(1, part.length - frame);
  const thickness = kind === 'door' ? ((opening as Door).thickness ?? 40) : 6;
  const sill = kind === 'window' ? (opening as WindowOpening).sillHeight ?? 900 : 0;
  const glazing = kind === 'window' ? (opening as WindowOpening).glazing : undefined;
  const height = kind === 'window' ? Math.max(1, opening.height - frame) : opening.height;
  const arch = kind === 'window' ? buildWindowArch(wall, opening as WindowOpening) : undefined;
  return { key: opening.id, kind, width, height, depth: thickness,
    x: part.x + Math.cos(angle) * part.length / 2 - width / 2,
    z: part.z + Math.sin(angle) * part.length / 2 - thickness / 2, y: sill + opening.height / 2,
    rotation: part.angleDeg, color: kind === 'door' ? '#805438' : '#ffffff',
    ...(glazing && { glazing }),
    ...(arch && { geometry: glazing === 'frosted' ? arch.solidGlass : arch.glass, previewGeometry: arch.solidGlass }) };
}

type DoorPresentationPart = ReturnType<typeof openingInfill> & {
  materialName?: string;
  roughness?: number;
  metallic?: number;
  cornerRadiusMm?: number;
};

/** Appearance of a closed door. Panel and lever parts are presentation geometry. */
export function doorPresentationParts(wall: Wall, door: Door): DoorPresentationPart[] {
  const leaf = openingInfill(wall, door, 'door');
  const { width, height, depth, rotation } = leaf;
  const color = door.presentationColor ?? leaf.color;
  const finish = door.presentationFinish === 'wood-veneer'
    ? { color, materialName: 'stained-teak-veneer', roughness: .44, metallic: 0 } : { color };
  const angle = rotation * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const cx = leaf.x + width / 2, cz = leaf.z + depth / 2;
  const parts: DoorPresentationPart[] = [];
  const add = (name: string, u: number, y: number, v: number, w: number, h: number, d: number,
    appearance: Pick<DoorPresentationPart, 'color' | 'roughness' | 'metallic' | 'cornerRadiusMm' | 'materialName'>) => {
    parts.push({ key: door.id + '-' + name, kind: 'door', x: cx + u * cos - v * sin - w / 2,
      z: cz + u * sin + v * cos - d / 2, y, width: w, height: h, depth: d, rotation, ...appearance });
  };
  if (door.presentationStyle === 'recessed-panel' && width >= 200 && height >= 350 && depth >= 18) {
    const stile = Math.min(94, width * .18), rail = Math.min(112, height * .18);
    const panelWidth = width - 2 * stile, panelHeight = height - 2 * rail;
    const recess = Math.min(9, depth / 4);
    add('left-stile', -(width - stile) / 2, height / 2, 0, stile, height, depth, finish);
    add('right-stile', (width - stile) / 2, height / 2, 0, stile, height, depth, finish);
    add('top-rail', 0, height - rail / 2, 0, panelWidth, rail, depth, finish);
    add('bottom-rail', 0, rail / 2, 0, panelWidth, rail, depth, finish);
    add('recessed-field', 0, height / 2, 0, panelWidth, panelHeight, depth - 2 * recess, finish);
  } else {
    parts.push({ ...leaf, ...finish });
  }

  if (!door.leverFinish || door.leverFinish === 'none' || width < 280 || height < 350) return parts;
  const latchSide = door.swingDirection === 'right' ? -1 : 1;
  const latch = latchSide * (width / 2 - 56);
  const y = Math.min(1000, height / 2);
  const metal = door.leverFinish === 'matte-black'
    ? { color: '#232326', roughness: .52, metallic: .32 }
    : { color: '#b2b5b9', roughness: .3, metallic: .85, materialName: 'brushed-steel' };
  for (const side of [-1, 1]) {
    add('lever-plate-' + side, latch, y, side * (depth / 2 + 2.9), 43, 146, 6, { ...metal, cornerRadiusMm: 2 });
    add('lever-neck-' + side, latch, y, side * (depth / 2 + 20), 21, 21, 30, { ...metal, cornerRadiusMm: 3 });
    add('lever-grip-' + side, latch - latchSide * 46, y, side * (depth / 2 + 35), 112, 18, 17, { ...metal, cornerRadiusMm: 3.5 });
  }
  return parts;
}

/** Jambs, heads and sills use the same plan stations as their openings. */
export function openingTrim(wall: Wall, doors: NonNullable<Space['doors']>, windows: NonNullable<Space['windows']>, windowFrameColor?: Space['windowFrameColor'], windowFrameSheen?: Space['windowFrameSheen']) {
  const parts: Array<{ key: string; x: number; z: number; y: number; width: number; depth: number; height: number; rotation: number; color: string; roughness?: number; geometry?: WindowProfileGeometry; openingProfile?: true }> = [];
  if (wall.hidden) return parts;
  const frameRoughness = windowFrameSheen && { matte: .72, satin: .4, gloss: .22 }[windowFrameSheen];
  const continuousTrim = new Map<string, (typeof parts)[number]>();
  const straight = !isArcWall(wall);
  const holes = [...doors.map(o => ({ o, sill: 0, projection: 0, window: false })),
    ...windows.map(o => ({ o, ...windowLevelsAndProjection(o), window: true }))].sort((a, b) => a.o.position - b.o.position);
  for (const { o, sill, projection, window } of holes) {
    if (o.wallId !== wall.id || o.hidden) continue;
    const a = wallPointAtDistance(wall, o.position), b = wallPointAtDistance(wall, o.position + o.width);
    const span = Math.hypot(b.x-a.x, b.y-a.y);
    if (!span) continue;
    const rotation = Math.atan2(b.y-a.y, b.x-a.x)*180/Math.PI;
    const { frame, depth, header } = openingFrameDimensions(o, wall, window);
    const arch = window ? buildWindowArch(wall, o as WindowOpening) : undefined;
    const t = arch ? arch.rail * 2 : frame;
    if (depth === null) continue;
    const push = (name: string, cx: number, cz: number, y: number, width: number, height: number, d: number, color: string) => {
      if (Math.min(width,height,d) <= 0) return;
      const roughness = window && frameRoughness !== undefined && (name === 'left' || name === 'right' || name === 'head' || name.endsWith('-rail') || name.startsWith('glazing-bar-'))
        ? frameRoughness : undefined;
      const part = { key: o.id+'-'+name, x: cx-width/2, z: cz-d/2, y, width, height, depth: d, rotation, color,
        ...(roughness !== undefined && { roughness }) };
      if (straight && ['left', 'right', 'head', 'sill'].includes(name)) {
        // Adjacent windows can share a jamb or a length of casing. Two boxes
        // in the same plane produce black patches at the joins in Cycles.
        const profile = [name === 'right' ? 'left' : name, y, height, d, color].join('|');
        const prior = continuousTrim.get(profile);
        if (prior) {
          const dx = (b.x-a.x)/span, dz = (b.y-a.y)/span;
          const px = prior.x + prior.width/2, pz = prior.z + prior.depth/2;
          const station = (cx-px)*dx + (cz-pz)*dz;
          if (Math.abs(station) <= (prior.width + width)/2 + 0.001) {
            const left = Math.min(-prior.width/2, station-width/2);
            const right = Math.max(prior.width/2, station+width/2);
            prior.width = right-left;
            prior.x = px + dx*(left+right)/2 - prior.width/2;
            prior.z = pz + dz*(left+right)/2 - prior.depth/2;
            return;
          }
        }
        continuousTrim.set(profile, part);
      }
      parts.push(part);
    };
    const cx = (a.x+b.x)/2, cz = (a.y+b.y)/2;
    const frameColor = window ? windowFrameColor : undefined;
    const jambHeight = arch ? o.height / 2 + arch.spring : o.height;
    const jambWidth = arch ? arch.rail : t;
    const jambShift = arch ? jambWidth / 2 : 0;
    const dx = (b.x-a.x)/span, dz = (b.y-a.y)/span;
    push('left', a.x+dx*jambShift, a.y+dz*jambShift, sill+jambHeight/2, jambWidth, jambHeight, depth, frameColor ?? '#fafaf9');
    push('right', b.x-dx*jambShift, b.y-dz*jambShift, sill+jambHeight/2, jambWidth, jambHeight, depth, frameColor ?? '#fafaf9');
    if (!arch) push('head', cx, cz, sill+o.height+header/2, span+2*t, header, depth, frameColor ?? '#e7e5e4');
    if (arch?.frame) parts.push({ key: o.id+'-arch-head', x: cx-span/2, z: cz-depth/2, y: sill+o.height/2,
      width: span, depth, height: o.height, rotation, color: frameColor ?? '#fafaf9', roughness: frameRoughness,
      geometry: arch.frame, openingProfile: true });
    if (window) {
      push('sill', cx, cz, sill-30, span+2*t, 60, depth+2*projection, '#d6d3d1');
      // The head casing and projecting sill sit outside the opening. The glass
      // also needs a frame inside the opening, flush with the inner jamb edges.
      const paneWidth = span - t, paneHeight = o.height - t;
      if (t <= 0 || paneWidth <= 0 || paneHeight <= 0) continue;
      const rail = t / 2;
      const paneBottom = sill + rail, paneTop = paneBottom + paneHeight;
      push('bottom-rail', cx, cz, sill + rail/2, paneWidth, rail, depth, frameColor ?? '#fafaf9');
      if (!arch) push('top-rail', cx, cz, paneTop + rail/2, paneWidth, rail, depth, frameColor ?? '#fafaf9');
      // A narrow seal sits against both faces of the 6 mm pane. Keep its
      // visible width proportional on small openings and unusually thin frames.
      const seal = Math.min(5, rail/2, paneWidth/4, paneHeight/4);
      const sealDepth = Math.min(14, depth);
      const offset = (paneWidth-seal)/2;
      const sealHeight = arch ? jambHeight - rail - seal : paneHeight - 2*seal;
      const sealY = arch ? paneBottom + seal/2 + sealHeight/2 : sill + o.height/2;
      push('seal-left', cx-dx*offset, cz-dz*offset, sealY, seal, sealHeight, sealDepth, '#42413d');
      push('seal-right', cx+dx*offset, cz+dz*offset, sealY, seal, sealHeight, sealDepth, '#42413d');
      if (!arch) push('seal-top', cx, cz, paneTop-seal/2, paneWidth, seal, sealDepth, '#42413d');
      push('seal-bottom', cx, cz, paneBottom+seal/2, paneWidth, seal, sealDepth, '#42413d');

      const opening = o as WindowOpening;
      const columns = opening.glazingColumns ?? 1, rows = opening.glazingRows ?? 1;
      // Fit applied bars to both faces of the same intact 6 mm pane.
      const barDepth = Math.min(12, (depth - 6)/2);
      if (barDepth <= 0 || (columns === 1 && rows === 1)) continue;
      const barWidth = Math.min(opening.glazingBarWidth ?? Math.min(26, rail),
        paneWidth/(4*columns), paneHeight/(4*rows));
      const windowColor = frameColor ?? '#fafaf9';
      const paneCenterY = sill + o.height/2;
      for (const side of [-1, 1]) {
        const faceOffset = side * (6 + barDepth)/2;
        const faceX = cx - dz*faceOffset, faceZ = cz + dx*faceOffset;
        for (let col = 1; col < columns; col++) {
          const station = paneWidth * (col/columns - .5);
          const end = arch ? paneCenterY + arch.spring + arch.innerRise *
            Math.sqrt(Math.max(0,1-((Math.abs(station)+barWidth/2)/arch.innerHalf)**2)) : paneTop-seal;
          const start = paneBottom+seal;
          push(`glazing-bar-${side}-column-${col}`, faceX+dx*station, faceZ+dz*station,
            arch ? (end+start)/2 : paneCenterY, barWidth, arch ? end-start : paneHeight-2*seal, barDepth, windowColor);
        }
        // End each horizontal bar at a stile or seal to avoid overlapping visible faces.
        for (let row = 1; row < rows; row++) {
          const level = paneBottom + paneHeight*row/rows;
          const relative = arch ? Math.max(0,level-paneCenterY-arch.spring+barWidth/2)/arch.innerRise : 0;
          const halfAtLevel = paneWidth/2*Math.sqrt(Math.max(0,1-relative*relative));
          for (let col = 0; col < columns; col++) {
            const left = Math.max(-halfAtLevel, paneWidth*(col/columns-.5) + (col === 0 ? seal : barWidth/2));
            const right = Math.min(halfAtLevel, paneWidth*((col+1)/columns-.5) - (col === columns-1 ? seal : barWidth/2));
            const station = (left + right)/2;
            push(`glazing-bar-${side}-row-${row}-${col}`, faceX+dx*station, faceZ+dz*station,
              level, right-left, barWidth, barDepth, windowColor);
          }
        }
      }
    }
  }
  return parts;
}

export function openingArchMasonry(wall: Wall, win: WindowOpening) {
  const arch = !wall.hidden && !win.hidden && buildWindowArch(wall, win);
  if (!arch) return [];
  const panel = openingInfill(wall, win, 'window');
  return arch.masonry.map((geometry, i) => ({
    key: win.id + '-arch-reveal-' + i,
    x: panel.x + (panel.width - win.width) / 2,
    z: panel.z + (panel.depth - wall.thickness) / 2,
    y: panel.y,
    rotation: panel.rotation,
    width: win.width,
    height: win.height,
    depth: wall.thickness,
    geometry,
    openingProfile: true as const,
  }));
}

export function wallSolidSpans(wall: Wall, doors: NonNullable<Space['doors']>, windows: NonNullable<Space['windows']>) {
  const spans: Array<{start: number; end: number; bottom: number; top: number}> = [];
  const length = wallLength(wall);
  if (wall.hidden || length <= 0) return spans;
  const floor = wall.partialHeight?.bottom ?? 0;
  const ceiling = wall.partialHeight?.top ?? wall.height;
  const holes = [...doors.filter(d => !d.hidden && d.wallId === wall.id).map(d => ({ ...d, sill: 0 })),
    ...windows.filter(w => !w.hidden && w.wallId === wall.id).map(w => ({ ...w, sill: w.sillHeight ?? 900 }))];
  const edges = new Set([0, length]);
  for (const hole of holes) {
    edges.add(Math.min(length, Math.max(0, hole.position)));
    edges.add(Math.min(length, Math.max(0, hole.position + hole.width)));
  }
  const stops = [...edges].sort((a, b) => a - b);
  for (let i = 1; i < stops.length; i++) {
    const start = stops[i - 1]!, end = stops[i]!;
    const here = holes.filter(h => h.position < end && h.position + h.width > start)
      .sort((a, b) => a.sill - b.sill);
    const emit = (bottom: number, top: number) => {
      if (top > bottom) spans.push({ start, end, bottom, top });
    };
    let cursor = floor;
    for (const hole of here) {
      emit(cursor, Math.min(ceiling, hole.sill));
      cursor = Math.max(cursor, hole.sill + hole.height);
    }
    emit(cursor, ceiling);
  }
  return spans;
}

export function wallSolidChords(wall: Wall, doors: NonNullable<Space['doors']>, windows: NonNullable<Space['windows']>) {
  return wallSolidSpans(wall, doors, windows).flatMap(({ start, end, bottom, top }) => {
    const count = isArcWall(wall) ? Math.ceil((end - start) / 400) : 1;
    const step = (end - start) / count;
    return Array.from({ length: count }, (_, j) => {
      const station = start + j * step;
      return { chord: wallChord(wall, station, step, bottom, top - bottom), station, span: step };
    });
  });
}

export function wallSolids(wall: Wall, doors: NonNullable<Space['doors']>, windows: NonNullable<Space['windows']>) {
  return wallSolidChords(wall, doors, windows).map(part => part.chord);
}

/** Close render-only drafting seams in an already verified enclosure. */
export function wallJointChords(walls: Wall[], doors: NonNullable<Space['doors']>, windows: NonNullable<Space['windows']>) {
  const ends = walls.flatMap(wall => {
    if (wall.hidden || isArcWall(wall) || !wall.start || !wall.end) return [];
    const length = wallLength(wall);
    if (length <= ROOM_WALL_JOIN_MM) return [];
    const dx = (wall.end.x - wall.start.x) / length, dy = (wall.end.y - wall.start.y) / length;
    return [
      { wall, point: wall.start, at: 0, dx: -dx, dy: -dy },
      { wall, point: wall.end, at: length, dx, dy },
    ];
  });
  const adjacent = ends.map(a => ends.filter(b => {
    if (a.wall === b.wall) return false;
    const x = b.point.x - a.point.x, y = b.point.y - a.point.y, gap = Math.hypot(x,y);
    return gap > 1e-5 && gap <= ROOM_WALL_JOIN_MM &&
      x*a.dx + y*a.dy > .99999*gap && -x*b.dx - y*b.dy > .99999*gap;
  }));
  const spans = (end: typeof ends[number]) => wallSolidSpans(end.wall, doors, windows)
    .filter(span => Math.abs(end.at === 0 ? span.start : span.end - end.at) < 1e-5);
  return ends.flatMap((a,i) => {
    const [b] = adjacent[i]!;
    if (!b || adjacent[i]!.length !== 1) return [];
    const j = ends.indexOf(b);
    if (j <= i || adjacent[j]!.length !== 1) return [];
    const x=b.point.x-a.point.x, y=b.point.y-a.point.y;
    const aThickness = a.wall.layers?.reduce((sum,layer) => sum+layer.thickness, 0) || a.wall.thickness;
    const bThickness = b.wall.layers?.reduce((sum,layer) => sum+layer.thickness, 0) || b.wall.thickness;
    const thickness = Math.min(aThickness,bThickness,a.wall.thickness,b.wall.thickness);
    const bSpans = spans(b);
    return spans(a).flatMap(first => bSpans.flatMap(second => {
      const bottom=Math.max(first.bottom,second.bottom), top=Math.min(first.top,second.top);
      if (top <= bottom) return [];
      return [{ wallId:a.wall.id, jointWithWallId:b.wall.id, x:a.point.x, z:a.point.y,
        length:Math.hypot(x,y), angleDeg:Math.atan2(y,x)*180/Math.PI, thickness,bottom,height:top-bottom }];
    }));
  });
}

export interface WallFinishSlice extends WallSideTreatment {
  paintSheen?: WallTreatment['paintSheen'];
  plasterVariationPercent?: number;
  laminate?: WallTreatment['insideLaminate'];
  side: number;
  from: number;
  to: number;
  width: number;
  bottom: number;
  top: number;
  u: number;
  v: number;
  layer: number;
}

export function wallInsideSide(wall: Wall, roomBoundary?: Point2D[]) {
  const mid = wallPointAtDistance(wall, wallLength(wall) / 2);
  const offset = Math.max(wall.thickness / 2 + 5, 15);
  const left = { x: mid.x - Math.sin(mid.tangent) * offset, y: mid.y + Math.cos(mid.tangent) * offset };
  return !roomBoundary || pointInPolygon(left, roomBoundary) ? 1 : -1;
}

/** Clip surface finishes to solid wall chords while keeping tile origins continuous. */
export function wallFinishSlices(part: ReturnType<typeof wallSolidChords>[number], wall: Wall,
  treatments: WallTreatment[], roomBoundary?: Point2D[]): WallFinishSlice[] {
  const { chord, station, span } = part;
  const length = wallLength(wall);
  const inside = wallInsideSide(wall, roomBoundary);
  // Local finishes always sit over the whole-wall finish, including when the base is added later.
  const layers = [...treatments.filter(t => !t.shapeMask), ...treatments.filter(t => t.shapeMask)];
  return layers.flatMap((treatment, layer) => {
    if (treatment.hidden) return [];
    const mask = treatment.shapeMask;
    const u0 = mask ? Math.min(mask.u0, mask.u1) * length : 0;
    const u1 = mask ? Math.max(mask.u0, mask.u1) * length : length;
    const v0 = mask ? Math.min(mask.v0, mask.v1) * wall.height : 0;
    const v1 = mask ? Math.max(mask.v0, mask.v1) * wall.height : wall.height;
    const start = Math.max(station, u0), end = Math.min(station + span, u1);
    const bottom = Math.max(chord.bottom, v0), top = Math.min(chord.bottom + chord.height, v1);
    if (end - start < .1 || top - bottom < .1) return [];
    const finishes: WallFinishSlice[] = [];
    const addFace = (side: number, override?: WallSideTreatment) => {
      const finish = override?.tilePattern || override?.paintColor ? override : treatment;
      const laminate = side === inside ? treatment.insideLaminate : undefined;
      const tilePattern = laminate ? undefined : finish.tilePattern;
      const { paintColor } = finish;
      if (!laminate && !tilePattern && (!paintColor || (!mask && finish === treatment))) return;
      const variation = wallPlasterVariationPercent(treatment);
      finishes.push({ side, from: (start - station) / span, to: (end - station) / span, width: end - start,
        bottom, top, u: start - u0, v: bottom - v0, layer, tilePattern, paintColor,
        ...(laminate && { laminate }),
        ...(treatment.paintSheen && { paintSheen: treatment.paintSheen }),
        ...(variation !== undefined && { plasterVariationPercent: variation }) });
    };
    addFace(inside, treatment.inside);
    if (!mask || treatment.outside) addFace(-inside, treatment.outside);
    return finishes;
  });
}
