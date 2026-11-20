import { useMemo, useRef } from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { Module } from '@lamna/types';
import { clampSnapKwMm, KW_SNAP_MM, MODULE_DIM_MAX_MM, MODULE_DIM_MIN_MM, moduleStatedHeightCenterYMm } from '@lamna/parametric';
import { toast } from 'sonner';
import { useDesignStore } from '../../stores/design.store';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { useTemporalDrag } from '../../hooks/useTemporalDrag';
import { useCatalog } from '../../hooks/useCatalog';

const M = 0.001;

type FaceKey = 'right' | 'left' | 'front' | 'back' | 'top' | 'bottom';

interface FaceDef {
  key: FaceKey;
  normal: [number, number, number];
  color: string;
  dim: 'width' | 'height' | 'depth';
}

const FACES: FaceDef[] = [
  { key: 'right', normal: [1, 0, 0], color: '#ef4444', dim: 'width' },
  { key: 'left', normal: [-1, 0, 0], color: '#dc2626', dim: 'width' },
  { key: 'top', normal: [0, 1, 0], color: '#10b981', dim: 'height' },
  { key: 'bottom', normal: [0, -1, 0], color: '#059669', dim: 'height' },
  { key: 'front', normal: [0, 0, 1], color: '#3b82f6', dim: 'depth' },
  { key: 'back', normal: [0, 0, -1], color: '#1d4ed8', dim: 'depth' },
];

function applyPushPull(
  start: Pick<Module, 'x' | 'y' | 'width' | 'height' | 'depth'>,
  face: FaceKey,
  delta: number
): Partial<Module> {
  switch (face) {
    case 'right':
      return { width: start.width + delta };
    case 'left':
      return { width: start.width + delta, x: start.x - delta };
    case 'front':
      return { depth: start.depth + delta };
    case 'back':
      return { depth: start.depth + delta, y: start.y - delta };
    case 'top':
      return { height: start.height + delta };
    case 'bottom':
      return { height: start.height + delta };
  }
}

function dimBounds(
  dim: 'width' | 'height' | 'depth',
  catalogMin?: number,
  catalogMax?: number
): { min: number; max: number } {
  return {
    min: catalogMin ?? MODULE_DIM_MIN_MM,
    max: catalogMax ?? MODULE_DIM_MAX_MM,
  };
}

/**
 * KW-snapped W/H/D grips for parametric cabinets (base/wall/corner/open/custom).
 * One undo step per drag via temporal pause.
 */
