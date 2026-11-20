import { useEffect, useLayoutEffect, useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { toast } from 'sonner';
import type { Module } from '@lamna/types';
import { useMeshFacePushPull } from '../../hooks/useMeshFacePushPull';
import { MAX_IMPORT_MESH_TRIANGLES, countTriangles } from '../../lib/meshPushPull';
import { Infer3dOverlay } from './Infer3dOverlay';

/**
 * A mesh shell that supports CSG push/pull when `pushPullEnabled` is true.
 * Builds a BVH bounds tree for accurate face picking. Used by procedural
 * cabinet bodies and can wrap any manifold BufferGeometry.
 */
export function MeshPushPullBody({
  geometry,
  material,
  position,
  rotation,
  castShadow = true,
  receiveShadow = true,
  roomId,
  mod,
  pushPullEnabled,
  pushPullRequireShift = false,
  getBaseGeometry,
  onClick,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  position?: [number, number, number];
  rotation?: [number, number, number];
  castShadow?: boolean;
  receiveShadow?: boolean;
  roomId: string;
  mod: Module;
  pushPullEnabled: boolean;
  /** Require Shift to start CSG drag (pristine modules where gizmo pads coexist). */
  pushPullRequireShift?: boolean;
  getBaseGeometry: () => THREE.BufferGeometry;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const tooLargeWarned = useRef(false);

  const { meshRef, onPointerDown, previewGeometry, previewMode, inferenceResult } = useMeshFacePushPull({
    roomId,
    mod,
    enabled: pushPullEnabled,
    requireShift: pushPullRequireShift,
    displayGeometry: geometry,
    getBaseGeometry,
  });

  useLayoutEffect(() => {
    const g = geometry as THREE.BufferGeometry & {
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
  }, [geometry]);

  useEffect(() => {
    tooLargeWarned.current = false;
  }, [mod.id]);

  useEffect(() => {
    const tri = countTriangles(geometry);
    if (tri > MAX_IMPORT_MESH_TRIANGLES && !tooLargeWarned.current && pushPullEnabled) {
      tooLargeWarned.current = true;
      toast.error(
        `This mesh has about ${Math.round(tri / 1000)}k triangles (max ${MAX_IMPORT_MESH_TRIANGLES / 1000}k). Push/pull is disabled.`
      );
    }
  }, [geometry, pushPullEnabled]);

  return (
    <>
      <mesh
        ref={meshRef}
        geometry={geometry}
        material={material}
        position={position}
        rotation={rotation}
        castShadow={castShadow}
        receiveShadow={receiveShadow}
        onClick={onClick}
        onPointerDown={onPointerDown}
        userData={{ lamnaModuleId: mod.id, lamnaRoomId: roomId }}
      />
      {previewGeometry && (
        <mesh geometry={previewGeometry} position={position} rotation={rotation} renderOrder={998}>
          <meshBasicMaterial
            color={previewMode === 'subtract' ? '#ef4444' : '#22c55e'}
            transparent
            opacity={0.35}
            depthWrite={false}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      )}
      <Infer3dOverlay result={inferenceResult} />
    </>
  );
}
