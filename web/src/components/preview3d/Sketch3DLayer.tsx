import { useEffect, useMemo, useRef, useState } from 'react';
import { Html, Line } from '@react-three/drei';
import { useThree, type RootState } from '@react-three/fiber';
import * as THREE from 'three';
import type { Infer3dResult, Point2D } from '@lamna/parametric';
import type { Space } from '@lamna/types';
import {
  applyShutterGroovePatch,
  applyShutterSplitPatch,
  arcSliceProfileThroughThreePoints,
  buildSketchPlaneBasis,
  circleProfile,
  classifyShutterSketchUv,
  dist,
  infer3d,
  isShutterSolidFace,
  mmPolylineToShutterUv,
  panelsOf,
  pickPanelSolidAtHit,
  rectProfile,
  rectUvFromOppositeCorners,
  shutterSketchPlaneLocal,
  worldToPlaneUv,
} from '@lamna/parametric';
import {
  buildSketchCandidates,
  inferKindColor,
  inferKindLabel,
  planeUvToWorldMm,
  worldMmToPlaneUv,
} from '../../lib/sketchInference';
import { useDesignStore } from '../../stores/design.store';
import { useWorkspaceStore, type Sketch3dPlane, type Sketch3dShape } from '../../stores/workspace.store';
import {
  buildMassingModuleFromSketchFootprint,
  buildMassingModuleFromSketchProfile,
} from '../../lib/sketch3dMassing';
import { newId } from '../../lib/ids';
import { sketch3dPolylineAction, sketch3dPolylineToProfile } from '../../lib/sketch3dPolyline';
import { archPanelContourFromUv } from '../../lib/archPanelContour';
import { toast } from 'sonner';

const M = 0.001;

function toMmVec3(v: THREE.Vector3): { x: number; y: number; z: number } {
  return { x: v.x * 1000, y: v.y * 1000, z: v.z * 1000 };
}

function toP2(p: { u: number; v: number }): Point2D {
  return { x: p.u, y: p.v };
}

interface LamnaPickObj {
  userData: Record<string, unknown>;
  parent: LamnaPickObj | null;
  matrixWorld: THREE.Matrix4;
  worldToLocal(v: THREE.Vector3): THREE.Vector3;
  localToWorld(v: THREE.Vector3): THREE.Vector3;
}

function objectWithLamnaIds(obj: LamnaPickObj): LamnaPickObj | null {
  let o: LamnaPickObj | null = obj;
  while (o) {
    const ud = o.userData;
    if (typeof ud.lamnaModuleId === 'string' && typeof ud.lamnaRoomId === 'string') return o;
    o = (o.parent as LamnaPickObj | null) ?? null;
  }
  return null;
}

function localMmFromWorld(obj: LamnaPickObj, world: THREE.Vector3): [number, number, number] {
  const p = obj.worldToLocal(world.clone());
  return [p.x / M, p.y / M, p.z / M];
}

function dirLocalToWorld(obj: LamnaPickObj, d: [number, number, number]): [number, number, number] {
  const v = new THREE.Vector3(d[0], d[1], d[2]).transformDirection(obj.matrixWorld).normalize();
  return [v.x, v.y, v.z];
}

function ptLocalMmToWorldMm(obj: LamnaPickObj, p: [number, number, number]): [number, number, number] {
  const v = new THREE.Vector3(p[0] * M, p[1] * M, p[2] * M);
  obj.localToWorld(v);
  return [v.x / M, v.y / M, v.z / M];
}

