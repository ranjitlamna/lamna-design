import { Suspense, useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrthographicCamera, Environment } from '@react-three/drei';
import * as THREE from 'three';
import { computeSection, getHatchPattern, rasteriseHatch, type SectionGeometry } from '@lamna/parametric';
import { useDesignStore } from '../../stores/design.store';
import { roomPolygon } from '../../lib/geometry';
import { RoomScene } from './Preview3D';
import type { SectionPlane, Wall } from '@lamna/types';
import { QaSceneProbe } from '../../qa/QaSceneProbe';

const M = 0.001;

/**
 * Orthographic viewport driven by user-defined `SectionPlane`s. Picks a plane
 * from the active room (UI selector at top), runs `computeSection` to get a
 * camera pose + frustum sized to the cut, and reuses `RoomScene` for the
 * shaded geometry. The plane itself is **not** drawn — Three's frustum
 * effectively "cuts" the scene by clipping anything behind the camera.
 *
 * If the user hasn't authored any planes yet we show a friendly empty state
 * pointing them at the Structure panel.
 */
export function SectionView({ label }: { label?: string }) {
  const room = useDesignStore((s) => {
    const id = s.selectedRoomId ?? s.state.rooms[0]?.id;
    return s.state.rooms.find((r) => r.id === id);
  });
  const planes = (room?.sectionPlanes ?? []).filter((p) => !p.hidden);
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = planes.find((p) => p.id === activeId) ?? planes[0];

  const roomHeightMm = useMemo(() => {
    if (!room) return 2700;
    let h = 0;
    for (const w of room.walls) h = Math.max(h, w.height ?? 0);
    return h || 2700;
  }, [room]);

  const sectionG = useMemo<SectionGeometry | null>(() => {
    if (!room || !active) return null;
    return computeSection(
      active,
      room.walls.filter((w) => !w.hidden),
      room.modules.filter((m) => !m.hidden),
      roomHeightMm
    );
  }, [room, active, roomHeightMm]);
  const view = useMemo(() => {
    if (!sectionG) return null;
    const pose = sectionG.cameraPose;
    return {
      cameraPos: [pose.position.x * M, pose.position.z * M, pose.position.y * M] as [number, number, number],
      lookAt: new THREE.Vector3(pose.target.x * M, pose.target.z * M, pose.target.y * M),
      frustum: { halfW: pose.halfW * M, halfH: pose.halfH * M },
      crossings: sectionG.wallSegments.length + sectionG.moduleSegments.length,
    };
  }, [sectionG]);

  if (!room) {
    return (
      <div className="h-full w-full flex items-center justify-center text-[color:var(--muted-foreground)] text-sm">
        No room selected.
      </div>
    );
  }
  if (planes.length === 0) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center gap-2 text-white/70 text-sm bg-[color:var(--ws-canvas-3d,#0f172a)]">
        <div className="text-base">No section planes yet</div>
        <div className="text-xs text-white/50">
          Add one from the Structure panel → Section Planes
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full" style={{ background: 'var(--ws-canvas-3d, #0f172a)' }}>
      {/* Plane picker */}
      <div className="absolute top-2 left-2 z-10 flex gap-1 rounded-md bg-black/50 backdrop-blur-sm p-0.5">
        {planes.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setActiveId(p.id)}
            className={`px-2 py-0.5 text-[10px] uppercase tracking-wider rounded ${
              (active?.id ?? '') === p.id
                ? 'bg-white/20 text-white'
                : 'text-white/60 hover:text-white hover:bg-white/10'
            }`}
            title={`${p.label ?? p.id} · viewing ${p.viewDirection}`}
          >
            {p.label ?? p.id.slice(0, 4)}
          </button>
        ))}
      </div>

      {label && (
        <div className="absolute top-2 right-2 z-10 text-[10px] uppercase tracking-wider text-white/70">
          {label}
        </div>
      )}

      {view && (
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
            <directionalLight position={[view.cameraPos[0] + 2, view.cameraPos[1] + 4, view.cameraPos[2] + 2]} intensity={0.6} />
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
              {sectionG && active && room && (
                <CutHatchLayer plane={active} g={sectionG} walls={room.walls} />
              )}
            </Suspense>
            {import.meta.env.VITE_QA_INSPECTOR === '1' ? <QaSceneProbe canvasId="section" /> : null}
          </Canvas>

          {/* Cut-symbol inset (mini plan showing the active cut line) */}
          {active && room && <CutSymbolInset plane={active} room={room} />}

          {/* Footer HUD: cut stats */}
          <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-3 flex items-center gap-3 rounded-md border border-white/15 bg-black/60 px-2.5 py-1 text-[10px] font-mono text-white/85">
            <span>↔ {Math.round((active?.start ? Math.hypot(active.end.x - active.start.x, active.end.y - active.start.y) : 0))} mm</span>
            <span className="text-white/40">·</span>
            <span>↕ {Math.round(roomHeightMm)} mm</span>
            <span className="text-white/40">·</span>
            <span>{view.crossings} crossings</span>
            <span className="text-white/40">·</span>
            <span className="uppercase tracking-wider text-white/55">→ {active?.viewDirection}</span>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Renders a hatched red slab at every wall / module crossing on the cut
 * line, so the section reads like a traditional hatched-section drawing.
 * Each slab faces the camera (its long axis aligns with the cut direction)
 * and spans the cross-section's bottom→top range.
 */
function CutHatchLayer({
  plane,
  g,
  walls,
}: {
  plane: SectionPlane;
  g: SectionGeometry;
  walls: Wall[];
}) {
  const dx = plane.end.x - plane.start.x;
  const dy = plane.end.y - plane.start.y;
  const len = Math.hypot(dx, dy) || 1;
  const yaw = -Math.atan2(dy / len, dx / len);
  const wallMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: hatchTexture('diagonal'),
        color: '#ef4444',
        roughness: 0.9,
        metalness: 0,
        transparent: true,
        opacity: 0.85,
      }),
    []
  );
  const moduleMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        roughness: 0.7,
        metalness: 0,
        transparent: true,
        opacity: 0.7,
      }),
    []
  );
  // Per-layer materials cached by hatch slug.
  const layerMatCache = useMemo(() => new Map<string, THREE.MeshStandardMaterial>(), []);
  const wallById = useMemo(() => {
    const m = new Map<string, Wall>();
    for (const w of walls) m.set(w.id, w);
    return m;
  }, [walls]);
  return (
    <group rotation={[0, yaw, 0]}>
      <group rotation={[0, -yaw, 0]}>
        {g.wallSegments.map((s, i) => {
          const h = (s.top - s.bottom) * M;
          const yc = ((s.top + s.bottom) / 2) * M;
          const wall = wallById.get(s.wallId);
          // Multi-layer wall: emit one slab per layer, stacked across the
          // wall thickness. Layer 0 sits on the negative-x edge, last layer
          // on the positive-x edge of the cut slab.
          if (wall?.layers && wall.layers.length > 0) {
            const totalT = wall.layers.reduce((acc, l) => acc + l.thickness, 0);
            let cursor = -totalT / 2;
            return wall.layers.map((layer, li) => {
              const slug = layer.hatch ?? 'concrete';
              let m = layerMatCache.get(slug);
              if (!m) {
                m = new THREE.MeshStandardMaterial({
                  map: hatchTexture(slug),
                  color: '#ffffff',
                  roughness: 0.9,
                  metalness: 0,
                  transparent: true,
                  opacity: 0.95,
                });
                layerMatCache.set(slug, m);
              }
              const offset = cursor + layer.thickness / 2;
              cursor += layer.thickness;
              return (
                <mesh
                  key={`w-${i}-l-${li}`}
                  position={[s.at.x * M + offset * M, yc, s.at.y * M]}
                  rotation={[0, yaw, 0]}
                  material={m}
                >
                  <boxGeometry args={[layer.thickness * M, h, 0.005]} />
                </mesh>
              );
            });
          }
          return (
            <mesh
              key={`w-${i}`}
              position={[s.at.x * M, yc, s.at.y * M]}
              rotation={[0, yaw, 0]}
              material={wallMat}
            >
              <boxGeometry args={[s.thickness * M, h, 0.005]} />
            </mesh>
          );
        })}
        {g.moduleSegments.map((s, i) => {
          const h = (s.top - s.bottom) * M;
          const yc = ((s.top + s.bottom) / 2) * M;
          return (
            <mesh
              key={`m-${i}`}
              position={[s.at.x * M, yc, s.at.y * M]}
              rotation={[0, yaw, 0]}
              material={moduleMat}
            >
              <boxGeometry args={[s.thicknessAlongCut * M, h, 0.005]} />
            </mesh>
          );
        })}
      </group>
    </group>
  );
}

