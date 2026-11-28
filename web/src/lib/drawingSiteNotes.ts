import { elevationFace, projectModuleToWall } from './elevationProjection';
import { accessoryHardwareSku, drawingUnitLabel, drawingUnitNumbers, drawingWallIndices, hardwareDrillDecision, installDetailLines, matchesCutoutTemplate, servicePointLines, wallLetter, wallMounted, worktopFitLines } from '@lamna/parametric';
import type { Module, Space, Wall } from '@lamna/types';

function cutoutSpan(cut: Array<{ x: number; y: number }>): string {
  const xs = cut.map((p) => p.x);
  const ys = cut.map((p) => p.y);
  const w = Math.round(Math.max(...xs) - Math.min(...xs));
  const d = Math.round(Math.max(...ys) - Math.min(...ys));
  return `${w} × ${d} mm`;
}

/** Lights and other services named on the sheet. An empty model says none were recorded. */
export function serviceLines(room: { lights?: Space['lights']; servicePoints?: Space['servicePoints'] }): string[] {
  const lights = room.lights ?? [];
  const points = servicePointLines(room.servicePoints);
  if (lights.length === 0 && points.length === 0) return ['Services: none recorded'];
  return [...lights.map((light) => `Services: ${light.kind} ${light.id}`), ...points];
}

type NoteRoom = Pick<Space, 'modules' | 'drawingUnitNumbers' | 'worktops' | 'walls' | 'lights' | 'servicePoints' | 'moduleStyles'>;

function hingeLine(room: NoteRoom, units: Module[]): string {
  for (const mod of units) {
    const ref = mod.catalogAccessoryRefs?.find((item) => item.role === 'hinge');
    if (ref) {
      const decision = hardwareDrillDecision(ref);
      const name = `Hinge ${accessoryHardwareSku(ref) ?? ref.catalogItemId}`;
      return decision?.status === 'unresolved' ? `${name}. ${decision.reason}` : name;
    }
    const style = room.moduleStyles?.find((row) => row.moduleId === mod.id);
    const sku = style?.leaves?.find((leaf) => leaf.shutterSystemSku)?.shutterSystemSku;
    if (sku) return `Hinge ${sku}`;
  }
  return 'Hinge: none recorded';
}

function golaLine(units: Module[]): string {
  for (const mod of units) {
    const ref = mod.catalogAccessoryRefs?.find((item) => item.role === 'gola' || /gola/i.test(item.catalogItemId));
    if (ref) return `Gola ${ref.catalogItemId}`;
  }
  return 'Gola: none recorded';
}

function skirtingLine(units: Module[]): string {
  const skirt = units.find((mod) => mod.skirtingSpec?.material || mod.skirtingSpec?.thicknessMm);
  if (!skirt?.skirtingSpec) return 'Skirting: none recorded';
  const material = skirt.skirtingSpec.material ?? 'unset';
  const thick = skirt.skirtingSpec.thicknessMm;
  return thick != null ? `Skirting ${material} ${Math.round(thick)} mm` : `Skirting ${material}`;
}

/** Wall, finish, hinge, fixing, and service identity a fitter can read off the sheet. */
export function fitterIdentityLines(room: NoteRoom, wall?: Wall, numbers = drawingUnitNumbers(room)): string[] {
  const units = wall ? unitsOnWall(room, wall) : room.modules.filter((mod) => !mod.hidden);
  const namedWall = wall ?? room.walls[0];
  const top = room.worktops?.find(item => !item.hidden && (!wall || item.sourceModuleIds?.some(id => units.some(m => m.id === id))));
  const finishes = new Set(units.map(m => m.material));
  const finish = finishes.size > 1 ? 'varies by unit' : units[0]?.material ?? top?.material;
  const details = units.filter(m => m.installationDetail?.trim() || m.installationImage || installDetailLines(m).length)
    .sort((a, b) => Number(Boolean(b.installationImage)) - Number(Boolean(a.installationImage)))
    .flatMap(m => {
      const written = [m.installationDetail?.trim(), m.installationImage && ('Reference: ' + (m.installationImage.caption || 'installation image'))].filter(Boolean).join(' ');
      const generated = installDetailLines(m);
      const body = [written, ...generated].filter(Boolean);
      return body.map(line => drawingUnitLabel(numbers.get(m.id)!) + ' | ' + line);
    });
  return [
    namedWall ? 'Wall ' + wallLetter(drawingWallIndices(room.walls).get(namedWall.id)!) : 'Wall: not selected',
    finish ? `Finish ${finish}` : 'Finish: not set',
    hingeLine(room, units),
    ...(details.length ? details : ['Fixing: detail required']),
    ...units.filter(m => wallMounted(m)).map(m => {
      const bottom = m.mountBottomMm ?? 1400;
      return `${drawingUnitLabel(numbers.get(m.id)!)} underside ${bottom} mm, top ${Number((bottom + m.height).toFixed(3))} mm above finished floor`;
    }),
    top ? `Worktop edge: ${top.edgeProfile}` : 'Worktop edge: none recorded',
    golaLine(units),
    skirtingLine(units),
  ];
}

