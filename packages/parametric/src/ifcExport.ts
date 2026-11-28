/**
 * Lightweight IFC 4 STEP exporter.
 *
 * We don't ship a full IFC schema (that's why `web-ifc` exists) — what we
 * want is a *minimum-viable* IFC file that opens cleanly in Revit, ArchiCAD
 * and Solibri so an architect can sanity-check the building shell without
 * leaving the BIM stack. The exporter writes:
 *
 *  - IfcProject + IfcSite + IfcBuilding + IfcBuildingStorey
 *  - One IfcWallStandardCase per straight wall (extruded rectangle)
 *  - One IfcSlab per room (closed wall polygon, not the room AABB)
 *  - One IfcDoor / IfcWindow per opening on a wall
 *
 * Curved walls, modules, and lighting fall outside the v1 scope; they're
 * exported as IfcBuildingElementProxy via `notes` text so they survive a
 * round-trip even if the host app ignores them.
 *
 * The output is plain ISO-10303-21 STEP text; no native dependencies.
 */
import type { DesignState, Door, Floor, Module, Space, Wall, WindowOpening } from '@lamna/types';
import { arcGeometry, isArcWall, sampleWall, wallLength, wallPointAtDistance } from './arcs.js';
import { collectFloorRollouts } from './floorRollouts.js';
import { modulePlanOutline } from './planDrawScale.js';
import { lCornerExtents } from './carcassConstruction.js';
import { modulePlanCenter } from './worktop.js';
import { moduleCarcassCenterYMm, moduleIfcCenterZMm } from './cabinetStack.js';
import type { ExportDisplayUnit } from './exportLengthFormat.js';

interface Ctx {
  lines: string[];
  nextId: number;
}

function add(ctx: Ctx, line: string): number {
  const id = ctx.nextId++;
  ctx.lines.push(`#${id}=${line};`);
  return id;
}

function ts(): string {
  return new Date().toISOString().replace(/\.\d+Z$/, '');
}

function point2(ctx: Ctx, x: number, y: number): number {
  return add(ctx, `IFCCARTESIANPOINT((${(x / 1000).toFixed(4)},${(y / 1000).toFixed(4)}))`);
}

function point(ctx: Ctx, x: number, y: number, z = 0): number {
  return add(ctx, `IFCCARTESIANPOINT((${(x / 1000).toFixed(4)},${(y / 1000).toFixed(4)},${(z / 1000).toFixed(4)}))`);
}

function dir(ctx: Ctx, x: number, y: number, z: number): number {
  return add(ctx, `IFCDIRECTION((${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}))`);
}

function placement(ctx: Ctx, x = 0, y = 0, z = 0, parent: number | null = null): number {
  const p = point(ctx, x, y, z);
  const zAxis = dir(ctx, 0, 0, 1);
  const xAxis = dir(ctx, 1, 0, 0);
  const axis = add(ctx, `IFCAXIS2PLACEMENT3D(#${p},#${zAxis},#${xAxis})`);
  return add(
    ctx,
    `IFCLOCALPLACEMENT(${parent !== null ? '#' + parent : '$'},#${axis})`
  );
}

function extrudedRect(
  ctx: Ctx,
  width: number,
  depth: number,
  height: number,
  centredProfile = false
): number {
  const origin = centredProfile ? point2(ctx, 0, 0) : point(ctx, -width / 2, -depth / 2);
  const dirX = dir(ctx, 1, 0, 0);
  const placement2d = add(ctx, `IFCAXIS2PLACEMENT2D(#${origin},#${dirX})`);
  const profile = add(
    ctx,
    `IFCRECTANGLEPROFILEDEF(.AREA.,$,#${placement2d},${(width / 1000).toFixed(4)},${(depth / 1000).toFixed(4)})`
  );
  const z = dir(ctx, 0, 0, 1);
  return add(
    ctx,
    `IFCEXTRUDEDAREASOLID(#${profile},$,#${z},${(height / 1000).toFixed(4)})`
  );
}

// A partition represented in both adjoining rooms has one physical IFC host.
function partitionKey(wall: Wall): string {
  const forward = wall.start.x < wall.end.x || (wall.start.x === wall.end.x && wall.start.y <= wall.end.y);
  const [start, end] = forward ? [wall.start, wall.end] : [wall.end, wall.start];
  const layers = forward ? wall.layers : wall.layers?.slice().reverse();
  return JSON.stringify([start.x, start.y, end.x, end.y, wall.thickness, wall.height,
    wall.partialHeight?.bottom ?? 0, wall.partialHeight?.top ?? wall.height,
    isArcWall(wall) ? wall.arc.bulge * (forward ? 1 : -1) : 0, layers]);
}

