import { defaultParametricMachining } from './defaultMachining.js';
import { aggregateRows } from '../cutlist.js';
import type { CutlistRow } from '../types.js';
import {
  applyDims,
  backPanelClearance,
  carcassGeometry,
  carcassWidth,
  computeZoneGeometry,
  emitDraftParts,
  moduleInteriorRect,
} from './parametricEmit.js';
import type {
  Assembly,
  AssemblyJoint,
  AssemblyMachiningPanel,
  AssemblyPart,
  AssemblyRow,
  DraftPart,
  JointKind,
  ModuleDefinition,
  ParametricInput,
  ParametricMachiningFn,
  Vec3,
} from './types.js';

const EPS = 0.5;

export function moduleDefinitionFromParametric(mod: unknown, dims?: { W?: number; H?: number; D?: number }): ModuleDefinition {
  const cloned = structuredClone(mod) as ParametricInput;
  return { kind: 'parametric', module: applyDims(cloned, dims) };
}

function slug(name: string): string {
  const s = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'part';
}

function partIdFor(name: string, used: Set<string>): string {
  const base = slug(name);
  let id = base;
  let n = 2;
  while (used.has(id)) {
    id = `${base}-${n}`;
    n += 1;
  }
  used.add(id);
  return id;
}

function placeCarcass(p: AssemblyPart, draft: DraftPart, mod: ParametricInput): void {
  const t = draft.thick;
  const w = carcassWidth(mod);
  const h = mod.height;
  const geo = carcassGeometry(mod, w);
  switch (draft.name) {
    case 'Left Panel':
      p.origin = [0, 0, 0];
      p.size = [t, draft.cutL, draft.cutW];
      break;
    case 'Right Panel':
      p.origin = [w - t, 0, 0];
      p.size = [t, draft.cutL, draft.cutW];
      break;
    case 'Bottom Panel':
      p.origin = [geo.over ? t : t, 0, 0];
      p.size = [draft.cutL, t, draft.cutW];
      break;
    case 'Top Panel':
      p.origin = [geo.over ? 0 : t, h - t, 0];
      p.size = [draft.cutL, t, draft.cutW];
      break;
    case 'Back Panel': {
      if (geo.screwedBack) {
        p.origin = [0, mod.skirtingHeight || 0, mod.depth - t];
        p.size = [draft.cutW, draft.cutL, t];
      } else {
        const inset = draft.thick === 8 ? 7 : draft.thick === 14 ? 10 : 0;
        const sh = mod.skirtingHeight || 0;
        p.origin = [t - inset, sh + mod.thick - inset, Math.max(0, geo.sideWidth - draft.thick)];
        p.size = [draft.cutW, draft.cutL, draft.thick];
      }
      break;
    }
    default:
      break;
  }
}

function parkParts(parts: AssemblyPart[], startX: number): Vec3 {
  const gap = 4;
  let x = startX;
  let y = 0;
  let colW = 0;
  let maxX = startX;
  let maxY = 0;
  let maxZ = 0;
  const colMax = 2400;
  for (const p of parts) {
    const sx = p.thick;
    const sy = p.cutW;
    const sz = p.cutL;
    if (y > 0 && y + sy > colMax) {
      x += colW + gap;
      y = 0;
      colW = 0;
    }
    p.origin = [x, y, 0];
    p.size = [sx, sy, sz];
    y += sy + gap;
    colW = Math.max(colW, sx);
    maxX = Math.max(maxX, x + sx);
    maxY = Math.max(maxY, y);
    maxZ = Math.max(maxZ, sz);
  }
  return [maxX, maxY, maxZ];
}

function hingeSideForDoor(index: number, count: number, override?: ('left' | 'right')[]): 'left' | 'right' {
  const explicit = override?.[index];
  if (explicit === 'left' || explicit === 'right') return explicit;
  if (count <= 1) return 'left';
  if (count === 2) return index === 0 ? 'left' : 'right';
  return index % 2 === 0 ? 'left' : 'right';
}

function byName(parts: AssemblyPart[]): Map<string, AssemblyPart> {
  return new Map(parts.map((p) => [p.sourceName, p]));
}

function join(joints: AssemblyJoint[], kind: JointKind, a?: AssemblyPart, b?: AssemblyPart): void {
  if (!a || !b) return;
  joints.push({ kind, a: a.partId, b: b.partId });
}

