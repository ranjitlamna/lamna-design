import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { toast } from 'sonner';
import type { Module } from '@lamna/types';
import { useDesignStore } from '../../stores/design.store';
import { useWorkspaceStore } from '../../stores/workspace.store';
import {
  MAX_IMPORT_MESH_TRIANGLES,
  countTriangles,
  importMeshToBufferGeometry,
  mergeSceneMeshes,
} from '../../lib/meshPushPull';
import { MeshPushPullBody } from './MeshPushPullBody';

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

  const activeTool = useWorkspaceStore((s) => s.activeTool);
  const selection = useWorkspaceStore((s) => s.selection);
  const moduleSelected =
    selection.kind === 'module' && selection.id === mod.id && selection.parentId === roomId;
  const pushPullEnabled = moduleSelected && activeTool === 'massing';

  const getBaseGeometry = useCallback(() => {
    const m = mod;
    return m.importMeshGeometry
      ? importMeshToBufferGeometry(m.importMeshGeometry)
      : mergedSource.clone();
  }, [mod, mergedSource]);

  const selectThisModule = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      useDesignStore.getState().selectRoom(roomId);
      useDesignStore.getState().selectModule(mod.id);
      useWorkspaceStore.getState().select({ kind: 'module', id: mod.id, parentId: roomId });
    },
    [roomId, mod.id]
  );

  // BVH for merged GLB display path when not using MeshPushPullBody's internal hook
  // (MeshPushPullBody handles BVH when pushPullEnabled; we still need BVH on the
  // display geometry for accurate picking — handled inside MeshPushPullBody).
  useLayoutEffect(() => {
    if (pushPullEnabled) return;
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
  }, [displayGeometry, pushPullEnabled]);

  if (pushPullEnabled) {
    return (
      <MeshPushPullBody
        geometry={displayGeometry}
        material={material}
        position={position}
        rotation={rotation}
        roomId={roomId}
        mod={mod}
        pushPullEnabled
        pushPullRequireShift={!mod.importMeshGeometry}
        getBaseGeometry={getBaseGeometry}
        onClick={selectThisModule}
      />
    );
  }

  return (
    <mesh
      geometry={displayGeometry}
      material={material}
      position={position}
      rotation={rotation}
      castShadow
      receiveShadow
      onClick={selectThisModule}
    />
  );
}