function wallShape(ctx: Ctx, w: Wall, elevation: number): {
  localPlacement: number;
  representation: number;
  length: number;
  angle: number;
  originX: number;
  originY: number;
} | null {
  if (isArcWall(w)) return arcWallShape(ctx, w, elevation);
  if (!w.start || !w.end) return null;
  const dx = w.end.x - w.start.x;
  const dy = w.end.y - w.start.y;
  const length = Math.hypot(dx, dy);
  if (length < 1) return null;
  const angle = Math.atan2(dy, dx);
  const cx = (w.start.x + w.end.x) / 2;
  const cy = (w.start.y + w.end.y) / 2;
  // Local placement at the wall midpoint, X axis along the wall direction.
  const origin = point(ctx, cx, cy, elevation);
  const wallX = dir(ctx, Math.cos(angle), Math.sin(angle), 0);
  const z = dir(ctx, 0, 0, 1);
  const axis = add(ctx, `IFCAXIS2PLACEMENT3D(#${origin},#${z},#${wallX})`);
  const localPlacement = add(ctx, `IFCLOCALPLACEMENT($,#${axis})`);

  const solid = extrudedRect(ctx, length, w.thickness ?? 100, w.height ?? 2700, true);
  const ctxRep = add(ctx, `IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.0E-5,#${axis},$)`);
  const repItem = add(ctx, `IFCSHAPEREPRESENTATION(#${ctxRep},'Body','SweptSolid',(#${solid}))`);
  const representation = add(ctx, `IFCPRODUCTDEFINITIONSHAPE($,$,(#${repItem}))`);
  return { localPlacement, representation, length, angle, originX: cx, originY: cy };
}

/** Tessellated arc wall in world metres. Placement stays at the origin so opening coords are world. */
function arcWallShape(ctx: Ctx, w: Wall, elevation: number): ReturnType<typeof wallShape> {
  const g = arcGeometry(w);
  if (!g) return null;
  const length = wallLength(w);
  if (length < 1) return null;
  const thick = w.thickness ?? 100;
  const height = w.height ?? 2700;
  const samples = sampleWall(w, 64);
  const coords: string[] = [];
  const faces: string[] = [];
  const v = (x: number, y: number, z: number) => {
    coords.push(`(${(x / 1000).toFixed(4)},${(y / 1000).toFixed(4)},${(z / 1000).toFixed(4)})`);
    return coords.length - 1;
  };
  for (const p of samples) {
    const rx = p.x - g.centre.x;
    const ry = p.y - g.centre.y;
    const rl = Math.hypot(rx, ry) || 1;
    const nx = (rx / rl) * (thick / 2);
    const ny = (ry / rl) * (thick / 2);
    v(p.x - nx, p.y - ny, 0);
    v(p.x + nx, p.y + ny, 0);
    v(p.x - nx, p.y - ny, height);
    v(p.x + nx, p.y + ny, height);
  }
  const quad = (a: number, b: number, c: number, d: number) => {
    faces.push(`(${a + 1},${b + 1},${c + 1})`, `(${a + 1},${c + 1},${d + 1})`);
  };
  for (let i = 0; i < samples.length - 1; i++) {
    const a = i * 4;
    const b = (i + 1) * 4;
    quad(a, b, b + 1, a + 1);
    quad(a + 2, a + 3, b + 3, b + 2);
    quad(a + 1, b + 1, b + 3, a + 3);
    quad(a, a + 2, b + 2, b);
  }
  const last = (samples.length - 1) * 4;
  quad(0, 1, 3, 2);
  quad(last, last + 2, last + 3, last + 1);
  const coordList = add(ctx, `IFCCARTESIANPOINTLIST3D((${coords.join(',')}))`);
  const faceSet = add(ctx, `IFCTRIANGULATEDFACESET(#${coordList},$,$,(${faces.join(',')}),$)`);
  const localPlacement = placement(ctx, 0, 0, elevation);
  const axis = add(ctx, `IFCAXIS2PLACEMENT3D($,$,$)`);
  const ctxRep = add(ctx, `IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.0E-5,#${axis},$)`);
  const repItem = add(ctx, `IFCSHAPEREPRESENTATION(#${ctxRep},'Body','Tessellation',(#${faceSet}))`);
  const representation = add(ctx, `IFCPRODUCTDEFINITIONSHAPE($,$,(#${repItem}))`);
  return { localPlacement, representation, length, angle: 0, originX: 0, originY: 0 };
}

export interface DesignToIfcOptions {
  /** Workspace UI length unit (labels only; geometry remains mm / IFC metres). */
  displayLengthUnit?: ExportDisplayUnit;
}

/**
 * Render a `DesignState` as an IFC STEP string. The caller decides how to
 * persist (download trigger from the browser, write to disk on the server).
 */
