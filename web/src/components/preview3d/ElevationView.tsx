import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrthographicCamera, Environment } from '@react-three/drei';
import * as THREE from 'three';
import { useDesignStore } from '../../stores/design.store';
import {
  bestElevationFacingForWall,
  pickWallForView,
  type ElevationView as Facing,
} from '../../lib/geometry';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { RoomScene } from './Preview3D';
import type { Wall } from '@lamna/types';

const M = 0.001; // mm -> m
const FACINGS: Facing[] = ['front', 'right', 'back', 'left'];

/**
 * Orthographic, axis-locked elevation view of the currently selected room.
 *
 * Picks the wall that best faces the chosen direction (`pickWallForView`),
 * positions a fixed orthographic camera perpendicular to it, and reuses the
 * existing `RoomScene` 3D content. A dimension scale-bar overlay sits on top
 * of the canvas so the user can read heights in mm at a glance.
 */
export function ElevationView({
  label,
  syncWallSelection = false,
}: {
  label?: string;
  /** When true, elevation follows a wall selected in the workspace for this room. */
  syncWallSelection?: boolean;
}) {
  const room = useDesignStore((s) => {
    const id = s.selectedRoomId ?? s.state.rooms[0]?.id;
    return s.state.rooms.find((r) => r.id === id);
  });
  const selection = useWorkspaceStore((s) => s.selection);
  const [facing, setFacing] = useState<Facing>('front');
  /** User picked a facing tab; cleared when the selected wall id changes. */
  const facingLocked = useRef(false);
  const prevWallSel = useRef<string | null>(null);

  useEffect(() => {
    if (!syncWallSelection || !room) return;
    const wid = selection.kind === 'wall' ? selection.id : null;
    const roomOk = !selection.parentId || selection.parentId === room.id;
    if (wid && roomOk && room.walls.some((w) => w.id === wid)) {
      if (prevWallSel.current !== wid) {
        prevWallSel.current = wid;
        facingLocked.current = false;
      }
      if (!facingLocked.current) {
        const w = room.walls.find((x) => x.id === wid)!;
        setFacing(bestElevationFacingForWall(w));
      }
    } else {
      prevWallSel.current = null;
    }
  }, [syncWallSelection, room, selection.kind, selection.id, selection.parentId]);

  const wallFromWorkspace =
    room &&
    syncWallSelection &&
    selection.kind === 'wall' &&
    selection.id &&
    (!selection.parentId || selection.parentId === room.id)
      ? room.walls.find((w) => w.id === selection.id) ?? null
      : null;
  const wall = room
    ? wallFromWorkspace && !facingLocked.current
      ? wallFromWorkspace
      : pickWallForView(room, facing)
    : null;
  const roomHeightMm = useMemo(() => {
    if (!room) return 2700;
    let h = 0;
    for (const w of room.walls) h = Math.max(h, w.height ?? 0);
    return h || 2700;
  }, [room]);
  const view = useMemo(() => (wall ? buildElevationView(wall, roomHeightMm) : null), [wall, roomHeightMm]);

  if (!room) {
    return (
      <div className="h-full w-full flex items-center justify-center text-[color:var(--muted-foreground)] text-sm">
        No room selected.
      </div>
    );
  }

  return (
    <div className="relative h-full w-full" style={{ background: 'var(--ws-canvas-3d, #0f172a)' }}>
      {/* Facing picker */}
      <div className="absolute top-2 left-2 z-10 flex gap-1 rounded-md bg-black/50 backdrop-blur-sm p-0.5">
        {FACINGS.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => {
              facingLocked.current = true;
              setFacing(f);
            }}
            className={`px-2 py-0.5 text-[10px] uppercase tracking-wider rounded ${
              facing === f
                ? 'bg-white/20 text-white'
                : 'text-white/60 hover:text-white hover:bg-white/10'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {label && (
        <div className="absolute top-2 right-2 z-10 text-[10px] uppercase tracking-wider text-white/70">
          {label}
        </div>
      )}

      {!view ? (
        <div className="h-full w-full flex items-center justify-center text-white/60 text-sm">
          No wall faces {facing}.
        </div>
      ) : (
        <>
          <Canvas
            shadows={false}
            dpr={[1, 1.5]}
            gl={{
              antialias: true,
              toneMapping: THREE.NoToneMapping,
              outputColorSpace: THREE.SRGBColorSpace,
            }}
          >
            <ambientLight intensity={0.85} />
            <directionalLight position={view.lightPos} intensity={0.6} />
            <OrthographicCamera
              makeDefault
              position={view.cameraPos}
              up={[0, 1, 0]}
              zoom={1}
              near={-50}
              far={50}
              left={-view.frustum.halfW}
              right={view.frustum.halfW}
              top={view.frustum.halfH}
              bottom={-view.frustum.halfH}
              onUpdate={(self) => {
                self.lookAt(view.lookAt);
                self.updateProjectionMatrix();
              }}
            />
            <Suspense fallback={null}>
              <Environment preset="apartment" />
              <RoomScene room={room} />
            </Suspense>
          </Canvas>

          <DimensionOverlay
            roomHeightMm={roomHeightMm}
            wallLengthMm={view.wallLengthMm}
            facing={facing}
          />
        </>
      )}
    </div>
  );
}

interface ViewSetup {
  cameraPos: [number, number, number];
  lookAt: THREE.Vector3;
  lightPos: [number, number, number];
  frustum: { halfW: number; halfH: number };
  wallLengthMm: number;
}

/**
 * Place the camera 5m off the wall along its outward normal at mid-height,
 * looking at the wall centre. Frustum sized to fit the wall + 1m margin.
 */
function buildElevationView(wall: Wall, roomHeightMm: number): ViewSetup {
  const dx = wall.end.x - wall.start.x;
  const dy = wall.end.y - wall.start.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) {
    return {
      cameraPos: [0, 0, 5],
      lookAt: new THREE.Vector3(),
      lightPos: [5, 5, 5],
      frustum: { halfW: 5, halfH: 3 },
      wallLengthMm: 0,
    };
  }
  // Wall centre point in mm
  const cx = (wall.start.x + wall.end.x) / 2;
  const cy = (wall.start.y + wall.end.y) / 2;
  const heightM = roomHeightMm * M;

  // Outward normal of the wall (points away from room interior).
  // In FloorPlan space y grows down; Three uses z = +y from the floorplan,
  // so the normal in 3D is (dy/len, 0, -dx/len).
  const nx = dy / len;
  const nz = -dx / len;

  const offM = 5; // 5m back so ortho camera is well clear of the scene
  const cameraPos: [number, number, number] = [
    cx * M + nx * offM,
    heightM / 2,
    cy * M + nz * offM,
  ];
  const lookAt = new THREE.Vector3(cx * M, heightM / 2, cy * M);

  const wallLenM = len * M;
  const margin = 1.0; // 1m of breathing room above + on each side
  const aspect = (wallLenM + margin * 2) / (heightM + margin * 2);
  const halfH = (heightM + margin * 2) / 2;
  const halfW = halfH * aspect;

  return {
    cameraPos,
    lookAt,
    lightPos: [cameraPos[0] + 2, heightM + 2, cameraPos[2] + 2],
    frustum: { halfW, halfH },
    wallLengthMm: len,
  };
}

/** Lightweight dimension HUD: wall length + ceiling height. Pure HTML/SVG —
 *  no Konva needed since this is a fixed orthographic view. */
function DimensionOverlay({
  roomHeightMm,
  wallLengthMm,
  facing,
}: {
  roomHeightMm: number;
  wallLengthMm: number;
  facing: Facing;
}) {
  return (
    <div className="pointer-events-none absolute inset-0">
      {/* Bottom dim bar */}
      <div className="absolute left-1/2 -translate-x-1/2 bottom-3 flex items-center gap-3 rounded-md border border-white/15 bg-black/60 px-2.5 py-1 text-[10px] font-mono text-white/85">
        <span>↔ {Math.round(wallLengthMm)} mm</span>
        <span className="text-white/40">·</span>
        <span>↕ {Math.round(roomHeightMm)} mm</span>
        <span className="text-white/40">·</span>
        <span className="uppercase tracking-wider text-white/55">{facing}</span>
      </div>
    </div>
  );
}
