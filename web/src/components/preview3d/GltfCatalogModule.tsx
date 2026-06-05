import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { toast } from 'sonner';
import type { Module } from '@lamna/types';
import { useDesignStore } from '../../stores/design.store';
import { useWorkspaceStore } from '../../stores/workspace.store';
import {
  MAX_IMPORT_MESH_TRIANGLES,
  bufferGeometryToImportMesh,
  countTriangles,
  importMeshToBufferGeometry,
  mergeSceneMeshes,
  outwardNormalWorldAtFace,
  pushPullUnionAlongFace,
} from '../../lib/meshPushPull';

const MM = 0.001;

export function GltfCatalogModule({
  url,
  position,
  rotation,
  roomId,
  mod,
  material,
}: {
  url: string;
  position: [number, number, number];
  rotation: [number, number, number];
  roomId: string;
  mod: Module;
  material: THREE.MeshStandardMaterial;
}) {
  const { scene } = useGLTF(url);
  const { camera, gl } = useThree();
  const meshRef = useRef<THREE.Mesh>(null);
  const modRef = useRef(mod);
  modRef.current = mod;
  const tooLargeWarned = useRef(false);

  const mergedSource = useMemo(() => {
    const root = scene.clone(true);
    root.position.set(0, 0, 0);
    root.quaternion.set(0, 0, 0, 1);
    root.scale.set(1, 1, 1);
    root.updateMatrixWorld(true);
    return mergeSceneMeshes(root);
  }, [scene]);

  const displayGeometry = useMemo(() => {
    if (mod.importMeshGeometry) {
      return importMeshToBufferGeometry(mod.importMeshGeometry);
    }
    return mergedSource.clone();
  }, [mod.importMeshGeometry, mergedSource]);

  useLayoutEffect(() => {
    const g = displayGeometry as THREE.BufferGeometry & {
      computeBoundsTree?: () => void;
      disposeBoundsTree?: () => void;
      boundsTree?: unknown;
    };
    if (typeof g.computeBoundsTree === 'function' && !g.boundsTree) {
      g.computeBoundsTree();
    }
    return () => {
      g.disposeBoundsTree?.();
    };
  }, [displayGeometry]);

  useEffect(() => {
    tooLargeWarned.current = false;
  }, [url]);

  useEffect(() => {
    const tri = countTriangles(displayGeometry);
    if (tri > MAX_IMPORT_MESH_TRIANGLES && !tooLargeWarned.current) {
      tooLargeWarned.current = true;
      toast.error(
        `This mesh has about ${Math.round(tri / 1000)}k triangles (max ${MAX_IMPORT_MESH_TRIANGLES / 1000}k). Push/pull is disabled.`
      );
    }
  }, [displayGeometry]);

  const selection = useWorkspaceStore((s) => s.selection);
  const canPushPull =
    selection.kind === 'module' && selection.id === mod.id && selection.parentId === roomId;

  const dragRef = useRef<{
    faceIndex: number;
    nWorld: THREE.Vector3;
    p0World: THREE.Vector3;
    distM: number;
  } | null>(null);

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
      if (raycaster.ray.intersectPlane(plane, hit)) {
        drag.distM = hit.clone().sub(drag.p0World).dot(drag.nWorld);
      }
    },
    [setRayFromClient]
  );

  const endDrag = useCallback(
    (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onPointerMoveGlobal);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
      const drag = dragRef.current;
      dragRef.current = null;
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

      const base = m.importMeshGeometry
        ? importMeshToBufferGeometry(m.importMeshGeometry)
        : mergedSource.clone();
      const out = pushPullUnionAlongFace(base, drag.faceIndex, distM);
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
      toast.success(`Pushed ${(Math.abs(distM) / MM).toFixed(0)} mm along face — undo with Ctrl+Z`);
    },
    [displayGeometry, mergedSource, onPointerMoveGlobal, roomId, gl.domElement]
  );

  const onPointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (!e.nativeEvent.shiftKey || !canPushPull) return;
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
      dragRef.current = { faceIndex: e.faceIndex, nWorld, p0World, distM: 0 };
      try {
        gl.domElement.setPointerCapture(e.nativeEvent.pointerId);
      } catch {
        /* ignore */
      }
      window.addEventListener('pointermove', onPointerMoveGlobal);
      window.addEventListener('pointerup', endDrag);
      window.addEventListener('pointercancel', endDrag);
    },
    [canPushPull, displayGeometry, endDrag, gl.domElement, onPointerMoveGlobal]
  );

  return (
    <mesh
      ref={meshRef}
      geometry={displayGeometry}
      material={material}
      position={position}
      rotation={rotation}
      castShadow
      receiveShadow
      onPointerDown={onPointerDown}
    />
  );
}