export function designToIfc(
  state: DesignState,
  projectName = 'Lamna Design',
  options: DesignToIfcOptions = {}
): string {
  const ctx: Ctx = { lines: [], nextId: 1 };

  // Owner history boilerplate.
  const person = add(ctx, `IFCPERSON($,'Lamna','Designer',$,$,$,$,$)`);
  const org = add(ctx, `IFCORGANIZATION($,'Lamna','Lamna Design',$,$)`);
  const personOrg = add(ctx, `IFCPERSONANDORGANIZATION(#${person},#${org},$)`);
  const app = add(
    ctx,
    `IFCAPPLICATION(#${org},'1.0','Lamna Design IFC Exporter','lamna-design')`
  );
  const ownerHistory = add(
    ctx,
    `IFCOWNERHISTORY(#${personOrg},#${app},$,.ADDED.,$,#${personOrg},#${app},${Math.floor(Date.now() / 1000)})`
  );

  const projectPlacement = placement(ctx);
  const project = add(
    ctx,
    `IFCPROJECT('${guidProject(state.designName || 'project')}',#${ownerHistory},'${esc(projectName)}',$,$,$,$,$,$)`
  );

  const sitePlacement = placement(ctx, 0, 0, 0);
  const site = add(
    ctx,
    `IFCSITE('${guidSite(state.designName || 'site')}',#${ownerHistory},'Site',$,$,#${sitePlacement},$,$,.ELEMENT.,$,$,$,$,$)`
  );

  const buildingPlacement = placement(ctx, 0, 0, 0);
  const building = add(
    ctx,
    `IFCBUILDING('${guidBuilding(state.designName || 'building')}',#${ownerHistory},'${esc(state.designName)}',$,$,#${buildingPlacement},$,$,.ELEMENT.,$,$,$)`
  );

  const floors = floorsForExport(state);

  const storeyIds: number[] = [];
  for (const floor of floors) {
    const sp = placement(ctx, 0, 0, floor.elevation);
    const storey = add(
      ctx,
      `IFCBUILDINGSTOREY('${guidStorey(floor.id)}',#${ownerHistory},'${esc(floor.name)}',$,$,#${sp},$,$,.ELEMENT.,${(
        floor.elevation / 1000
      ).toFixed(4)})`
    );
    storeyIds.push(storey);

    // Walls and their openings.
    const wallIds: number[] = [];
    const partitions = new Map<string, { owner: Space; entity: number; shape: NonNullable<ReturnType<typeof wallShape>> }>();
    const openingOwners = new Map<string, Space>();
    for (const room of floor.rooms) {
      const wallEntityById = new Map<string, number>();
      const wallShapeById = new Map<string, NonNullable<ReturnType<typeof wallShape>>>();
      for (const w of room.walls) {
        const key = partitionKey(w);
        const shared = partitions.get(key);
        if (shared && shared.owner !== room) {
          wallEntityById.set(w.id, shared.entity);
          wallShapeById.set(w.id, shared.shape);
          continue;
        }
        const shape = wallShape(ctx, w, floor.elevation);
        if (!shape) continue;
        const wall = add(
          ctx,
          `IFCWALLSTANDARDCASE('${guidWall(w.id)}',#${ownerHistory},'${esc('Wall ' + w.id)}',$,$,#${
            shape.localPlacement
          },#${shape.representation},$,$)`
        );
        partitions.set(key, { owner: room, entity: wall, shape });
        wallIds.push(wall);
        wallEntityById.set(w.id, wall);
        wallShapeById.set(w.id, shape);
      }

      // Doors + windows: emit IfcOpeningElement that voids the host wall,
      // then the IfcDoor / IfcWindow that fills the opening. Without this
      // the wall reads as a solid box in Revit.
      for (const door of room.doors ?? []) {
        emitOpening(
          ctx,
          ownerHistory,
          'door',
          door,
          room.walls.find((w) => w.id === door.wallId),
          wallEntityById,
          wallShapeById,
          room,
          openingOwners,
          wallIds
        );
      }
      for (const win of room.windows ?? []) {
        emitOpening(
          ctx,
          ownerHistory,
          'window',
          win,
          room.walls.find((w) => w.id === win.wallId),
          wallEntityById,
          wallShapeById,
          room,
          openingOwners,
          wallIds
        );
      }

      // Modules → IfcFurnishingElement (axis-aligned box at world Y=0).
      // Coverage is intentionally minimal — Revit imports as proxies but
      // the geometry survives so a quote can be reconciled.
      for (const m of room.modules) {
        const ent = m.type === 'massing' ? emitMassingProxy(ctx, ownerHistory, m) : emitModule(ctx, ownerHistory, m, floor.elevation);
        if (ent !== null) wallIds.push(ent);
      }
    }

    for (const room of floor.rooms) {
      const slab = emitRoomSlab(ctx, ownerHistory, floor, room);
      if (slab !== null) wallIds.push(slab);
    }

    if (wallIds.length > 0) {
      add(
        ctx,
        `IFCRELCONTAINEDINSPATIALSTRUCTURE('${guidRel('contains:' + floor.id)}',#${ownerHistory},'Storey contents',$,(${wallIds
          .map((i) => '#' + i)
          .join(',')}),#${storey})`
      );
    }
  }

  // Aggregations: site→building→storeys→project.
  add(
    ctx,
    `IFCRELAGGREGATES('${guidRel('agg:building')}',#${ownerHistory},'Building stories',$,#${building},(${storeyIds
      .map((i) => '#' + i)
      .join(',')}))`
  );
  add(
    ctx,
    `IFCRELAGGREGATES('${guidRel('agg:site')}',#${ownerHistory},'Site building',$,#${site},(#${building}))`
  );
  add(
    ctx,
    `IFCRELAGGREGATES('${guidRel('agg:project')}',#${ownerHistory},'Project site',$,#${project},(#${site}))`
  );

  void projectPlacement; // referenced for IFC validators; kept around for parity.

  const uiUnit = options.displayLengthUnit;
  const fileDesc =
    uiUnit != null
      ? `Lamna Design export; model space millimetres; IFC length unit metre; workspace UI length labels: ${uiUnit}`
      : 'Lamna Design export; model space millimetres; IFC length unit metre';
  const header = [
    'ISO-10303-21;',
    'HEADER;',
    `FILE_DESCRIPTION(('${esc(fileDesc)}'),'2;1');`,
    `FILE_NAME('${esc(projectName)}.ifc','${ts()}',('Lamna'),('Lamna'),'Lamna Design IFC Exporter','lamna-design','');`,
    `FILE_SCHEMA(('IFC4'));`,
    'ENDSEC;',
    'DATA;',
  ].join('\n');

  return [header, ctx.lines.join('\n'), 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
}

export interface Ifc4AuditReport {
  ok: boolean;
  schema: string | null;
  entityCounts: Record<string, number>;
  errors: string[];
}

/** Lightweight IFC4 STEP audit (no web-ifc dependency). */
export function auditIfc4Export(step: string): Ifc4AuditReport {
  const errors: string[] = [];
  const schemaMatch = step.match(/FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/i);
  const schema = schemaMatch?.[1] ?? null;
  if (schema !== 'IFC4') errors.push(`Expected FILE_SCHEMA IFC4, got ${schema ?? 'none'}`);

  const required = [
    'IFCPROJECT',
    'IFCSITE',
    'IFCBUILDING',
    'IFCBUILDINGSTOREY',
    'IFCWALLSTANDARDCASE',
    'IFCSLAB',
  ];
  const entityCounts: Record<string, number> = {};
  for (const name of required) entityCounts[name] = 0;
  const optional = ['IFCDOOR', 'IFCWINDOW', 'IFCFURNISHINGELEMENT', 'IFCRELAGGREGATES'];
  for (const name of optional) entityCounts[name] = 0;

  const re = /#(\d+)=([A-Z0-9_]+)\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(step)) !== null) {
    const kind = m[2]!;
    if (entityCounts[kind] !== undefined) entityCounts[kind]! += 1;
  }

  for (const name of required) {
    if ((entityCounts[name] ?? 0) === 0) errors.push(`Missing required entity ${name}`);
  }
  if (!step.includes('END-ISO-10303-21')) errors.push('Missing END-ISO-10303-21 trailer');

  return { ok: errors.length === 0, schema, entityCounts, errors };
}

