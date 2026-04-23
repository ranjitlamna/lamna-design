import { useMemo, useRef } from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { Module } from '@lamna/types';
import { useDesignStore } from '../../stores/design.store';

const M = 0.001; // mm → metres (matches Preview3D.M)

type FaceKey = 'right' | 'left' | 'front' | 'back' | 'top' | 'bottom';

interface FaceDef {
  key: FaceKey;
  /** Outward normal in module-local space (X = width, Y = height, Z = depth). */
  normal: [number, number, number];
  /** Color hint shown on hover. */
  color: string;
}

const FACES: FaceDef[] = [
  { key: 'right', normal: [1, 0, 0], color: '#ef4444' },
  { key: 'left', normal: [-1, 0, 0], color: '#dc2626' },
  { key: 'top', normal: [0, 1, 0], color: '#10b981' },
  { key: 'bottom', normal: [0, -1, 0], color: '#059669' },
  { key: 'front', normal: [0, 0, 1], color: '#3b82f6' },
  { key: 'back', normal: [0, 0, -1], color: '#1d4ed8' },
];

/**
 * 3D push/pull gizmo. Renders pads on each box face of the selected module.
 * - **Cabinet types** (default): yaw-only rotation; pads use the legacy AABB
 *   math (same as `PushPullGrid` in `ModuleInspector`).
 * - **`type === 'massing'`**: full **pitch + yaw + roll** (`massingPitchDeg`,
 *   `orientation`, `massingRollDeg`) so faces are non-axis-aligned in world
 *   space. Drag still projects onto the face normal; snap **10 mm / 50 mm**
 *   with ⇧. When pitch or roll are non-zero, only **width / height / depth**
 *   update (plan `x` / `y` anchoring is skipped until we model full OBB
 *   anchors against the floor grid).
 */
export function MassingGizmo({ roomId, mod }: { roomId: string; mod: Module }) {
  const updateModule = useDesignStore((s) => s.updateModule);
  const { camera, gl } = useThree();

  const w = mod.width * M;
  const h = mod.height * M;
  const d = mod.depth * M;
  const isWall = mod.type === 'wall';
  const baseY = isWall ? 1.4 + h / 2 : h / 2;
  const groupPos: [number, number, number] = [mod.x * M + w / 2, baseY, mod.y * M + d / 2];
  const yawRad = ((mod.orientation ?? 0) * Math.PI) / 180;
  const pitchRad = THREE.MathUtils.degToRad(mod.massingPitchDeg ?? 0);
  const rollRad = THREE.MathUtils.degToRad(mod.massingRollDeg ?? 0);
  const isMassing = mod.type === 'massing';
  const euler = useMemo(
    () => new THREE.Euler(isMassing ? pitchRad : 0, yawRad, isMassing ? rollRad : 0, 'XYZ'),
    [isMassing, pitchRad, yawRad, rollRad]
  );
  const worldQuat = useMemo(() => new THREE.Quaternion().setFromEuler(euler), [euler]);

  const dragRef = useRef<{
    face: FaceKey;
    worldNormal: THREE.Vector3;
    startPoint: THREE.Vector3;
    startMod: Pick<Module, 'x' | 'y' | 'width' | 'height' | 'depth'>;
    plane: THREE.Plane;
  } | null>(null);

  const faceDefs = useMemo(() => {
    const keys = mod.massingFaceKeys;
    if (!keys?.length) return FACES;
    const set = new Set(keys);
    return FACES.filter((f) => set.has(f.key));
  }, [mod.massingFaceKeys]);

  const onDown = (face: FaceDef) => (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const worldNormal = new THREE.Vector3(...face.normal).applyQuaternion(worldQuat).normalize();
    const camForward = new THREE.Vector3();
    camera.getWorldDirection(camForward);
    const planeNormal = camForward.clone().negate().normalize();
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(planeNormal, e.point);
    dragRef.current = {
      face: face.key,
      worldNormal,
      startPoint: e.point.clone(),
      startMod: { x: mod.x, y: mod.y, width: mod.width, height: mod.height, depth: mod.depth },
      plane,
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
    const step = e.shiftKey ? 50 : 10;
    const snapped = Math.round(deltaMm / step) * step;
    if (snapped === 0) return;

    const patch = applyPushPull(drag.startMod, drag.face, snapped);
    const tilted =
      mod.type === 'massing' &&
      ((mod.massingPitchDeg ?? 0) !== 0 || (mod.massingRollDeg ?? 0) !== 0);
    if (tilted) {
      delete (patch as Partial<Module>).x;
      delete (patch as Partial<Module>).y;
    }
    updateModule(roomId, mod.id, patch);
  };

  const onUp = (e: ThreeEvent<PointerEvent>) => {
    if (!dragRef.current) return;
    e.stopPropagation();
    dragRef.current = null;
    try {
      (e.target as Element)?.releasePointerCapture?.(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const padSize = 0.6;
  return (
    <group position={groupPos} quaternion={worldQuat}>
      {faceDefs.map((f) => {
        const [nx, ny, nz] = f.normal;
        const offset = 0.005;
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
            onPointerOver={() => (document.body.style.cursor = 'grab')}
            onPointerOut={() => (document.body.style.cursor = 'default')}
          >
            <planeGeometry args={[dims[0]!, dims[1]!]} />
            <meshBasicMaterial color={f.color} transparent opacity={0.45} side={THREE.DoubleSide} />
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

function applyPushPull(
  start: Pick<Module, 'x' | 'y' | 'width' | 'height' | 'depth'>,
  face: FaceKey,
  step: number
): Partial<Module> {
  switch (face) {
    case 'right':
      return { width: Math.max(50, start.width + step) };
    case 'left':
      return { width: Math.max(50, start.width + step), x: start.x - step };
    case 'front':
      return { depth: Math.max(50, start.depth + step) };
    case 'back':
      return { depth: Math.max(50, start.depth + step), y: start.y - step };
    case 'top':
      return { height: Math.max(50, start.height + step) };
    case 'bottom':
      return { height: Math.max(50, start.height + step) };
  }
}
