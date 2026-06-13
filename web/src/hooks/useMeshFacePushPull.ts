import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { toast } from 'sonner';
import type { Module } from '@lamna/types';
import { inferPushPullDistance, type Infer3dInputs, type Infer3dResult } from '@lamna/parametric';
import { useDesignStore } from '../stores/design.store';
import { useWorkspaceStore } from '../stores/workspace.store';
import { buildSceneCandidates } from '../lib/sceneInference';
import { inferKindLabel } from '../lib/sketchInference';
import {
  MAX_IMPORT_MESH_TRIANGLES,
  buildPushPullPreviewGeometry,
  bufferGeometryToImportMesh,
  countTriangles,
  outwardNormalWorldAtFace,
  preparePushPullDrag,
  pushPullAlongFace,
  type PushPullDragContext,
} from '../lib/meshPushPull';

const MM = 0.001;

function tolMmAt(camera: THREE.Camera, canvasH: number, worldPtM: THREE.Vector3, pullPx: number): number {
  if (camera instanceof THREE.PerspectiveCamera) {
    const distM = camera.position.distanceTo(worldPtM);
    const worldHM = 2 * Math.tan((camera.fov * Math.PI) / 180 / 2) * distM;
    return pullPx * (worldHM / Math.max(1, canvasH)) * 1000;
  }
  if (camera instanceof THREE.OrthographicCamera) {
    const worldHM = (camera.top - camera.bottom) / (camera.zoom || 1);
    return pullPx * (worldHM / Math.max(1, canvasH)) * 1000;
  }
  return pullPx;
}

export interface UseMeshFacePushPullOptions {
  roomId: string;
  mod: Module;
  /** When false, pointer events pass through without starting a drag. */
  enabled: boolean;
  /**
   * When true, a drag only starts with Shift held. Used on pristine modules
   * where the parametric MassingGizmo pads coexist: plain drag = parametric
   * resize via pads, Shift+drag = destructive CSG conversion.
   */
  requireShift?: boolean;
  displayGeometry: THREE.BufferGeometry;
  /** Fresh base geometry for the CSG operation (caller owns disposal after use). */
  getBaseGeometry: () => THREE.BufferGeometry;
}

/**
 * Shared face-drag push/pull for any indexed mesh in the 3D preview. Drag along
 * the picked face normal; on release unions a prism via `pushPullUnionAlongFace`
 * and stores the result on `Module.importMeshGeometry`. Undo/redo is handled
 * by the design store's zundo temporal middleware.
 */