function planeFromHit(hit: THREE.Intersection, camera: THREE.Camera): Sketch3dPlane {
  const Om = toMmVec3(hit.point);
  const nm = hit.face!.normal.clone();
  nm.transformDirection(hit.object.matrixWorld);
  nm.normalize();
  const rayDir = hit.point.clone().sub(camera.position).normalize();
  if (nm.dot(rayDir) > 0) nm.negate();
  const { u, v } = buildSketchPlaneBasis({ x: nm.x, y: nm.y, z: nm.z });
  const generic: Sketch3dPlane = {
    o: [Om.x, Om.y, Om.z],
    n: [nm.x, nm.y, nm.z],
    u: [u.x, u.y, u.z],
    v: [v.x, v.y, v.z],
  };

  const hostObj = objectWithLamnaIds(hit.object as unknown as LamnaPickObj);
  const moduleId = hostObj?.userData.lamnaModuleId as string | undefined;
  const roomId = hostObj?.userData.lamnaRoomId as string | undefined;
  if (!hostObj || !moduleId || !roomId) return generic;
  const room = useDesignStore.getState().state.rooms.find((r) => r.id === roomId);
  const mod = room?.modules.find((m) => m.id === moduleId);
  if (!mod || mod.importMeshGeometry) return generic;
  const localMm = localMmFromWorld(hostObj, hit.point);
  const nLocal = nm.clone().transformDirection(hostObj.matrixWorld.clone().invert()).normalize();
  const localN: [number, number, number] = [nLocal.x, nLocal.y, nLocal.z];
  const solid = pickPanelSolidAtHit(panelsOf(mod), localMm, localN);
  if (!solid || !isShutterSolidFace(solid, localN)) return generic;
  const localPlane = shutterSketchPlaneLocal(solid);
  return {
    o: ptLocalMmToWorldMm(hostObj, localPlane.o),
    n: dirLocalToWorld(hostObj, localPlane.n),
    u: dirLocalToWorld(hostObj, localPlane.u),
    v: dirLocalToWorld(hostObj, localPlane.v),
    shutterHost: {
      moduleId,
      panelId: solid.id,
      widthMm: localPlane.widthMm,
      lengthMm: localPlane.lengthMm,
    },
  };
}

function uvToWorldM(plane: Sketch3dPlane, u: number, v: number): THREE.Vector3 {
  const O = new THREE.Vector3(plane.o[0], plane.o[1], plane.o[2]).multiplyScalar(M);
  const U = new THREE.Vector3(plane.u[0], plane.u[1], plane.u[2]);
  const V = new THREE.Vector3(plane.v[0], plane.v[1], plane.v[2]);
  return O.clone()
    .addScaledVector(U, u * M)
    .addScaledVector(V, v * M);
}

function projectPointerToUv(
  plane: Sketch3dPlane,
  camera: THREE.Camera,
  ndcX: number,
  ndcY: number,
  raycaster: THREE.Raycaster
): { u: number; v: number } | null {
  raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
  const n = new THREE.Vector3(plane.n[0], plane.n[1], plane.n[2]);
  const cop = new THREE.Vector3(plane.o[0], plane.o[1], plane.o[2]).multiplyScalar(M);
  const pl = new THREE.Plane().setFromNormalAndCoplanarPoint(n, cop);
  const hit = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(pl, hit)) return null;
  const Pmm = toMmVec3(hit);
  const O = { x: plane.o[0], y: plane.o[1], z: plane.o[2] };
  const uax = { x: plane.u[0], y: plane.u[1], z: plane.u[2] };
  const vax = { x: plane.v[0], y: plane.v[1], z: plane.v[2] };
  return worldToPlaneUv(O, uax, vax, Pmm);
}

function ndcFromEvent(gl: HTMLCanvasElement, e: PointerEvent): { x: number; y: number } {
  const r = gl.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) / r.width) * 2 - 1,
    y: -((e.clientY - r.top) / r.height) * 2 + 1,
  };
}

/**
 * Returns the closed polygon footprint (in plane UV, mm) for the current
 * sketch. Rectangle uses 4 corners; circle uses a 64-sample ring; arc uses
 * a "pizza slice" (centre + arc samples). The polygon's AABB is what the
 * eventual `massing` module's width/depth will be.
 */
function footprintPolygon(shape: Sketch3dShape, pts: { u: number; v: number }[]): Point2D[] | null {
  if (shape === 'rect' && pts.length >= 2) {
    return rectProfile(toP2(pts[0]!), toP2(pts[1]!));
  }
  if (shape === 'circle' && pts.length >= 2) {
    const r = dist(toP2(pts[0]!), toP2(pts[1]!));
    if (r < 1) return null;
    return circleProfile(toP2(pts[0]!), r, 64);
  }
  if (shape === 'arc' && pts.length >= 3) {
    return arcSliceProfileThroughThreePoints(toP2(pts[0]!), toP2(pts[1]!), toP2(pts[2]!), 48);
  }
  if (shape === 'polyline') {
    return sketch3dPolylineToProfile(pts);
  }
  return null;
}

function ptsNeeded(shape: Sketch3dShape): number {
  if (shape === 'rect' || shape === 'circle') return 2;
  if (shape === 'polyline') return Number.POSITIVE_INFINITY;
  return 3;
}