/** Top-level rooms stay in the export when some rooms already live on a floor. */
function floorsForExport(state: DesignState): Floor[] {
  const sourceFloors = state.buildings?.length ? state.buildings.flatMap(building => building.floors) : state.floors ?? [];
  const byId = new Map(sourceFloors.map(floor => [floor.id, floor]));
  return collectFloorRollouts(state).map(floor => ({
    id: floor.floorId ?? 'ground', name: floor.floorName, elevation: floor.elevationMm ?? 0,
    height: byId.get(floor.floorId ?? '')?.height ?? 3000, rooms: floor.rooms,
  }));
}

function emitRoomSlab(ctx: Ctx, ownerHistory: number, floor: Floor, room: Space): number | null {
  const pts = room.walls.map((w) => w.start).filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y));
  if (pts.length < 3) return null;
  const ids = pts.map((p) => point2(ctx, p.x, p.y));
  const first = ids[0]!;
  const poly = add(ctx, `IFCPOLYLINE((${[...ids, first].map((i) => '#' + i).join(',')}))`);
  const profile = add(ctx, `IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#${poly})`);
  const z = dir(ctx, 0, 0, 1);
  const solid = add(ctx, `IFCEXTRUDEDAREASOLID(#${profile},$,#${z},0.1500)`);
  const axis = add(ctx, `IFCAXIS2PLACEMENT3D($,$,$)`);
  const ctxRep = add(ctx, `IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.0E-5,#${axis},$)`);
  const repItem = add(ctx, `IFCSHAPEREPRESENTATION(#${ctxRep},'Body','SweptSolid',(#${solid}))`);
  const representation = add(ctx, `IFCPRODUCTDEFINITIONSHAPE($,$,(#${repItem}))`);
  const origin = point(ctx, 0, 0, floor.elevation);
  const x = dir(ctx, 1, 0, 0);
  const placeAxis = add(ctx, `IFCAXIS2PLACEMENT3D(#${origin},#${z},#${x})`);
  const sLp = add(ctx, `IFCLOCALPLACEMENT($,#${placeAxis})`);
  return add(
    ctx,
    `IFCSLAB('${guidSlab(floor.id + ':' + room.id)}',#${ownerHistory},'Slab ${esc(room.name || floor.name)}',$,$,#${sLp},#${representation},$,.FLOOR.)`
  );
}