export function useMeshFacePushPull({
  roomId,
  mod,
  enabled,
  requireShift = false,
  displayGeometry,
  getBaseGeometry,
}: UseMeshFacePushPullOptions) {
  const { camera, gl } = useThree();
  const room = useDesignStore((s) => s.state.rooms.find((r) => r.id === roomId));
  const meshRef = useRef<THREE.Mesh>(null);
  const modRef = useRef(mod);
  modRef.current = mod;

  const inferenceCtx = useMemo<Infer3dInputs | null>(() => {
    if (!room) return null;
    return buildSceneCandidates(room, { excludeModuleId: mod.id });
  }, [room, mod.id]);

  const dragRef = useRef<{
    faceIndex: number;
    nWorld: THREE.Vector3;
    p0World: THREE.Vector3;
    distM: number;
    ctx: PushPullDragContext | null;
    inference: Infer3dResult | null;
  } | null>(null);

  // Live ghost preview — rAF-throttled distance snapshot of the active drag.
  const [preview, setPreview] = useState<{ ctx: PushPullDragContext; distM: number } | null>(null);
  const [inferenceResult, setInferenceResult] = useState<Infer3dResult | null>(null);
  const previewRafRef = useRef(0);

  const schedulePreview = useCallback(() => {
    if (previewRafRef.current) return;
    previewRafRef.current = requestAnimationFrame(() => {
      previewRafRef.current = 0;
      const drag = dragRef.current;
      if (drag?.ctx) setPreview({ ctx: drag.ctx, distM: drag.distM });
    });
  }, []);

  const setRayFromClient = useCallback(
    (clientX: number, clientY: number, raycaster: THREE.Raycaster) => {
      const rect = gl.domElement.getBoundingClientRect();
      const x = ((clientX - rect.left) / rect.width) * 2 - 1;
      const y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(new THREE.Vector2(x, y), camera);
    },
    [camera, gl.domElement]
  );

  const onPointerMoveGlobal = useCallback(
    (ev: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const raycaster = new THREE.Raycaster();
      setRayFromClient(ev.clientX, ev.clientY, raycaster);
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(drag.nWorld, drag.p0World);
      const hit = new THREE.Vector3();
      if (!raycaster.ray.intersectPlane(plane, hit)) return;

      let distM = hit.clone().sub(drag.p0World).dot(drag.nWorld);
      drag.inference = null;

      if (inferenceCtx) {
        const tolMm = tolMmAt(camera, gl.domElement.clientHeight, hit, 14);
        const cursorMm = { x: hit.x / MM, y: hit.y / MM, z: hit.z / MM };
        const originMm = {
          x: drag.p0World.x / MM,
          y: drag.p0World.y / MM,
          z: drag.p0World.z / MM,
        };
        const axisDir = {
          x: drag.nWorld.x,
          y: drag.nWorld.y,
          z: drag.nWorld.z,
        };
        const { distanceMm, inference } = inferPushPullDistance(cursorMm, originMm, axisDir, inferenceCtx, {
          tolMm,
          from: originMm,
        });
        distM = distanceMm * MM;
        drag.inference = inference.kind === 'free' ? null : inference;
        setInferenceResult(drag.inference);
        const label = inferKindLabel(inference.kind);
        useWorkspaceStore.getState().setHud(label ? { snap: label } : {});
      }

      drag.distM = distM;
      schedulePreview();
    },
    [camera, gl.domElement, inferenceCtx, schedulePreview, setRayFromClient]
  );

  const endDrag = useCallback(
    (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onPointerMoveGlobal);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
      const drag = dragRef.current;
      dragRef.current = null;
      useWorkspaceStore.getState().setHud({});
      if (previewRafRef.current) {
        cancelAnimationFrame(previewRafRef.current);
        previewRafRef.current = 0;
      }
      setPreview(null);
      setInferenceResult(null);
      drag?.ctx?.geometry.dispose();
      try {
        gl.domElement.releasePointerCapture(ev.pointerId);
      } catch {
        /* ignore */
      }
      if (!drag) return;

      const m = modRef.current;
      const tri = countTriangles(displayGeometry);
      if (tri > MAX_IMPORT_MESH_TRIANGLES) return;

      const distM = drag.distM;
      if (!Number.isFinite(distM) || Math.abs(distM) < 0.25 * MM) return;

      const base = getBaseGeometry();
      const out = pushPullAlongFace(base, drag.faceIndex, distM);
      base.dispose();
      if (!out) {
        toast.error('Push/pull could not merge this face (try a different face or distance).');
        return;
      }
      const nextTri = countTriangles(out);
      if (nextTri > MAX_IMPORT_MESH_TRIANGLES) {
        out.dispose();
        toast.error('Result would exceed the triangle budget; change reverted.');
        return;
      }
      const payload = bufferGeometryToImportMesh(out);
      out.dispose();
      useDesignStore.getState().updateModule(roomId, m.id, { importMeshGeometry: payload });
      const mm = Math.abs(distM) / MM;
      const verb = distM >= 0 ? 'Pushed' : 'Pulled';
      toast.success(`${verb} ${mm.toFixed(0)} mm along face — undo with Ctrl+Z`);
    },
    [displayGeometry, getBaseGeometry, onPointerMoveGlobal, roomId, gl.domElement]
  );

  const onPointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (!enabled) return;
      if (requireShift && !e.nativeEvent.shiftKey) return;
      const tri = countTriangles(displayGeometry);
      if (tri > MAX_IMPORT_MESH_TRIANGLES) {
        e.stopPropagation();
        return;
      }
      e.stopPropagation();
      const mesh = meshRef.current;
      if (!mesh || typeof e.faceIndex !== 'number') return;
      const nWorld = new THREE.Vector3();
      outwardNormalWorldAtFace(displayGeometry, mesh, e.faceIndex, nWorld);
      const p0World = e.point.clone();
      const ctx = preparePushPullDrag(displayGeometry, e.faceIndex);
      dragRef.current = { faceIndex: e.faceIndex, nWorld, p0World, distM: 0, ctx, inference: null };
      try {
        gl.domElement.setPointerCapture(e.nativeEvent.pointerId);
      } catch {
        /* ignore */
      }
      window.addEventListener('pointermove', onPointerMoveGlobal);
      window.addEventListener('pointerup', endDrag);
      window.addEventListener('pointercancel', endDrag);
    },
    [enabled, requireShift, displayGeometry, endDrag, gl.domElement, onPointerMoveGlobal]
  );

  // Build the ghost prism for the current preview distance; dispose stale ones.
  const previewGeometry = useMemo(() => {
    if (!preview || Math.abs(preview.distM) < 0.25 * MM) return null;
    return buildPushPullPreviewGeometry(preview.ctx, preview.distM);
  }, [preview]);

  useEffect(() => {
    return () => {
      previewGeometry?.dispose();
    };
  }, [previewGeometry]);

  const previewMode: 'add' | 'subtract' | null =
    preview && previewGeometry ? (preview.distM >= 0 ? 'add' : 'subtract') : null;

  return { meshRef, onPointerDown, previewGeometry, previewMode, inferenceResult };
}