function promptExtrudeMm(): number | null {
  const raw = window.prompt('Extrude along face normal (mm)', '2400');
  const h = Number(raw);
  if (!Number.isFinite(h) || h <= 0) return null;
  return h;
}

function finishSketch3d(
  roomId: string,
  plane: Sketch3dPlane,
  shape: Sketch3dShape,
  pts: { u: number; v: number }[]
): 'ok' | 'cancel' | 'invalid' {
  if (plane.shutterHost) {
    if (pts.length < 2) return 'invalid';
    const uv = mmPolylineToShutterUv(
      pts.map((p) => ({ x: p.u, y: p.v })),
      plane.shutterHost.widthMm,
      plane.shutterHost.lengthMm
    );
    const room = useDesignStore.getState().state.rooms.find((r) => r.id === roomId);
    const mod = room?.modules.find((m) => m.id === plane.shutterHost!.moduleId);
    if (!mod) return 'invalid';
    const classified = classifyShutterSketchUv(uv);
    if (classified.kind === 'h-split' || classified.kind === 'v-split') {
      const patch = applyShutterSplitPatch(mod, plane.shutterHost.panelId, classified);
      useDesignStore.getState().updateModule(roomId, mod.id, patch);
      useWorkspaceStore.getState().clearSketch3d();
      useWorkspaceStore.getState().setHud({ snap: null });
      useWorkspaceStore.getState().setTool('select');
      toast.success(classified.kind === 'h-split' ? 'Horizontal shutter split' : 'Vertical shutter split');
      return 'ok';
    }
    const raw = window.prompt('Groove width (mm)', '6');
    const gw = Number(raw);
    if (!Number.isFinite(gw) || gw <= 0) return 'cancel';
    const patch = applyShutterGroovePatch(mod, plane.shutterHost.panelId, {
      id: newId('groove'),
      poly: uv,
      grooveWidthMm: gw,
    });
    useDesignStore.getState().updateModule(roomId, mod.id, patch);
    useWorkspaceStore.getState().clearSketch3d();
    useWorkspaceStore.getState().setHud({ snap: null });
    useWorkspaceStore.getState().setTool('select');
    return 'ok';
  }
  const polygon = footprintPolygon(shape, pts);
  if (!polygon) return 'invalid';
  if (shape === 'polyline' && !archPanelContourFromUv(polygon)) return 'invalid';
  const h = promptExtrudeMm();
  if (h == null) return 'cancel';
  const id = newId('mass');
  const mod =
    shape === 'rect'
      ? (() => {
          const box = rectUvFromOppositeCorners(toP2(pts[0]!), toP2(pts[1]!));
          return buildMassingModuleFromSketchFootprint(
            id,
            plane,
            box.minU,
            box.maxU,
            box.minV,
            box.maxV,
            h
          );
        })()
      : buildMassingModuleFromSketchProfile(id, plane, polygon, h);
  useDesignStore.getState().addModule(roomId, mod);
  useWorkspaceStore.getState().clearSketch3d();
  useWorkspaceStore.getState().setHud({ snap: null });
  useWorkspaceStore.getState().setTool('select');
  return 'ok';
}

/**
 * 3D sketch workflow (T-W3b): ray-pick a face, draw rect/circle/arc in UV on
 * that plane, then extrude into a new `massing` module.
 */
/** Approximate world-mm pull radius for `pullPx` screen pixels at `worldPt`. */
function tolMmAt(camera: THREE.Camera, canvasH: number, worldPtM: THREE.Vector3, pullPx: number): number {
  if (camera instanceof THREE.PerspectiveCamera) {
    const distM = camera.position.distanceTo(worldPtM);
    const worldHM = 2 * Math.tan((camera.fov * Math.PI) / 180 / 2) * distM;
    const worldPerPxM = worldHM / Math.max(1, canvasH);
    return pullPx * worldPerPxM * 1000;
  }
  if (camera instanceof THREE.OrthographicCamera) {
    const worldHM = (camera.top - camera.bottom) / (camera.zoom || 1);
    return (pullPx * (worldHM / Math.max(1, canvasH))) * 1000;
  }
  return pullPx; // fallback: treat px as mm
}