/**
 * Emits an IfcOpeningElement that voids its host wall plus an
 * IfcDoor or IfcWindow that fills the opening. Returns silently when
 * the host wall hasn't been emitted (e.g. zero-length wall).
 */
function emitOpening(
  ctx: Ctx,
  ownerHistory: number,
  kind: 'door' | 'window',
  opening: Door | WindowOpening,
  wall: Wall | undefined,
  wallEntityById: Map<string, number>,
  wallShapeById: Map<string, NonNullable<ReturnType<typeof wallShape>>>,
  room: Space,
  openingOwners: Map<string, Space>,
  containedIds: number[]
): void {
  if (!wall) return;
  const wallEnt = wallEntityById.get(wall.id);
  const shape = wallShapeById.get(wall.id);
  if (wallEnt === undefined || !shape) return;
  // Position along the wall — opening.position is the start offset, in mm.
  const startMm = (opening as Door).position ?? 0;
  const widthMm = opening.width;
  const heightMm = opening.height;
  const sillMm = kind === 'window' ? (opening as WindowOpening).sillHeight ?? 900 : 0;
  const mid = wallPointAtDistance(wall, startMm + widthMm / 2);
  const openingKey = JSON.stringify([wallEnt, kind, Math.round(mid.x * 1000), Math.round(mid.y * 1000), widthMm, heightMm, sillMm]);
  const previousRoom = openingOwners.get(openingKey);
  if (previousRoom && previousRoom !== room) return;
  openingOwners.set(openingKey, room);
  const baseZ = sillMm;
  const c = Math.cos(shape.angle);
  const s = Math.sin(shape.angle);
  const ox = mid.x - shape.originX;
  const oy = mid.y - shape.originY;
  const lx = ox * c + oy * s;
  const ly = -ox * s + oy * c;
  const localTang = mid.tangent - shape.angle;

  // Opening element (subtractive). Parent is the wall placement, not the wall product.
  const origin = point(ctx, lx, ly, baseZ);
  const wallX = dir(ctx, Math.cos(localTang), Math.sin(localTang), 0);
  const z = dir(ctx, 0, 0, 1);
  const axis = add(ctx, `IFCAXIS2PLACEMENT3D(#${origin},#${z},#${wallX})`);
  const lp = add(ctx, `IFCLOCALPLACEMENT(#${shape.localPlacement},#${axis})`);
  const solid = extrudedRect(ctx, widthMm, wall.thickness ?? 100, heightMm, true);
  const ctxRep = add(ctx, `IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.0E-5,#${axis},$)`);
  const repItem = add(ctx, `IFCSHAPEREPRESENTATION(#${ctxRep},'Body','SweptSolid',(#${solid}))`);
  const representation = add(ctx, `IFCPRODUCTDEFINITIONSHAPE($,$,(#${repItem}))`);
  const openingEl = add(
    ctx,
    `IFCOPENINGELEMENT('${guidOpening(opening.id)}',${
      ownerHistory ? '#' + ownerHistory : '$'
    },'${esc(kind === 'door' ? 'Door void' : 'Window void')}',$,$,#${lp},#${representation},$)`
  );
  add(
    ctx,
    `IFCRELVOIDSELEMENT('${guidRel('voids:' + opening.id)}',#${ownerHistory},$,$,#${wallEnt},#${openingEl})`
  );

  // The actual door/window. Re-uses the same placement.
  const fillEnt = add(
    ctx,
    kind === 'door'
      ? `IFCDOOR('${guidDoor(opening.id)}',#${ownerHistory},'${esc('Door ' + opening.id)}',$,$,#${lp},#${representation},$,${(
          heightMm / 1000
        ).toFixed(4)},${(widthMm / 1000).toFixed(4)},$,$,$)`
      : `IFCWINDOW('${guidWindow(opening.id)}',#${ownerHistory},'${esc('Window ' + opening.id)}',$,$,#${lp},#${representation},$,${(
          heightMm / 1000
        ).toFixed(4)},${(widthMm / 1000).toFixed(4)},$,$,$)`
  );
  add(
    ctx,
    `IFCRELFILLSELEMENT('${guidRel('fills:' + opening.id)}',#${ownerHistory},$,$,#${openingEl},#${fillEnt})`
  );
  containedIds.push(fillEnt);
}

function mulRx(a: number, v: readonly [number, number, number]): [number, number, number] {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const [x, y, z] = v;
  return [x, y * c - z * s, y * s + z * c];
}

function mulRy(a: number, v: readonly [number, number, number]): [number, number, number] {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const [x, y, z] = v;
  return [x * c + z * s, y, -x * s + z * c];
}

function mulRz(a: number, v: readonly [number, number, number]): [number, number, number] {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const [x, y, z] = v;
  return [x * c - y * s, x * s + y * c, z];
}