/** Site lines a fitter can read on the section without opening the model. */
export function sectionSiteNotes(
  room: NoteRoom,
  cut?: string,
  numbers = drawingUnitNumbers(room),
): string[] {
  const notes = ['Datum: finished floor'];
  const tops = room.worktops?.filter(wt => !wt.hidden) ?? [];
  for (const top of tops) {
    notes.push(
      `Stone ${top.material}, ${Math.round(top.thickness)} mm, top ${Math.round(top.topZ)} mm, edge ${top.edgeProfile}` +
        (top.finishRotationDeg == null ? '' : `, finish rotation ${top.finishRotationDeg}° clockwise in plan`),
    );
    for (const cut of top.cutouts ?? []) {
      const source = room.modules.find(m => top.sourceModuleIds?.includes(m.id) && matchesCutoutTemplate(cut, m));
      if (source?.worktopCutout) {
        const spec = source.worktopCutout;
        const left = spec.leftMm ?? (source.width - spec.width) / 2;
        const back = spec.backMm ?? (source.depth - spec.depth) / 2;
        const mark = drawingUnitLabel(numbers.get(source.id)!);
        notes.push(`${mark} cutout ${spec.width} × ${spec.depth} mm, R${spec.radiusMm ?? 0}. Template ${spec.reference}`);
        notes.push(`${mark} opening from cabinet left ${left} mm, back ${back} mm.`);
      } else if (cut.length >= 3) notes.push(`Worktop opening, plan extents ${cutoutSpan(cut)}. Confirm cutting template.`);
    }
    if (!top.cutouts?.length) notes.push('No sink cutout on this top');
    const fit = worktopFitLines(top);
    notes.push(...(fit.length ? fit : ['Worktop fixing: refer to the approved installation detail']));
  }
  if (!tops.length) notes.push('Countertop not set');
  const base = room.modules.find((m) => !m.hidden && m.type === 'base');
  if (base) {
    notes.push(
      `Base ${drawingUnitLabel(numbers.get(base.id)!)} ${Math.round(base.depth)} deep × ${Math.round(base.height)} high, ${base.material}`,
    );
  }
  const wallH = room.walls.reduce((h, wall) => Math.max(h, wall.height ?? 0), 0);
  if (wallH > 0) notes.push(`Wall height ${Math.round(wallH)} mm`);
  if (cut) notes.push(`Cut: ${cut}`);
  notes.push(...fitterIdentityLines(room, undefined, numbers));
  notes.push(...serviceLines(room));
  notes.push('Fitter sign-off: ________  Date: ________');
  return notes;
}

function unitsOnWall(room: Pick<Space, 'modules'>, wall: Wall): Module[] {
  return room.modules.filter((m) => projectModuleToWall(m, wall) !== null);
}

function unitTag(m: Module, numbers: Map<string, number>): string {
  return drawingUnitLabel(numbers.get(m.id)!) + ' ' + m.type;
}

/** Closed elevation: finish and whether the front is a shutter or drawers. */
export function shutterIntentLines(room: Pick<Space, 'modules'>, wall: Wall): string[] {
  const units = unitsOnWall(room, wall);
  if (units.length === 0) return ['No units on this wall'];
  const numbers = drawingUnitNumbers(room);
  return units.map((m) => {
    const face = elevationFace(m, wall);
    if (face !== 'front') return `${unitTag(m, numbers)} · ${face} elevation · ${m.material}`;
    const front = (m.drawers ?? 0) > 0 ? `${m.drawers} drawer fronts` : 'hinged shutter';
    return `${unitTag(m, numbers)} · ${m.faceFinish?.front || m.material} · ${front}`;
  });
}

/** Open elevation: shelves, drawers, and carcass, without the shutter face. */
export function internalIntentLines(room: Pick<Space, 'modules'>, wall: Wall): string[] {
  const units = unitsOnWall(room, wall);
  if (units.length === 0) return ['No units on this wall'];
  const numbers = drawingUnitNumbers(room);
  return units.map((m) => {
    const face = elevationFace(m, wall);
    if (face !== 'front') return `${unitTag(m, numbers)} · ${face} elevation · ${m.material}`;
    const bits = [
      unitTag(m, numbers),
      (m.shelves ?? 0) > 0 ? `${m.shelves} shelves` : 'no shelves',
      (m.drawers ?? 0) > 0 ? `${m.drawers} drawers` : 'no drawers',
    ];
    return bits.join(' · ');
  });
}

/** Finish and hardware intent for the units on one elevation wall. */
export function elevationIntentLines(room: Pick<Space, 'modules'>, wall: Wall): string[] {
  return [...shutterIntentLines(room, wall), ...internalIntentLines(room, wall)];
}