export function ParametricDimGizmo({ roomId, mod }: { roomId: string; mod: Module }) {
  const updateModule = useDesignStore((s) => s.updateModule);
  const setHud = useWorkspaceStore((s) => s.setHud);
  const catalog = useCatalog();
  const { camera, gl } = useThree();

  const catalogItem = useMemo(
    () => (mod.catalogItemId ? catalog.data?.find((c) => c.id === mod.catalogItemId) : undefined),
    [catalog.data, mod.catalogItemId]
  );
  const style = useDesignStore((s) =>
    s.state.rooms.find((r) => r.id === roomId)?.moduleStyles?.find((ms) => ms.moduleId === mod.id)
  );

  const paramBounds = useMemo(() => {
    const map = new Map<string, { min: number; max: number }>();
    for (const p of catalogItem?.moduleParameters ?? []) {
      map.set(p.name.toLowerCase(), { min: p.min, max: p.max });
    }
    return map;
  }, [catalogItem?.moduleParameters]);

  const w = mod.width * M;
  const h = mod.height * M;
  const d = mod.depth * M;
  const baseY = moduleStatedHeightCenterYMm(mod, style, catalogItem?.category) * M;
  const groupPos: [number, number, number] = [mod.x * M + w / 2, baseY, mod.y * M + d / 2];
  const yawRad = ((mod.orientation ?? 0) * Math.PI) / 180;
  const worldQuat = useMemo(() => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yawRad, 0)), [yawRad]);

  const dragRef = useRef<{
    face: FaceDef;
    worldNormal: THREE.Vector3;
    startPoint: THREE.Vector3;
    startMod: Pick<Module, 'x' | 'y' | 'width' | 'height' | 'depth'>;
    plane: THREE.Plane;
    lastPatch: Partial<Module> | null;
  } | null>(null);

  const { onDragStart, onDragMove, onDragEnd } = useTemporalDrag({
    onLive: () => {
      const drag = dragRef.current;
      if (!drag?.lastPatch) return;
      updateModule(roomId, mod.id, drag.lastPatch);
    },
    onCommit: () => {
      const drag = dragRef.current;
      if (drag?.lastPatch) {
        updateModule(roomId, mod.id, drag.lastPatch);
      }
      setHud({ snap: null, length: null });
      dragRef.current = null;
    },
  });

  const onDown = (face: FaceDef) => (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    onDragStart();
    const worldNormal = new THREE.Vector3(...face.normal).applyQuaternion(worldQuat).normalize();
    const camForward = new THREE.Vector3();
    camera.getWorldDirection(camForward);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camForward.clone().negate().normalize(), e.point);
    dragRef.current = {
      face,
      worldNormal,
      startPoint: e.point.clone(),
      startMod: { x: mod.x, y: mod.y, width: mod.width, height: mod.height, depth: mod.depth },
      plane,
      lastPatch: null,
    };
    (e.target as Element)?.setPointerCapture?.(e.pointerId);
  };

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.stopPropagation();

    const rect = gl.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, camera);
    const point = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(drag.plane, point)) return;

    const deltaWorld = point.clone().sub(drag.startPoint);
    const deltaMm = deltaWorld.dot(drag.worldNormal) / M;
    const increment = e.shiftKey ? 50 : KW_SNAP_MM;
    const snappedDelta = Math.round(deltaMm / increment) * increment;
    if (snappedDelta === 0) return;

    const raw = applyPushPull(drag.startMod, drag.face.key, snappedDelta);
    const dim = drag.face.dim;
    const bounds = dimBounds(
      dim,
      paramBounds.get(dim)?.min,
      paramBounds.get(dim)?.max
    );
    const value = raw[dim];
    if (value == null) return;
    const clamped = clampSnapKwMm(value, { ...bounds, increment: KW_SNAP_MM });
    if (clamped == null) {
      toast.error(`${dim} must be ${bounds.min}–${bounds.max} mm`);
      return;
    }
    const patch = applyPushPull(drag.startMod, drag.face.key, clamped - drag.startMod[dim]);
    drag.lastPatch = patch;

    const label = `${dim}: ${clamped} mm (${bounds.min}–${bounds.max})`;
    setHud({ snap: label, length: clamped });

    onDragMove();
    updateModule(roomId, mod.id, patch);
  };

  const onUp = (e: ThreeEvent<PointerEvent>) => {
    if (!dragRef.current) return;
    e.stopPropagation();
    onDragEnd();
    try {
      (e.target as Element)?.releasePointerCapture?.(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const padSize = 0.55;
  return (
    <group position={groupPos} quaternion={worldQuat}>
      {FACES.map((f) => {
        const [nx, ny, nz] = f.normal;
        const offset = 0.006;
        const cx = (nx * w) / 2 + nx * offset;
        const cy = (ny * h) / 2 + ny * offset;
        const cz = (nz * d) / 2 + nz * offset;
        const rot = rotForNormal(f.normal);
        const dims =
          f.key === 'left' || f.key === 'right'
            ? [d * padSize, h * padSize]
            : f.key === 'top' || f.key === 'bottom'
              ? [w * padSize, d * padSize]
              : [w * padSize, h * padSize];
        return (
          <mesh
            key={f.key}
            position={[cx, cy, cz]}
            rotation={rot}
            onPointerDown={onDown(f)}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerOver={() => (document.body.style.cursor = 'ew-resize')}
            onPointerOut={() => (document.body.style.cursor = 'default')}
          >
            <planeGeometry args={[dims[0]!, dims[1]!]} />
            <meshBasicMaterial color={f.color} transparent opacity={0.5} side={THREE.DoubleSide} />
          </mesh>
        );
      })}
    </group>
  );
}

function rotForNormal(n: [number, number, number]): [number, number, number] {
  const [nx, ny, nz] = n;
  if (nx !== 0) return [0, (Math.PI / 2) * nx, 0];
  if (ny !== 0) return [(-Math.PI / 2) * ny, 0, 0];
  if (nz < 0) return [0, Math.PI, 0];
  return [0, 0, 0];
}