/** Same Euler order as the Three.js preview (`rotation` XYZ, degrees). */
function rotVecXYZ(
  v: readonly [number, number, number],
  pitchDeg: number,
  yawDeg: number,
  rollDeg: number
): [number, number, number] {
  const pr = (pitchDeg * Math.PI) / 180;
  const yr = (yawDeg * Math.PI) / 180;
  const rr = (rollDeg * Math.PI) / 180;
  return mulRz(rr, mulRy(yr, mulRx(pr, [...v])));
}

function normalize3(v: readonly [number, number, number]): [number, number, number] {
  const L = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / L, v[1] / L, v[2] / L];
}

/** Preview world is Three (X, Y-up, Z); IFC uses (X, Y, Z-up). Same as `point(cx,cy,baseZ)`. */
function threeWorldToIfcDir(wx: number, wy: number, wz: number): [number, number, number] {
  return normalize3([wx, wz, wy]);
}

/**
 * Massing modules export as `IfcBuildingElementProxy` with the same swept
 * box as furnishing elements, but placement axes follow pitch/yaw/roll.
 */
function emitMassingProxy(ctx: Ctx, ownerHistory: number, m: Module): number | null {
  if (m.width <= 0 || m.depth <= 0 || m.height <= 0) return null;
  const cx = m.x + m.width / 2;
  const cy = m.y + m.depth / 2;
  const baseZ = moduleIfcCenterZMm(m);
  const pitch = m.massingPitchDeg ?? 0;
  const roll = m.massingRollDeg ?? 0;
  const yaw = m.orientation ?? 0;

  // Preview `boxGeometry` is X×width, Y×height, Z×depth; IFC swept solid is
  // width×depth in XY extruded along +Z — rotate in Three space, then express in IFC world.
  const th = rotVecXYZ([0, 1, 0], pitch, yaw, roll);
  const txv = rotVecXYZ([1, 0, 0], pitch, yaw, roll);
  const [zx, zy, zz] = threeWorldToIfcDir(th[0], th[1], th[2]);
  const [xx, xy, xz] = threeWorldToIfcDir(txv[0], txv[1], txv[2]);

  const origin = point(ctx, cx, cy, baseZ);
  const zAxis = dir(ctx, zx, zy, zz);
  const xAxis = dir(ctx, xx, xy, xz);
  const axis3 = add(ctx, `IFCAXIS2PLACEMENT3D(#${origin},#${zAxis},#${xAxis})`);
  const lp = add(ctx, `IFCLOCALPLACEMENT($,#${axis3})`);
  const solid =
    m.massingProfile && m.massingProfile.kind === 'polygon' && m.massingProfile.uvPoints.length >= 3
      ? extrudedPolygon(ctx, m.massingProfile.uvPoints, m.height)
      : extrudedRect(ctx, m.width, m.depth, m.height);
  const ctxRep = add(ctx, `IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.0E-5,#${axis3},$)`);
  const repItem = add(ctx, `IFCSHAPEREPRESENTATION(#${ctxRep},'Body','SweptSolid',(#${solid}))`);
  const representation = add(ctx, `IFCPRODUCTDEFINITIONSHAPE($,$,(#${repItem}))`);
  return add(
    ctx,
    `IFCBUILDINGELEMENTPROXY('${guidFurn(m.id)}',#${ownerHistory},'${esc('Massing ' + m.id)}',$,$,#${lp},#${representation},$)`
  );
}

/**
 * Emit an `IfcExtrudedAreaSolid` over an `IfcArbitraryClosedProfileDef`
 * using a closed `IfcPolyline` of the supplied UV points (mm, centred on
 * placement origin). Used for non-rectangular massing profiles such as
 * sketched circles and arc slices.
 */
function extrudedPolygon(ctx: Ctx, uvPoints: ReadonlyArray<{ u: number; v: number }>, height: number): number {
  const ptIds: number[] = [];
  for (const p of uvPoints) {
    ptIds.push(
      add(
        ctx,
        `IFCCARTESIANPOINT((${(p.u / 1000).toFixed(4)},${(p.v / 1000).toFixed(4)}))`
      )
    );
  }
  // IfcPolyline closure: repeat the first point.
  ptIds.push(ptIds[0]!);
  const polyline = add(
    ctx,
    `IFCPOLYLINE((${ptIds.map((id) => `#${id}`).join(',')}))`
  );
  const profile = add(
    ctx,
    `IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#${polyline})`
  );
  const z = dir(ctx, 0, 0, 1);
  return add(
    ctx,
    `IFCEXTRUDEDAREASOLID(#${profile},$,#${z},${(height / 1000).toFixed(4)})`
  );
}

const MM = 0.001;

/** Module mesh vertex (geometry local, metres) → IFC world millimetres (X,Y plan; Z up). */
function ifcWorldMmFromModuleGeometryVertex(
  m: Module,
  vx: number,
  vy: number,
  vz: number
): { x: number; y: number; z: number } {
  const w = m.width * MM;
  const h = m.height * MM;
  const d = m.depth * MM;
  const isWall = m.type === 'wall';
  const baseY = isWall ? 1.4 + h / 2 : moduleIfcCenterZMm(m) * MM;
  const px = m.x * MM + w / 2;
  const py = baseY;
  const pz = m.y * MM + d / 2;
  const yaw = ((m.orientation ?? 0) * Math.PI) / 180;
  const rx = vx * Math.cos(yaw) + vz * Math.sin(yaw);
  const ry = vy;
  const rz = -vx * Math.sin(yaw) + vz * Math.cos(yaw);
  const wx = rx + px;
  const wy = ry + py;
  const wz = rz + pz;
  return { x: wx * 1000, y: wz * 1000, z: wy * 1000 };
}