function buildJoints(mod: ParametricInput, parts: AssemblyPart[]): AssemblyJoint[] {
  const joints: AssemblyJoint[] = [];
  const named = byName(parts);
  const left = named.get('Left Panel');
  const right = named.get('Right Panel');
  const top = named.get('Top Panel');
  const bottom = named.get('Bottom Panel');
  const back = named.get('Back Panel');
  const geo = carcassGeometry(mod, carcassWidth(mod));

  join(joints, 'butt', left, top);
  join(joints, 'butt', left, bottom);
  join(joints, 'butt', right, top);
  join(joints, 'butt', right, bottom);

  if (back && !geo.screwedBack) {
    join(joints, 'groove', left, back);
    join(joints, 'groove', right, back);
    join(joints, 'groove', top, back);
    join(joints, 'groove', bottom, back);
  } else if (back && geo.screwedBack) {
    join(joints, 'screwed', left, back);
    join(joints, 'screwed', right, back);
    join(joints, 'screwed', top, back);
    join(joints, 'screwed', bottom, back);
  }

  if (!mod.layout && !mod.sections?.length && mod.fixedShelves?.has) {
    for (let i = 1; i <= (mod.fixedShelves.count ?? 0); i++) {
      const shelf = named.get(`Fixed Shelf ${i}`);
      join(joints, 'butt', shelf, left);
      join(joints, 'butt', shelf, right);
    }
  }

  if (mod.hasLoft) {
    const loft = named.get('Loft Bottom');
    join(joints, 'butt', loft, left);
    join(joints, 'butt', loft, right);
  }

  if (mod.moduleType === 'l_shape' && (mod.width2 ?? 0) > 0) {
    const lTop = named.get('L-Corner Top');
    const lBot = named.get('L-Corner Bottom');
    const post = named.get('L-Corner Post');
    join(joints, 'butt', lTop, right);
    join(joints, 'butt', lBot, right);
    join(joints, 'butt', lTop, post);
    join(joints, 'butt', lBot, post);
    const lBack = named.get('L-Corner Back');
    if (lBack && !geo.screwedBack) {
      join(joints, 'groove', lTop, lBack);
      join(joints, 'groove', lBot, lBack);
      join(joints, 'groove', post, lBack);
    }
  }

  const hasShutter = mod.general?.hasShutter !== false;
  const hinged = (mod.general?.shutterMechanism ?? 'hinged') === 'hinged';
  if (mod.moduleType === 'blind_corner' && hasShutter && hinged) {
    const open = mod.blindSide === 'right' ? left : right;
    join(joints, 'hinge', named.get('Shutter 1'), open);
    join(joints, 'butt', named.get('Blind Stile'), top);
    join(joints, 'butt', named.get('Blind Stile'), bottom);
  } else if (hasShutter && hinged) {
    const count = Math.max(1, mod.general?.numberOfShutters ?? 1);
    for (let i = 0; i < count; i++) {
      const door = named.get(`Shutter ${i + 1}`);
      const side = hingeSideForDoor(i, count, mod.general?.hingeSides) === 'left' ? left : right;
      join(joints, 'hinge', door, side);
    }
  }

  if (mod.layout) {
    const t = mod.thick;
    const ir = moduleInteriorRect(mod);
    const { leaves, dividers } = computeZoneGeometry(mod.layout, ir, t);
    const cols: { rect: { x: number; y: number; w: number; h: number }; part?: AssemblyPart }[] = [];
    let colDiv = 0;
    let rowDiv = 0;
    for (const dv of dividers) {
      if (dv.dir !== 'cols') continue;
      colDiv += 1;
      const part = named.get(`Divider ${colDiv}`);
      cols.push({ rect: dv.rect, part });
      if (dv.rect.y <= EPS) join(joints, 'butt', part, bottom);
      if (dv.rect.y + dv.rect.h >= ir.h - EPS) join(joints, 'butt', part, top);
    }
    const verticalAt = (bx: number, interiorY: number, side: 'left' | 'right'): AssemblyPart | undefined => {
      if (side === 'left' && bx <= EPS) return left;
      if (side === 'right' && bx >= ir.w - EPS) return right;
      for (const c of cols) {
        const face = side === 'left' ? c.rect.x + t : c.rect.x;
        if (Math.abs(face - bx) <= EPS && interiorY >= c.rect.y - EPS && interiorY <= c.rect.y + c.rect.h + EPS) {
          return c.part;
        }
      }
      return undefined;
    };
    for (const dv of dividers) {
      if (dv.dir !== 'rows') continue;
      rowDiv += 1;
      const part = named.get(`Shelf Divider ${rowDiv}`);
      join(joints, 'butt', part, verticalAt(dv.rect.x, dv.rect.y, 'left'));
      join(joints, 'butt', part, verticalAt(dv.rect.x + dv.rect.w, dv.rect.y, 'right'));
    }
    for (const leaf of leaves) {
      if (leaf.content.kind === 'doors' || leaf.content.kind === 'sink') {
        const dn =
          leaf.content.kind === 'sink'
            ? Math.max(1, Math.min(2, Math.round(leaf.content.doorCount ?? 2)))
            : Math.max(1, leaf.content.count);
        for (let i = 0; i < dn; i++) {
          const door = named.get(`${leaf.path} Door ${i + 1}`);
          const hs = hingeSideForDoor(i, dn);
          const bx = hs === 'left' ? leaf.rect.x : leaf.rect.x + leaf.rect.w;
          join(joints, 'hinge', door, verticalAt(bx, leaf.rect.y, hs));
        }
      }
      if (leaf.content.kind === 'oven') {
        const midY = leaf.rect.y + leaf.rect.h / 2;
        for (const name of [`${leaf.path} Oven shelf 1`, `${leaf.path} Oven shelf 2`]) {
          const board = named.get(name);
          join(joints, 'butt', board, verticalAt(leaf.rect.x, midY, 'left'));
          join(joints, 'butt', board, verticalAt(leaf.rect.x + leaf.rect.w, midY, 'right'));
        }
      }
      if (leaf.content.kind === 'sink' && leaf.content.plumbingShelf !== false) {
        const shelf = named.get(`${leaf.path} Fixed Shelf 1`);
        const y = leaf.rect.y + Math.min(180, leaf.rect.h / 2);
        join(joints, 'butt', shelf, verticalAt(leaf.rect.x, y, 'left'));
        join(joints, 'butt', shelf, verticalAt(leaf.rect.x + leaf.rect.w, y, 'right'));
      }
    }
  }

  return joints;
}