export function Sketch3DLayer({ room }: { room: Space }) {
  const tool = useWorkspaceStore((s) => s.activeTool);
  const session = useWorkspaceStore((s) => s.sketch3d);
  const shape = useWorkspaceStore((s) => s.sketch3dShape);
  const { camera, scene, gl } = useThree();
  const controls = useThree((s: RootState) => s.controls as { enabled?: boolean } | null);
  const raycaster = useRef(new THREE.Raycaster());
  const [infer, setInfer] = useState<Infer3dResult | null>(null);

  useEffect(() => {
    if (tool !== 'sketch-3d' || !session?.plane || session.pts.length === 0) {
      return undefined;
    }
    if (controls && 'enabled' in controls) {
      const prev = controls.enabled;
      controls.enabled = false;
      return () => {
        controls.enabled = prev;
      };
    }
    return undefined;
  }, [tool, session, controls]);

  useEffect(() => {
    if (tool !== 'sketch-3d') return;
    const el = gl.domElement;
    const rc = raycaster.current;

    const inferAt = (
      plane: NonNullable<typeof session>['plane'],
      pts: { u: number; v: number }[],
      uv: { u: number; v: number }
    ): { snappedUv: { u: number; v: number }; result: Infer3dResult } => {
      const candidates = buildSketchCandidates(plane, pts);
      const cursorMm = planeUvToWorldMm(plane, uv.u, uv.v);
      const cursorM = new THREE.Vector3(cursorMm.x, cursorMm.y, cursorMm.z).multiplyScalar(M);
      const tolMm = tolMmAt(camera, el.clientHeight, cursorM, 12);
      const last = pts[pts.length - 1];
      const from = last ? planeUvToWorldMm(plane, last.u, last.v) : undefined;
      const result = infer3d(cursorMm, candidates, { tolMm, from });
      const snappedUv = result.kind === 'free' ? uv : worldMmToPlaneUv(plane, result.point);
      return { snappedUv, result };
    };

    const onMove = (e: PointerEvent) => {
      const ws = useWorkspaceStore.getState();
      if (ws.activeTool !== 'sketch-3d' || !ws.sketch3d?.plane) return;
      const { x, y } = ndcFromEvent(el, e);
      const uv = projectPointerToUv(ws.sketch3d.plane, camera, x, y, rc);
      if (!uv) return;
      const { snappedUv, result } = inferAt(ws.sketch3d.plane, ws.sketch3d.pts, uv);
      ws.updateSketch3d({ hover: snappedUv });
      setInfer(result.kind === 'free' ? null : result);
      const label = inferKindLabel(result.kind);
      if (label) ws.setHud({ snap: label });
    };

    const onDown = (e: PointerEvent) => {
      const ws = useWorkspaceStore.getState();
      if (ws.activeTool !== 'sketch-3d') return;
      if (e.button !== 0) return;
      const { x, y } = ndcFromEvent(el, e);
      rc.setFromCamera(new THREE.Vector2(x, y), camera);

      if (!ws.sketch3d) {
        const hits = rc
          .intersectObjects(scene.children, true)
          .filter((h) => h.object instanceof THREE.Mesh && h.face && h.object.visible);
        const hit = hits[0];
        if (!hit) return;
        const plane = planeFromHit(hit, camera);
        useWorkspaceStore.getState().setSketch3d({
          roomId: room.id,
          plane,
          pts: [],
          hover: null,
        });
        useWorkspaceStore.getState().setHud({ snap: `${ws.sketch3dShape}: place first point` });
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      const pl = ws.sketch3d.plane;
      const rawUv = projectPointerToUv(pl, camera, x, y, rc);
      if (!rawUv) return;
      const { snappedUv: uv } = inferAt(pl, ws.sketch3d.pts, rawUv);

      const sh = ws.sketch3dShape;
      const nextPts = [...ws.sketch3d.pts, uv];
      const need = ptsNeeded(sh);

      if (sh === 'polyline' || nextPts.length < need) {
        useWorkspaceStore.getState().updateSketch3d({ pts: nextPts });
        const hud =
          sh === 'polyline'
            ? `polyline: ${nextPts.length} pts · dblclick or Enter to close`
            : `${sh}: point ${nextPts.length + 1} of ${need}`;
        useWorkspaceStore.getState().setHud({ snap: hud });
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      const result = finishSketch3d(room.id, pl, sh, nextPts);
      if (result === 'cancel') {
        useWorkspaceStore.getState().updateSketch3d({ hover: null });
        useWorkspaceStore.getState().setHud({ snap: 'Extrude cancelled — continue sketch' });
      } else if (result === 'invalid') {
        useWorkspaceStore.getState().clearSketch3d();
      }
      e.preventDefault();
      e.stopPropagation();
    };

    const onDblClick = (e: MouseEvent) => {
      const ws = useWorkspaceStore.getState();
      if (ws.activeTool !== 'sketch-3d' || ws.sketch3dShape !== 'polyline' || !ws.sketch3d?.plane) return;
      let pts = ws.sketch3d.pts;
      if (pts.length >= 2) {
        const last = pts[pts.length - 1]!;
        const prev = pts[pts.length - 2]!;
        if (dist(toP2(last), toP2(prev)) < 1) pts = pts.slice(0, -1);
      }
      if (sketch3dPolylineAction(pts, 'dblclick') !== 'close') return;
      e.preventDefault();
      e.stopPropagation();
      const result = finishSketch3d(room.id, ws.sketch3d.plane, 'polyline', pts);
      if (result === 'cancel') {
        useWorkspaceStore.getState().setHud({ snap: 'Extrude cancelled — continue sketch' });
      }
    };

    const onKey = (e: KeyboardEvent) => {
      const ws = useWorkspaceStore.getState();
      if (ws.activeTool !== 'sketch-3d' || ws.sketch3dShape !== 'polyline' || !ws.sketch3d?.plane) return;
      if (e.key !== 'Enter') return;
      if (sketch3dPolylineAction(ws.sketch3d.pts, 'enter') !== 'close') return;
      e.preventDefault();
      const result = finishSketch3d(room.id, ws.sketch3d.plane, 'polyline', ws.sketch3d.pts);
      if (result === 'cancel') {
        useWorkspaceStore.getState().setHud({ snap: 'Extrude cancelled — continue sketch' });
      }
    };

    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerdown', onDown, { capture: true });
    el.addEventListener('dblclick', onDblClick, { capture: true });
    window.addEventListener('keydown', onKey);
    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerdown', onDown, true);
      el.removeEventListener('dblclick', onDblClick, true);
      window.removeEventListener('keydown', onKey);
      setInfer(null);
    };
  }, [tool, room.id, camera, scene, gl]);

  useEffect(() => {
    if (tool !== 'sketch-3d' || !session) setInfer(null);
  }, [tool, session]);

  const preview = useMemo(() => {
    if (tool !== 'sketch-3d' || !session?.plane) return null;
    const pl = session.plane;
    const pts = session.pts;
    const hover = session.hover;
    const segs: THREE.Vector3[][] = [];

    const pushSeg = (a: THREE.Vector3, b: THREE.Vector3) => {
      segs.push([a, b]);
    };

    if (shape === 'rect' && pts.length >= 1) {
      const a = pts[0]!;
      const b = hover ?? pts[1] ?? a;
      const r = rectUvFromOppositeCorners(toP2(a), toP2(b));
      const p00 = uvToWorldM(pl, r.minU, r.minV);
      const p10 = uvToWorldM(pl, r.maxU, r.minV);
      const p11 = uvToWorldM(pl, r.maxU, r.maxV);
      const p01 = uvToWorldM(pl, r.minU, r.maxV);
      pushSeg(p00, p10);
      pushSeg(p10, p11);
      pushSeg(p11, p01);
      pushSeg(p01, p00);
    } else if (shape === 'circle' && pts.length >= 1) {
      const c = pts[0]!;
      const rim = hover ?? pts[1] ?? c;
      const rad = Math.max(1, dist(toP2(c), toP2(rim)));
      const ring = circleProfile(toP2(c), rad, 64);
      const wpts = ring.map((p) => uvToWorldM(pl, p.x, p.y));
      for (let i = 0; i < wpts.length; i += 1) {
        pushSeg(wpts[i]!, wpts[(i + 1) % wpts.length]!);
      }
    } else if (shape === 'arc' && pts.length >= 1) {
      const a = toP2(pts[0]!);
      const b = toP2(pts.length > 1 ? pts[1]! : hover ?? pts[0]!);
      const c = toP2(pts.length > 2 ? pts[2]! : hover ?? pts[0]!);
      const slice = arcSliceProfileThroughThreePoints(a, b, c, 48);
      if (slice && slice.length >= 3) {
        const wpts = slice.map((p) => uvToWorldM(pl, p.x, p.y));
        for (let i = 0; i < wpts.length; i += 1) {
          pushSeg(wpts[i]!, wpts[(i + 1) % wpts.length]!);
        }
      }
    } else if (shape === 'polyline' && pts.length >= 1) {
      const seq = [...pts];
      if (hover) seq.push(hover);
      for (let i = 0; i < seq.length - 1; i += 1) {
        pushSeg(uvToWorldM(pl, seq[i]!.u, seq[i]!.v), uvToWorldM(pl, seq[i + 1]!.u, seq[i + 1]!.v));
      }
      if (seq.length >= 3) {
        pushSeg(
          uvToWorldM(pl, seq[seq.length - 1]!.u, seq[seq.length - 1]!.v),
          uvToWorldM(pl, seq[0]!.u, seq[0]!.v)
        );
      }
    }

    return segs;
  }, [tool, session, shape]);

  const inferOverlay = useMemo(() => {
    if (!infer || infer.kind === 'free') return null;
    const color = inferKindColor(infer.kind);
    const label = inferKindLabel(infer.kind);
    const markerM = new THREE.Vector3(
      infer.point.x,
      infer.point.y,
      infer.point.z
    ).multiplyScalar(M);
    const guide =
      infer.guide && (infer.kind === 'parallel' || infer.kind.startsWith('axis'))
        ? [
            new THREE.Vector3(infer.guide.a.x, infer.guide.a.y, infer.guide.a.z).multiplyScalar(M),
            new THREE.Vector3(infer.guide.b.x, infer.guide.b.y, infer.guide.b.z).multiplyScalar(M),
          ]
        : null;
    return { color, label, markerM, guide };
  }, [infer]);

  if (tool !== 'sketch-3d') return null;

  return (
    <group>
      {preview?.map((pair, i) => (
        <Line key={i} points={pair} color="#22d3ee" lineWidth={1.5} />
      ))}
      {inferOverlay && (
        <group>
          {inferOverlay.guide && (
            <Line
              points={inferOverlay.guide}
              color={inferOverlay.color}
              lineWidth={1}
              dashed
              dashScale={50}
            />
          )}
          <mesh position={inferOverlay.markerM} renderOrder={999}>
            <sphereGeometry args={[0.012, 12, 12]} />
            <meshBasicMaterial color={inferOverlay.color} depthTest={false} toneMapped={false} />
          </mesh>
          <Html position={inferOverlay.markerM} center distanceFactor={3} zIndexRange={[100, 0]}>
            <div
              style={{
                transform: 'translate(14px, -14px)',
                whiteSpace: 'nowrap',
                fontSize: 11,
                fontWeight: 600,
                color: '#fff',
                background: inferOverlay.color,
                padding: '1px 5px',
                borderRadius: 4,
                pointerEvents: 'none',
              }}
            >
              {inferOverlay.label}
            </div>
          </Html>
        </group>
      )}
    </group>
  );
}

/** HTML overlay for shape mode while the sketch tool is active (outside Canvas). */
export function Sketch3DToolbar() {
  const tool = useWorkspaceStore((s) => s.activeTool);
  const shape = useWorkspaceStore((s) => s.sketch3dShape);
  const setShape = useWorkspaceStore((s) => s.setSketch3dShape);
  if (tool !== 'sketch-3d') return null;
  const btn = (id: Sketch3dShape, label: string) => (
    <button
      type="button"
      key={id}
      onClick={() => setShape(id)}
      className={`rounded px-2 py-1 text-[10px] font-medium ${
        shape === id ? 'bg-sky-600 text-white' : 'bg-slate-700/90 text-slate-200 hover:bg-slate-600'
      }`}
    >
      {label}
    </button>
  );
  return (
    <div
      className="pointer-events-auto absolute bottom-14 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-1 rounded-lg border border-white/10 bg-slate-900/85 px-2 py-1.5 text-[10px] text-slate-100 shadow-lg backdrop-blur-sm"
      data-tour="sketch-3d-toolbar"
    >
      <div className="flex gap-1">
        {btn('rect', 'Rect')}
        {btn('circle', 'Circle')}
        {btn('arc', 'Arc')}
        {btn('polyline', 'Pencil')}
      </div>
      <p
        className="max-w-[280px] text-center leading-snug text-slate-400"
        data-testid="sketch-3d-toolbar-hint"
      >
        Click a face to lock the plane, then place points. On a shutter/door
        front, a full-span H/V line splits tiles; a short stroke becomes a
        groove (cutlist + PGMX). Otherwise Pencil = massing extrude (dblclick /
        Enter to close). Circles &amp; arcs extrude as real curved profiles.{' '}
        <kbd className="rounded bg-slate-800 px-0.5">Esc</kbd> cancels.
      </p>
    </div>
  );
}