/** World IFC mm → local mm relative to the same placement as {@link emitModule}. */
function ifcLocalMmFromWorldMm(
  m: Module,
  P: { x: number; y: number; z: number }
): { lx: number; ly: number; lz: number } {
  const cx = m.x + m.width / 2;
  const cy = m.y + m.depth / 2;
  const baseZ = m.type === 'wall' ? m.height / 2 : moduleIfcCenterZMm(m);
  const yaw = ((m.orientation ?? 0) * Math.PI) / 180;
  const Dx = P.x - cx;
  const Dy = P.y - cy;
  const Dz = P.z - baseZ;
  const lx = Dx * Math.cos(yaw) + Dy * Math.sin(yaw);
  const ly = -Dx * Math.sin(yaw) + Dy * Math.cos(yaw);
  const lz = Dz;
  return { lx, ly, lz };
}

function fmtMetre(n: number): string {
  return (n / 1000).toFixed(5);
}

/**
 * IfcFurnishingElement with IfcTriangulatedFaceSet body (import mesh override).
 */
function emitFurnishingWithTriMesh(
  ctx: Ctx,
  ownerHistory: number,
  m: Module,
  mesh: NonNullable<Module['importMeshGeometry']>
): number | null {
  if (m.type === 'massing') return null;
  if (m.width <= 0 || m.depth <= 0 || m.height <= 0) return null;
  const pos = mesh.positions;
  if (pos.length < 9 || pos.length % 3 !== 0) return null;
  const vtxCount = pos.length / 3;
  const triples: [number, number, number][] = [];
  if (mesh.index?.length) {
    if (mesh.index.length % 3 !== 0) return null;
    for (let t = 0; t < mesh.index.length; t += 3) {
      triples.push([mesh.index[t]!, mesh.index[t + 1]!, mesh.index[t + 2]!]);
    }
  } else {
    for (let i = 0; i < pos.length; i += 9) {
      triples.push([i / 3, i / 3 + 1, i / 3 + 2]);
    }
  }
  if (triples.length === 0) return null;

  const coordTuples: string[] = [];
  for (let vi = 0; vi < vtxCount; vi++) {
    const vx = pos[vi * 3]!;
    const vy = pos[vi * 3 + 1]!;
    const vz = pos[vi * 3 + 2]!;
    const w = ifcWorldMmFromModuleGeometryVertex(m, vx, vy, vz);
    const L = ifcLocalMmFromWorldMm(m, w);
    coordTuples.push(`(${fmtMetre(L.lx)},${fmtMetre(L.ly)},${fmtMetre(L.lz)})`);
  }
  const coordList = add(ctx, `IFCCARTESIANPOINTLIST3D((${coordTuples.join(',')}))`);

  const idxStr = triples
    .map(([a, b, c]) => `(${a + 1},${b + 1},${c + 1})`)
    .join(',');
  const faceSet = add(ctx, `IFCTRIANGULATEDFACESET(#${coordList},$,$,(${idxStr}),$)`);

  const cx = m.x + m.width / 2;
  const cy = m.y + m.depth / 2;
  const baseZ = moduleIfcCenterZMm(m);
  const origin = point(ctx, cx, cy, baseZ);
  const z = dir(ctx, 0, 0, 1);
  const yawRad = ((m.orientation ?? 0) * Math.PI) / 180;
  const xAxis = dir(ctx, Math.cos(yawRad), Math.sin(yawRad), 0);
  const axis = add(ctx, `IFCAXIS2PLACEMENT3D(#${origin},#${z},#${xAxis})`);
  const lp = add(ctx, `IFCLOCALPLACEMENT($,#${axis})`);
  const ctxRep = add(ctx, `IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.0E-5,#${axis},$)`);
  const repItem = add(ctx, `IFCSHAPEREPRESENTATION(#${ctxRep},'Body','Tessellation',(#${faceSet}))`);
  const representation = add(ctx, `IFCPRODUCTDEFINITIONSHAPE($,$,(#${repItem}))`);
  return add(
    ctx,
    `IFCFURNISHINGELEMENT('${guidFurn(m.id)}',#${ownerHistory},'${esc(
      (m.type || 'module') + ' ' + m.id
    )}',$,$,#${lp},#${representation},$)`
  );
}

