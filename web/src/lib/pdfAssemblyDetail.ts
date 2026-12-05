import type { jsPDF } from 'jspdf';
import { runnerDepthRequirement, drawerCavityDepth, accessoryHardwareSku, drawingUnitLabel, drawingUnitNumbers, issuedStockName, modulePlanOutline, panelsOf, rightHandHinge, slidingKitSku, slidingWardrobeLayout, wardrobeBoard } from '@lamna/parametric';
import type { Module, SheetViewport, Space } from '@lamna/types';
import type { PanelSolid } from '@lamna/parametric';
import { drawingWallIndices, installDetailLines, moduleCarcassCenterYMm, unresolvedHardwareMessages, wallLetter } from '@lamna/parametric';

export interface AssemblyNotes {
  title?: string;
  unitId: string;
  roomName: string;
  blocks: Array<{ label: string; entries: string[] }>;
  references?: Array<{ label: string; image: NonNullable<Module['installationImage']> }>;
  shutterDetails?: Array<{ ref: string; part: PanelSolid }>;
}

/** Produce both projections from the same cabinet-local solids used in the 3D view. */
export function drawAssemblyDetail(doc: jsPDF, room: Space, mod: Module, view: SheetViewport) {
  const { x, y } = view.position;
  const { width, height, scale } = view;
  const style = room.moduleStyles?.find(item => item.moduleId === mod.id);
  const boards = (room.wardrobeInternals ?? []).filter(w => w.moduleId === mod.id).flatMap(insert => {
    const board = wardrobeBoard(mod, insert, style);
    return board ? [{ ...board, role: insert.kind === 'vertical-divider' ? 'divider' : 'shelf', name: insert.kind }] : [];
  });
  const panels = panelsOf(mod, undefined, { style });
  const fronts = panels.filter(p => p.frontKey);
  const sliding = slidingWardrobeLayout(mod, style?.revealMm);
  const frontRef = (key: string | undefined, index: number) =>
    key?.startsWith('sliding-') ? 'S' + key.slice('sliding-'.length) : 'F' + (index + 1);
  const solids = [...panels, ...boards];
  const rail = x + width * 0.65;
  const baseline = y + 28 + mod.height / scale;
  const lowest = Math.min(-mod.height / 2, ...solids.map(p => p.origin[1] - p.boxSize[1] / 2));
  const lowestY = baseline - (lowest + mod.height / 2) / scale;
  const frontX = x + 20;
  const sideX = frontX + mod.width / scale + 21;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(26, 46, 54);
  doc.setFontSize(12);
  doc.text('Cabinet assembly', frontX, y + 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('Dimensions in mm   |   1:' + scale, frontX, y + 19);

  function line(x1: number, y1: number, x2: number, y2: number) { doc.line(x1, y1, x2, y2); }
  function widthDimension(start: number, extent: number, label: string) {
    const end = start + extent / scale;
    const at = lowestY + 6;
    doc.setLineWidth(0.14);
    doc.setDrawColor(80);
    line(start, at, end, at);
    for (const edge of [start, end]) { line(edge, lowestY + 1, edge, at + 1); line(edge - 0.9, at + 0.9, edge + 0.9, at - 0.9); }
    doc.setFontSize(8);
    doc.text(String(extent), (start + end) / 2, at - 1, { align: 'center' });
    doc.text(label, start, at + 6);
  }

  doc.setLineWidth(0.26);
  doc.setDrawColor(36);
  // Interior elevation omits the operable front and the rear sheet for clarity.
  for (const solid of solids) {
    const [cx, cy, cz] = solid.origin;
    const [w, h, d] = solid.boxSize;
    const top = baseline - (cy + mod.height / 2 + h / 2) / scale;
    if (!['back', 'shutter', 'drawer-front'].includes(solid.role)) {
      doc.rect(frontX + (cx + mod.width / 2 - w / 2) / scale, top, w / scale, h / scale);
    }
    if (Math.abs(cx) <= w / 2 + 0.001) {
      doc.setFillColor(225, 231, 232);
      doc.rect(sideX + (mod.depth / 2 - cz - d / 2) / scale, top, d / scale, h / scale, 'FD');
    }
  }
  widthDimension(frontX, mod.width, 'Interior elevation');
  widthDimension(sideX, mod.depth, 'Centre section A-A');
  const shelf = solids.find(p => p.role === 'shelf' && Math.abs(p.origin[0]) <= p.boxSize[0] / 2);
  if (shelf) {
    const targetX = sideX + (mod.depth / 2 - shelf.origin[2]) / scale;
    const targetY = baseline - (shelf.origin[1] + mod.height / 2) / scale;
    const toX = sideX + mod.depth / scale + 5;
    if (rail - toX > 20) {
      doc.setLineWidth(0.16);
      doc.circle(targetX, targetY, 0.45, 'F');
      line(targetX, targetY, toX, targetY - 4);
      line(toX, targetY - 4, rail - 6, targetY - 4);
      doc.setFontSize(8);
      doc.text(shelf.thick + ' mm shelf', toX, targetY - 5);
    }
  }
  const shelfLevels = solids.filter(part => part.role === 'shelf')
    .map(part => ({ name: part.name, top: part.origin[1] + part.boxSize[1] / 2 + mod.height / 2 }))
    .sort((a, b) => a.top - b.top);
  if (shelfLevels.length) {
    const edgeX = frontX + mod.width / scale;
    const ticksX = edgeX + 4;
    const levels = [...new Set(shelfLevels.map(s => Number(s.top.toFixed(2))))].filter(v => v > 0 && v <= mod.height);
    if (levels.length) {
      doc.setFontSize(7);
      doc.setDrawColor(105);
      line(ticksX, baseline, ticksX, baseline - levels[levels.length - 1]! / scale);
      let lastLabelY = Infinity;
      for (const level of [0, ...levels]) {
        const at = baseline - level / scale;
        line(edgeX, at, ticksX + 1, at);
        line(ticksX - 0.7, at + 0.7, ticksX + 0.7, at - 0.7);
        const label = level ? '+' + level : '0';
        if (lastLabelY - at >= 3.8 && ticksX + 2 + doc.getTextWidth(label) < sideX - 1) {
          doc.text(label, ticksX + 2, at + 0.8);
          lastLabelY = at;
        }
      }
      doc.setFontSize(8);
    }
  }
  const dimensionX = frontX - 6;
  line(dimensionX, baseline, dimensionX, y + 28);
  for (const at of [baseline, y + 28]) {
    line(dimensionX - 1, at, frontX - 1, at);
    line(dimensionX - 0.9, at + 0.9, dimensionX + 0.9, at - 0.9);
  }
  doc.text(String(mod.height), dimensionX - 1.5, (baseline + y + 28) / 2 + 3, { angle: 90 });
  const centre = frontX + mod.width / (2 * scale);
  doc.setLineDashPattern([1.8, 1.1], 0);
  line(centre, y + 25, centre, baseline + 0.8);
  doc.setLineDashPattern([], 0);
  doc.text('A', centre, y + 24, { align: 'center' });
  doc.text('A', centre + 1, baseline + 2.5);

  doc.setDrawColor(160);
  line(rail, y + 11, rail, y + height - 6);
  const sx = rail + 5;
  const available = x + width - sx - 5;
  let textY = y + 18;
  const unitLabel = drawingUnitLabel(drawingUnitNumbers(room).get(mod.id)!);
  const remaining: AssemblyNotes = { unitId: unitLabel, roomName: room.name, blocks: [] };
  remaining.shutterDetails = fronts.flatMap((part, i) => part.shutterFace &&
    (part.shutterFace.grooves.length || part.shutterFace.panels.some(p => p.kind === 'inlay' || p.cutSeparately !== false || p.finishId))
    ? [{ ref: frontRef(part.frontKey, i), part }] : []);
  function textBlock(label: string, body: string[]) {
    if (remaining.blocks.length || textY + 13 > y + height - 10) {
      remaining.blocks.push({ label, entries: body });
      return;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(label, sx, textY);
    textY += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    for (const [index, entry] of body.entries()) {
      const lines = doc.splitTextToSize(entry, available) as string[];
      if (textY + lines.length * 3.9 > y + height - 10) {
        remaining.blocks.push({ label, entries: body.slice(index) });
        return;
      }
      doc.text(lines, sx, textY, { lineHeightFactor: 1.36 });
      textY += Math.max(1, lines.length) * 3.9 + 1;
    }
    textY += 3;
  }
  const finishes = new Map<string, number>();
  for (const part of solids) {
    const key = part.name + ' / ' + issuedStockName(part) + ' / ' + part.thick + ' mm';
    finishes.set(key, (finishes.get(key) ?? 0) + 1);
  }
  textBlock('Unit reference', [unitLabel, mod.width + ' W  x  ' + mod.height + ' H  x  ' + mod.depth + ' D',
    ...(mod.hidden ? ['Hidden on plan. Order quantity: ' + (mod.orderQuantity ?? 1)] : [])]);
  // A face reference on the drawing links the installer to the same physical part in the bill.
  const frontFacing = fronts.map((part, i) => ({ part, ref: frontRef(part.frontKey, i) }))
    .filter(({ part }) => Math.abs(part.thicknessAxis[2]) > 0.99 && (!sliding || part.frontKey?.startsWith('sliding-')))
    .sort((a,b) => a.part.origin[2] - b.part.origin[2]);
  if (frontFacing.length && available > 12 && y + height - textY > 45) {
    const minX = Math.min(-mod.width / 2, ...frontFacing.map(({ part: p }) => p.origin[0] - p.boxSize[0] / 2));
    const maxX = Math.max(mod.width / 2, ...frontFacing.map(({ part: p }) => p.origin[0] + p.boxSize[0] / 2));
    const minY = Math.min(-mod.height / 2, ...frontFacing.map(({ part: p }) => p.origin[1] - p.boxSize[1] / 2));
    const maxY = Math.max(mod.height / 2, ...frontFacing.map(({ part: p }) => p.origin[1] + p.boxSize[1] / 2));
    const maxHeight = Math.min(48, y + height - textY - 27);
    const minScale = Math.max((maxX - minX) / (available - 2), (maxY - minY) / maxHeight);
    const detailScale = [5, 10, 15, 20, 25, 50, 75, 100].find(s => s >= minScale) ?? Math.ceil(minScale);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('Finished front elevation  /  1:' + detailScale, sx, textY);
    const top = textY + 3;
    doc.setLineWidth(0.15);
    doc.setDrawColor(120);
    doc.rect(sx + (-mod.width / 2 - minX) / detailScale, top + (maxY - mod.height / 2) / detailScale,
      mod.width / detailScale, mod.height / detailScale);
    doc.setDrawColor(35);
    doc.setFontSize(8);
    for (const { part, ref } of frontFacing) {
      const [cx, cy] = part.origin;
      const [pw, ph] = part.boxSize;
      const px = sx + (cx - minX) / detailScale;
      const py = top + (maxY - cy) / detailScale;
      doc.setFillColor(255, 255, 255);
      doc.rect(px - pw / (2 * detailScale), py - ph / (2 * detailScale), pw / detailScale, ph / detailScale, sliding ? 'FD' : 'S');
      const leafIndex = fronts.indexOf(part);
      const leaf = style?.leaves?.[leafIndex];
      if (!sliding && part.role === 'shutter' && !leaf?.isDrawer && leaf?.shutterSystemSku !== 'SYS-SLIDING') {
        const side = leaf?.hingeSide;
        const hw = pw / (2 * detailScale), hh = ph / (2 * detailScale);
        doc.setLineDashPattern([1, 0.8], 0);
        doc.setDrawColor(125);
        if (side === 'top' || side === 'bottom') {
          const dy = side === 'top' ? -hh : hh;
          line(px - hw, py - dy, px, py + dy);
          line(px, py + dy, px + hw, py - dy);
        } else {
          const dx = rightHandHinge(side, leafIndex) ? hw : -hw;
          line(px - dx, py - hh, px + dx, py);
          line(px + dx, py, px - dx, py + hh);
        }
        doc.setLineDashPattern([], 0);
        doc.setDrawColor(35);
      }
      if (pw / detailScale >= doc.getTextWidth(ref) + 2 && ph / detailScale >= 5) {
        doc.text(ref, px, py + 1, { align: 'center' });
      }
    }
    textY = top + (maxY - minY) / detailScale + 6;
  }
  const clearances: string[] = [];
  for (const axis of [0, 1] as const) {
    const across = axis === 0 ? 1 : 0;
    const sorted = [...frontFacing].sort((a, b) => a.part.origin[axis] - b.part.origin[axis]);
    for (const [index, first] of sorted.entries()) {
      const a = first.part;
      const next = sorted.slice(index + 1).find(({ part: b }) =>
        Math.abs(a.origin[2] - b.origin[2]) < 0.01 &&
        Math.abs(a.origin[across] - b.origin[across]) < (a.boxSize[across] + b.boxSize[across]) / 2);
      if (!next) continue;
      const b = next.part;
      if (Math.abs(a.origin[across] - b.origin[across]) >= 0.01 ||
          Math.abs(a.boxSize[across] - b.boxSize[across]) >= 0.01) continue;
      const gap = b.origin[axis] - a.origin[axis] - (a.boxSize[axis] + b.boxSize[axis]) / 2;
      if (gap < 0) continue;
      clearances.push('Clear gap between fronts: ' + Number(gap.toFixed(2)) + ' mm (' +
        first.ref + ' to ' + next.ref + ', ' + (axis === 0 ? 'horizontal' : 'vertical') + ')');
    }
  }
  if (shelfLevels.length) textBlock('Shelf set-out', shelfLevels.map(shelf =>
    shelf.name + ' top face: ' + Number(shelf.top.toFixed(2)) + ' mm above carcass bottom.'));
  if (clearances.length) textBlock('Front clearances', clearances);
  const specified = (mod.finishReferences ?? []).filter(ref =>
    (ref.manufacturer?.trim() || ref.catalogueCode?.trim()) && panels.some(p => p.material === ref.material));
  if (specified.length) textBlock('Panel finish specification', specified.map(ref => {
    const targets = fronts.flatMap((part, i) => part.material === ref.material ? [frontRef(part.frontKey, i)] : []);
    return [ref.material, ref.manufacturer?.trim(), ref.catalogueCode?.trim(), targets.join(', ')].filter(Boolean).join(' / ');
  }));
  if (sliding) textBlock('Sliding system', [
    sliding.doorCount + ' doors on ' + sliding.trackCount + ' tracks, numbered from back to front.',
    'Overlap ' + sliding.overlapMm + ' mm. Clear space between tracks ' + sliding.trackClearanceMm + ' mm.',
    'Supplier system: ' + (slidingKitSku(mod) || 'selection required') + '. Confirm profile cuts and fittings against the selected variant.',
  ]);
  const partitions = panels.filter(p => p.id.startsWith(mod.id + '-joint-partition-'));
  const partition = partitions[0];
  const backs = panels.filter(p => p.role === 'back');
  if (partition && backs.length === partitions.length + 1) {
    const a = backs[0]!;
    textBlock('Rear joint on full-height partition', [
      'Joint axes from outside left (mm): ' + partitions.map(p => Number((p.origin[0] + mod.width / 2).toFixed(3))).join(', ') + '.',
      'Backs read left to right from the front. Unbanded edges butt on each partition centreline.',
      ...backs.map(p => p.name + ' ' + p.width + ' x ' + p.length + ' x ' + p.thick + ' mm.'),
      partitions.length + ' x partition ' + partition.length + ' H x ' + partition.width + ' D x ' + partition.thick + ' mm. Bearing per back ' + partition.thick / 2 + ' mm.',
    ]);
    if (!remaining.blocks.length && available >= 65 && textY + 30 < y + height - 10) {
      const detailScale = Math.max(2, Math.ceil(Math.max(4 * partition.thick / (available - 4), a.thick / 8)));
      const half = 2 * partition.thick / detailScale;
      const cx = sx + half + 1;
      const backH = a.thick / detailScale;
      const bearing = partition.thick / (2 * detailScale);
      doc.setFontSize(8); doc.setFont('helvetica', 'bold');
      doc.text('Horizontal section at rear joint  /  1:' + detailScale, sx, textY);
      const py = textY + 4;
      doc.setDrawColor(45); doc.setLineWidth(0.17);
      doc.rect(cx - half, py, half, backH);
      doc.rect(cx, py, half, backH);
      doc.rect(cx - bearing, py + backH, 2 * bearing, 8);
      doc.setFont('helvetica', 'normal');
      doc.text('A', cx - half / 2, py + backH + 4, { align: 'center' });
      doc.text('B', cx + half / 2, py + backH + 4, { align: 'center' });
      doc.text('Partition continues toward front', sx, py + backH + 13);
      textY = py + backH + 19;
    }
  }
  if (boards.length) textBlock('Fixed inserts (mm)', boards.map(b => `${b.name}: ${b.cutWidth} x ${b.cutLength} x ${b.thick}, ${b.material}`));
  textBlock('Components and finishes', [...finishes].map(([part, count]) => count + ' x ' + part));
  const buildUps = new Map<string, Set<string>>();
  for (const part of panels) {
    const spec = part.panelMaterials;
    if (!spec) continue;
    const buildUp = [`Outer: ${spec.outer?.name ?? 'unspecified'}`, `Inner: ${spec.inner?.name ?? 'unspecified'}`,
      `Core: ${spec.core || 'unspecified'}`, `Edge code: ${spec.edgeBandCode || 'unspecified'}`].join(' / ');
    const names = buildUps.get(buildUp) ?? new Set<string>();
    names.add(part.name);
    buildUps.set(buildUp, names);
  }
  if (buildUps.size) textBlock('Panel build-ups', [...buildUps].map(([spec, parts]) => [...parts].join(', ') + ' - ' + spec));
  if (fronts.length) {
    textBlock('Finished fronts (W x H, mm)', fronts.map((part, index) => {
      const leaf = style?.leaves?.[index];
      const side = !leaf?.hingeSide || leaf.hingeSide === 'auto' ? (rightHandHinge(undefined, index) ? 'right' : 'left') : leaf.hingeSide;
      const railLeaf = part.frontKey?.startsWith('sliding-') ? sliding?.leaves[Number(part.frontKey.slice(8)) - 1] : undefined;
      const mount = railLeaf ? 'sliding, track ' + railLeaf.track : part.role === 'drawer-front' || leaf?.isDrawer ? 'drawer' :
        leaf?.shutterSystemSku === 'SYS-SLIDING' ? 'sliding' : side + ' hinge';
      return frontRef(part.frontKey, index) + '  ' + part.name + ': ' + part.width + ' x ' + part.length + ', ' + mount + ' / ' + issuedStockName(part);
    }));
  }
  const hardware = (mod.catalogAccessoryRefs ?? []).flatMap(ref => {
    const sku = accessoryHardwareSku(ref);
    if (!sku) return [];
    const variant = ref.hardwareVariant;
    const required = runnerDepthRequirement(ref);
    return [(ref.qty ?? 1) + ' x ' + sku + (variant ? ' / ' + [variant.brand, variant.name, variant.sizeLabel].filter(Boolean).join(' / ') : ''),
      ...(required ? ['Clear drawer depth: ' + Number(drawerCavityDepth(mod).toFixed(3)) + ' mm / required ' + required + ' mm'] : []),
      ...(variant?.sheets.map(sheet => 'Supplier reference: ' + sheet.fileName) ?? [])];
  });
  if (hardware.length) textBlock('Specified hardware per unit', hardware);
  const machiningHolds = unresolvedHardwareMessages(mod).map(message => message.replace(mod.id + ': ', ''));
  if (machiningHolds.length) textBlock('Machining hold', [...new Set(machiningHolds)]);
  const installationNotes = installDetailLines(mod);
  if (installationNotes.length) textBlock('Mechanism and installation notes', installationNotes);
  const centerHeight = moduleCarcassCenterYMm(mod, style);
  const fmt = (v: number) => String(Math.round(v * 10) / 10);
  const setout = [
    `Carcass underside / top above model floor datum: ${fmt(centerHeight - mod.height / 2)} / ${fmt(centerHeight + mod.height / 2)} mm.`,
    `Unit origin in plan: X ${fmt(mod.x)}, Y ${fmt(mod.y)} mm. Plan rotation ${fmt(mod.orientation ?? 0)} degrees.`,
  ];
  const wallRefs = drawingWallIndices(room.walls);
  const rearWall = room.walls.filter(w => !w.hidden && w.shape !== 'arc').flatMap(w => {
    const dx = w.end.x - w.start.x, dy = w.end.y - w.start.y;
    const length = Math.hypot(dx, dy);
    if (!length) return [];
    const yaw = (mod.orientation ?? 0) * Math.PI / 180;
    if (Math.abs(dx * Math.sin(yaw) - dy * Math.cos(yaw)) > length * 0.02) return [];
    const vx = mod.x - w.start.x, vy = mod.y - w.start.y;
    const offset = (vx * dx + vy * dy) / length;
    const distance = Math.abs(vx * dy - vy * dx) / length;
    return offset >= 0 && offset <= length && distance <= w.thickness / 2 + 30
      ? [{ w, offset, distance }] : [];
  }).sort((a, b) => a.distance - b.distance)[0];
  if (rearWall) setout.push(`Wall ${wallLetter(wallRefs.get(rearWall.w.id)!)}: ${fmt(rearWall.offset)} mm along wall from its start to unit origin, ${fmt(rearWall.distance)} mm perpendicular to wall centreline.`);
  textBlock('Installation set-out', setout);
  textBlock('Fixing specification', [mod.installationDetail?.trim() || 'Confirm substrate, fixing system and fixing positions before installation.']);
  if (remaining.blocks.length) {
    doc.setFontSize(8);
    doc.text('Specification sheets follow.', sx, y + height - 5);
  }

  // This locator uses the room coordinate system and is explicitly unscaled.
  const corners = modulePlanOutline(mod);
  const points = [...room.walls.flatMap(wall => [wall.start, wall.end]), ...corners];
  const left = Math.min(...points.map(point => point.x));
  const top = Math.min(...points.map(point => point.y));
  const right = Math.max(...points.map(point => point.x));
  const bottom = Math.max(...points.map(point => point.y));
  const locatorY = Math.max(lowestY + 26, y + height * 0.70);
  const locatorWidth = (rail - frontX - 10) * (mod.installationImage ? 0.44 : 1);
  const factor = Math.min(locatorWidth / Math.max(1, right - left), (y + height - locatorY - 7) / Math.max(1, bottom - top));
  if (factor > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('Room locator  /  NTS', frontX, locatorY - 3);
    const px = (value: number) => frontX + (value - left) * factor;
    const py = (value: number) => locatorY + (value - top) * factor;
    doc.setDrawColor(85);
    for (const wall of room.walls) line(px(wall.start.x), py(wall.start.y), px(wall.end.x), py(wall.end.y));
    doc.setDrawColor(160);
    for (const neighbour of room.modules) {
      if (neighbour.id === mod.id || neighbour.hidden) continue;
      const footprint = modulePlanOutline(neighbour);
      if (footprint.some(pt => pt.x < left || pt.x > right || pt.y < top || pt.y > bottom)) continue;
      footprint.forEach((pt, i) => {
        const next = footprint[(i + 1) % footprint.length]!;
        line(px(pt.x), py(pt.y), px(next.x), py(next.y));
      });
    }
    doc.setLineWidth(0.6);
    doc.setDrawColor(0, 97, 95);
    corners.forEach((point, i) => {
      const next = corners[(i + 1) % corners.length]!;
      line(px(point.x), py(point.y), px(next.x), py(next.y));
    });
  }
  const ref = mod.installationImage;
  if (ref) {
    const imageX = frontX + locatorWidth + 7;
    const imageW = rail - imageX - 4;
    const imageH = y + height - locatorY - 11;
    if (imageW > 5 && imageH > 5) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text('Installation reference  /  NTS', imageX, locatorY - 3);
      try {
        const props = doc.getImageProperties(ref.jpeg);
        const fit = Math.min(imageW / props.width, imageH / props.height);
        doc.addImage(ref.jpeg, 'JPEG', imageX, locatorY, props.width * fit, props.height * fit);
        doc.setFont('helvetica', 'normal');
        doc.text(doc.splitTextToSize(ref.caption, imageW).slice(0, 2), imageX, locatorY + props.height * fit + 4);
      } catch {
        doc.text('Reference image unavailable', imageX, locatorY + 5);
      }
    }
  }
  doc.setLineWidth(0.15);
  doc.setDrawColor(60);
  doc.setTextColor(30);
  doc.setFont('helvetica', 'normal');
  return remaining.blocks.length || remaining.shutterDetails.length ? remaining : undefined;
}
