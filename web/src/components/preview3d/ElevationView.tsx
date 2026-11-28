import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { PreviewEnvironment } from './PreviewEnvironment';
import { Canvas, useThree } from '@react-three/fiber';
import { OrthographicCamera } from '@react-three/drei';
import * as THREE from 'three';
import { useDesignStore } from '../../stores/design.store';
import {
  bestElevationFacingForWall,
  pickWallForView,
  type ElevationView as Facing,
} from '../../lib/geometry';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { RoomScene } from './Preview3D';
import { totalJaaliHolesInRoom } from '../../lib/jaaliGlyphs';
import type { Wall } from '@lamna/types';
import { projectElevationScene } from '../../lib/elevationProjection';
import { wallLength } from '@lamna/parametric';
import { toast } from 'sonner';
import { QaSceneProbe } from '../../qa/QaSceneProbe';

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
  const view = useMemo(
    () => (wall && room ? buildElevationView(wall, roomHeightMm, room.walls) : null),
    [wall, roomHeightMm, room]
  );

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
        {wall ? (
          <button
            type="button"
            data-testid="elev-auto-dim"
            onClick={() => {
              const { dims } = projectElevationScene(room, wall);
              useDesignStore.getState().replaceWallElevationDimensions(room.id, wall.id, dims);
              toast.success(`Auto-dimensioned ${dims.length} elevation chains`);
            }}
            className="px-2 py-0.5 text-[10px] uppercase tracking-wider rounded text-white/80 hover:text-white hover:bg-white/10"
          >
            Auto-dim
          </button>
        ) : null}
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

      {totalJaaliHolesInRoom(room) > 0 ? (
        <>
          <div
            data-testid="jaali-hole-count-elev"
            data-count={totalJaaliHolesInRoom(room)}
            className="sr-only"
            aria-hidden
          />
          <div className="absolute bottom-12 left-2 z-10 rounded-md border border-sky-400/40 bg-sky-950/70 px-2 py-1 text-[10px] font-mono text-sky-200">
            {totalJaaliHolesInRoom(room)} jaali holes
          </div>
        </>
      ) : null}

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
            <ElevationCamera view={view} />
            <Suspense fallback={null}>
              <PreviewEnvironment preset="apartment" />
              <RoomScene room={room} />
            </Suspense>
            {import.meta.env.VITE_QA_INSPECTOR === '1' ? <QaSceneProbe canvasId="elevation" /> : null}
          </Canvas>

          <DimensionOverlay
            roomHeightMm={roomHeightMm}
            wallLengthMm={view.wallLengthMm}
            facing={facing}
            dimCount={wall?.elevationDimensions?.length ?? 0}
            hardwareCount={wall?.elevationDimensions?.filter((d) => d.kind === 'hardware').length ?? 0}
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
  nearM: number;
  farM: number;
}

/**
 * Manual orthographic camera sized to the wall frustum.
 *
 * `manual` is load-bearing: without it drei resets left/right/top/bottom to
 * the canvas pixel dimensions on every resize, which shrank a 4 m room to a
 * few pixels — the "blank gray elevation" bug. The frustum is also expanded
 * to match the canvas aspect so the wall is never distorted or clipped.
 */
function ElevationCamera({ view }: { view: ViewSetup }) {
  const size = useThree((s) => s.size);
  const { halfW, halfH } = useMemo(() => {
    const aspect = size.width / Math.max(1, size.height);
    let hw = view.frustum.halfW;
    let hh = view.frustum.halfH;
    if (hw / hh < aspect) hw = hh * aspect;
    else hh = hw / aspect;
    return { halfW: hw, halfH: hh };
  }, [size, view]);
  return (
    <OrthographicCamera
      manual
      makeDefault
      position={view.cameraPos}
      up={[0, 1, 0]}
      zoom={1}
      near={view.nearM}
      far={view.farM}
      left={-halfW}
      right={halfW}
      top={halfH}
      bottom={-halfH}
      onUpdate={(self) => {
        self.lookAt(view.lookAt);
        self.updateProjectionMatrix();
      }}
    />
  );
}

/**
 * Interior elevation camera. Placed INSIDE the room just short of the
 * opposite side, looking at the target wall face, with the far plane ending
 * right behind the wall. Two earlier bugs live here as warnings:
 *  - camera outside the room → the wall body occludes everything (blank face)
 *  - camera past the OPPOSITE wall → that wall's back occludes everything
 */
function buildElevationView(wall: Wall, roomHeightMm: number, roomWalls: Wall[]): ViewSetup {
  const dx = wall.end.x - wall.start.x;
  const dy = wall.end.y - wall.start.y;
  const chord = Math.hypot(dx, dy);
  const len = wallLength(wall);
  if (chord === 0 || len === 0) {
    return {
      cameraPos: [0, 0, 5],
      lookAt: new THREE.Vector3(),
      lightPos: [5, 5, 5],
      frustum: { halfW: 5, halfH: 3 },
      wallLengthMm: 0,
      nearM: 0.01,
      farM: 50,
    };
  }
  // Wall centre point in mm
  const cx = (wall.start.x + wall.end.x) / 2;
  const cy = (wall.start.y + wall.end.y) / 2;
  const heightM = roomHeightMm * M;

  // Outward normal of the wall (points away from room interior).
  // In FloorPlan space y grows down; Three uses z = +y from the floorplan,
  // so the normal in 3D is (dy/chord, 0, -dx/chord). Frustum width unrolls
  // the arc (`len`) so openings sit at arc-length X.
  const nx = dy / chord;
  const nz = -dx / chord;

  // Room depth along the interior direction (-normal): how far the room
  // extends away from this wall. Walk every wall endpoint.
  let depthMm = 0;
  for (const w of roomWalls) {
    for (const p of [w.start, w.end]) {
      const d = -((p.x - cx) * nx + (p.y - cy) * nz);
      if (d > depthMm) depthMm = d;
    }
  }
  const depthM = Math.max(0.5, depthMm * M);
  // Stay 10% inside the room so the opposite wall's body is behind the camera.
  const offM = depthM * 0.9;
  const cameraPos: [number, number, number] = [
    cx * M - nx * offM,
    heightM / 2,
    cy * M - nz * offM,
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
    nearM: 0.01,
    // Far plane just past the target wall (wall thickness ≤ ~0.3m).
    farM: offM + 0.5,
  };
}

/** Lightweight dimension HUD: wall length + ceiling height. Pure HTML/SVG —
 *  no Konva needed since this is a fixed orthographic view. */
function DimensionOverlay({
  roomHeightMm,
  wallLengthMm,
  facing,
  dimCount,
  hardwareCount,
}: {
  roomHeightMm: number;
  wallLengthMm: number;
  facing: Facing;
  dimCount: number;
  hardwareCount: number;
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
        {dimCount > 0 ? (
          <>
            <span className="text-white/40">·</span>
            <span data-testid="elev-dim-count">{dimCount} dims</span>
            {hardwareCount > 0 ? <span>{hardwareCount} hw</span> : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