function emitModule(ctx: Ctx, ownerHistory: number, m: Module, floorElevation: number): number | null {
  if (m.type === 'massing') return null;
  if (m.width <= 0 || m.depth <= 0 || m.height <= 0) return null;
  if (m.importMeshGeometry) {
    return emitFurnishingWithTriMesh(ctx, ownerHistory, m, m.importMeshGeometry);
  }
  const center = modulePlanCenter(m);
  const baseZ = m.mountBottomMm ?? (moduleCarcassCenterYMm(m) - m.height / 2);
  const origin = point(ctx, center.x, center.y, floorElevation + baseZ);
  const z = dir(ctx, 0, 0, 1);
  const yawRad = ((m.orientation ?? 0) * Math.PI) / 180;
  const xAxis = dir(ctx, Math.cos(yawRad), Math.sin(yawRad), 0);
  const axis = add(ctx, `IFCAXIS2PLACEMENT3D(#${origin},#${z},#${xAxis})`);
  const lp = add(ctx, `IFCLOCALPLACEMENT($,#${axis})`);
  const ext = lCornerExtents(m);
  const solid = ext ? extrudedPolygon(ctx, modulePlanOutline({ ...m, x: 0, y: 0, orientation: 0 })
    .map(p => ({ u: p.x - ext.spanX / 2, v: p.y - ext.spanY / 2 })), m.height)
    : extrudedRect(ctx, m.width, m.depth, m.height, true);
  const objectType = ext && m.catalogItemId ? `'${esc(m.catalogItemId)}'` : '$';
  const ctxRep = add(ctx, `IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.0E-5,#${axis},$)`);
  const repItem = add(ctx, `IFCSHAPEREPRESENTATION(#${ctxRep},'Body','SweptSolid',(#${solid}))`);
  const representation = add(ctx, `IFCPRODUCTDEFINITIONSHAPE($,$,(#${repItem}))`);
  return add(
    ctx,
    `IFCFURNISHINGELEMENT('${guidFurn(m.id)}',#${ownerHistory},'${esc(
      (m.type || 'module') + ' ' + m.id
    )}',$,${objectType},#${lp},#${representation},$)`
  );
}

function esc(s: string): string {
  return s.replace(/'/g, "''");
}

// Stable IFC GUIDs — deterministic 22-char ifcGuid derived from the
// entity's logical key (e.g. `wall:abc123`). Re-exporting an unchanged
// design produces an identical file modulo the file-name timestamp,
// which makes Solibri / Revit diff cleanly between revisions.
const IFC_GUID_ALPHABET =
  '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';

function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return h >>> 0;
}

function stableGuid(scope: string, id: string): string {
  // Build 16 deterministic bytes by hashing eight scope+id+salt rounds.
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 4; i++) {
    const h = fnv1a(`${scope}:${id}:${i}`);
    bytes[i * 4] = (h >>> 24) & 0xff;
    bytes[i * 4 + 1] = (h >>> 16) & 0xff;
    bytes[i * 4 + 2] = (h >>> 8) & 0xff;
    bytes[i * 4 + 3] = h & 0xff;
  }
  // Encode 128 bits → 22 base64-ish chars (IFC base-64 variant).
  const out: string[] = [];
  // First chunk: top 2 bits → 1 char.
  out.push(IFC_GUID_ALPHABET[(bytes[0]! >> 2) & 0x03]!);
  // Then 21 chars of 6 bits each.
  let bitBuf = ((bytes[0]! & 0x03) << 4) | (bytes[1]! >> 4);
  let bits = 6;
  let idx = 1;
  let byteIdx = 1;
  let carry = bytes[1]! & 0x0f;
  let carryBits = 4;
  while (idx < 22) {
    if (carryBits >= 6) {
      out.push(IFC_GUID_ALPHABET[(carry >> (carryBits - 6)) & 0x3f]!);
      carryBits -= 6;
      carry &= (1 << carryBits) - 1;
    } else if (byteIdx + 1 < 16) {
      byteIdx += 1;
      carry = (carry << 8) | bytes[byteIdx]!;
      carryBits += 8;
      continue;
    } else {
      // Pad tail.
      out.push(IFC_GUID_ALPHABET[(carry << (6 - carryBits)) & 0x3f]!);
      carryBits = 0;
    }
    idx += 1;
  }
  void bitBuf;
  void bits;
  return out.join('');
}

const guidWall = (id: string) => stableGuid('wall', id);
const guidSlab = (id: string) => stableGuid('slab', id);
const guidDoor = (id: string) => stableGuid('door', id);
const guidWindow = (id: string) => stableGuid('window', id);
const guidOpening = (id: string) => stableGuid('opening', id);
const guidFurn = (id: string) => stableGuid('furn', id);
const guidStorey = (id: string) => stableGuid('storey', id);
const guidRel = (id: string) => stableGuid('rel', id);
const guidProject = (id: string) => stableGuid('project', id);
const guidSite = (id: string) => stableGuid('site', id);
const guidBuilding = (id: string) => stableGuid('building', id);

/**
 * Backwards-compat shim — code paths that don't yet pass a stable id
 * still get a deterministic GUID by hashing a counter.
 */
let fallbackCtr = 0;
function cuid(): string {
  fallbackCtr += 1;
  return stableGuid('rel', `auto-${fallbackCtr}`);
}