function buildAliases(parts: AssemblyPart[]): Record<string, string> {
  const aliases: Record<string, string> = {};
  let zoneDoor = 0;
  for (const p of parts) {
    aliases[p.sourceName] = p.partId;
    if (p.role === 'door' && !/^shutter\s/i.test(p.sourceName)) {
      zoneDoor += 1;
      aliases[`Zone Door ${zoneDoor}`] = p.partId;
    }
  }
  return aliases;
}

export function evaluateAssembly(def: unknown, dims?: { W?: number; H?: number; D?: number }): Assembly {
  const module = applyDims(readModule(def), dims);
  const drafts = emitDraftParts(module);
  const used = new Set<string>();
  const parts: AssemblyPart[] = drafts.map((d) => ({
    partId: partIdFor(d.name, used),
    name: d.name,
    sourceName: d.name,
    role: d.role,
    side: d.side,
    origin: [0, 0, 0],
    size: [d.thick, d.cutW, d.cutL],
    thick: d.thick,
    material: d.material,
    copies: d.copies,
    cutW: d.cutW,
    cutL: d.cutL,
  }));

  const carcass = parts.filter((p, i) => drafts[i]?.carcass);
  const extras = parts.filter((p, i) => !drafts[i]?.carcass);
  for (let i = 0; i < parts.length; i++) {
    const d = drafts[i];
    const p = parts[i];
    if (d && p && d.carcass) placeCarcass(p, d, module);
  }
  const w = carcassWidth(module);
  const h = module.height;
  const depth = module.depth;
  const parked = parkParts(extras, w + 20);
  const bounds: Vec3 = [
    Math.max(w, parked[0] ?? w),
    Math.max(h, parked[1] ?? h),
    Math.max(depth, parked[2] ?? depth),
  ];
  // Carcass extents (over-top / grooved back) can exceed W/H/D by a few mm.
  for (const p of carcass) {
    for (let i = 0; i < 3; i++) {
      bounds[i] = Math.max(bounds[i] ?? 0, (p.origin[i] ?? 0) + (p.size[i] ?? 0));
    }
  }

  return {
    parts,
    joints: buildJoints(module, parts),
    bounds,
    machiningPartIds: buildAliases(parts),
    parametric: module,
  };
}

function readModule(def: unknown): ParametricInput {
  if (def && typeof def === 'object' && 'module' in def && (def as ModuleDefinition).kind === 'parametric') {
    return (def as ModuleDefinition).module;
  }
  return def as ParametricInput;
}

export function assemblyToCutlistRows(a: Assembly): AssemblyRow[] {
  const rows: Array<AssemblyRow & CutlistRow> = a.parts.map((p) => ({
    partId: p.partId,
    panel: p.sourceName,
    copies: p.copies,
    thick: p.thick,
    width: p.cutW,
    length: p.cutL,
    material: p.material,
    f: '',
    b: '',
    l: '',
    r: '',
    info: '',
  }));
  return aggregateRows(rows).map((r) => ({
    partId: r.partId,
    panel: r.panel,
    width: r.width,
    length: r.length,
    thick: r.thick,
    copies: r.copies,
    material: r.material,
  }));
}

let machiningFn: ParametricMachiningFn | null = null;

export function bindParametricMachining(fn: ParametricMachiningFn): void {
  machiningFn = fn;
}

export function assemblyToMachining(a: Assembly, cfg?: Record<string, unknown>): AssemblyMachiningPanel[] {
  const fn = machiningFn ?? defaultParametricMachining;
  const mod = a.parametric ?? (a as { __parametric?: unknown }).__parametric;
  const { panels } = fn(mod, cfg);
  const aliases = a.machiningPartIds ?? {};
  const bySource = new Map(a.parts.map((p) => [p.sourceName, p]));
  return panels.map((panel) => {
    const partId = aliases[panel.panel] ?? bySource.get(panel.panel)?.partId ?? slug(panel.panel);
    return {
      partId,
      panel: panel.panel,
      ops: panel.ops ?? [],
      width: panel.width,
      length: panel.length,
      thickness: panel.thickness,
      notes: panel.notes ?? [],
      role: panel.role,
      face: 'A',
    };
  });
}