const _hatchCache = new Map<string, THREE.CanvasTexture>();
function hatchTexture(slug: string = 'diagonal'): THREE.CanvasTexture {
  const cached = _hatchCache.get(slug);
  if (cached) return cached;
  const pattern = getHatchPattern(slug);
  const c = rasteriseHatch(pattern, 64) as HTMLCanvasElement | null;
  if (!c) {
    // Should not happen in browser, but fall back to a 1x1 white tile.
    const fallback = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    fallback.needsUpdate = true;
    return fallback as unknown as THREE.CanvasTexture;
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  _hatchCache.set(slug, tex);
  return tex;
}

/**
 * Top-right inset showing the active cut on a tiny scale plan of the room.
 * Pure SVG so we don't need to mount another Konva stage.
 */
function CutSymbolInset({
  plane,
  room,
}: {
  plane: SectionPlane;
  room: NonNullable<ReturnType<typeof useDesignStore.getState>['state']['rooms'][number]>;
}) {
  const poly = roomPolygon(room);
  if (poly.length < 3) return null;
  const xs = poly.map((p) => p.x).concat([plane.start.x, plane.end.x]);
  const ys = poly.map((p) => p.y).concat([plane.start.y, plane.end.y]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const maxX = Math.max(...xs);
  const maxY = Math.max(...ys);
  const w = maxX - minX || 1;
  const h = maxY - minY || 1;
  const PAD = 8;
  const SIZE = 120;
  const scale = Math.min((SIZE - PAD * 2) / w, (SIZE - PAD * 2) / h);
  const proj = (p: { x: number; y: number }) => ({
    x: PAD + (p.x - minX) * scale,
    y: PAD + (p.y - minY) * scale,
  });
  const polyPts = poly.map(proj);
  const a = proj(plane.start);
  const b = proj(plane.end);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const sign = plane.viewDirection === 'left' ? -1 : 1;
  const nx = (dy / len) * sign;
  const ny = (-dx / len) * sign;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const arrow = { x: mid.x + nx * 14, y: mid.y + ny * 14 };
  return (
    <div className="pointer-events-none absolute bottom-12 right-2 z-10 rounded-md border border-white/15 bg-black/55 backdrop-blur-sm p-1">
      <svg width={SIZE} height={SIZE} className="block">
        <polygon
          points={polyPts.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="rgba(148,163,184,0.18)"
          stroke="rgba(148,163,184,0.55)"
          strokeWidth={1}
        />
        <line
          x1={a.x}
          y1={a.y}
          x2={b.x}
          y2={b.y}
          stroke="#22d3ee"
          strokeWidth={2}
          strokeDasharray="4 2"
        />
        <circle cx={a.x} cy={a.y} r={2.5} fill="#22d3ee" />
        <circle cx={b.x} cy={b.y} r={2.5} fill="#22d3ee" />
        <line x1={mid.x} y1={mid.y} x2={arrow.x} y2={arrow.y} stroke="#22d3ee" strokeWidth={1.5} />
        <circle cx={arrow.x} cy={arrow.y} r={2} fill="#22d3ee" />
      </svg>
      <div className="text-[9px] uppercase tracking-wider text-white/60 text-center pt-0.5">
        {plane.label ?? 'Section'}
      </div>
    </div>
  );
}
