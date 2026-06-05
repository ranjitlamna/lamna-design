import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  XMarkIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PencilSquareIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import type { DesignTour, DesignTourStop } from '@lamna/types';

type Hotspot = NonNullable<DesignTourStop['hotspots']>[number];

interface ActiveStopInfo {
  id: string;
  name: string;
  narration?: string;
}

interface Props {
  tour: DesignTour;
  onClose: () => void;
  /**
   * If supplied, the player gains an "Edit hotspots" toggle. The
   * callback receives the next version of `stops` (same shape as
   * `tour.stops`) whenever a hotspot is added, dragged or removed.
   */
  onEditStops?: (nextStops: DesignTourStop[]) => void;
  /** Share shell can sync title / narration with the active stop (BI-V1). */
  onActiveStopChange?: (info: ActiveStopInfo) => void;
  /** Hides the built-in play-mode narration card when the parent renders branding (e.g. share tour). */
  hideNarrationOverlay?: boolean;
}

/**
 * Fullscreen equirectangular panorama player. The active stop's pano is
 * mapped onto the inside of a sphere; hotspots are spheres projected
 * from yaw/pitch onto the same sphere. Click-to-navigate in play mode,
 * shift-click empty space to add / drag to reposition / DOM popover to
 * retarget or delete in edit mode.
 *
 * Auto-advance + keyboard navigation are unchanged. Edit mode disables
 * auto-advance so the designer doesn't get yanked away mid-drag.
 */
export function TourPlayer({
  tour,
  onClose,
  onEditStops,
  onActiveStopChange,
  hideNarrationOverlay,
}: Props) {
  const stops = tour.stops.filter((s) => s.panoUrl);
  const [stopIndex, setStopIndex] = useState(0);
  const [editMode, setEditMode] = useState(false);
  const [selectedHotspot, setSelectedHotspot] = useState<number | null>(null);
  const stop = stops[stopIndex];

  // Esc to exit, arrows to step.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedHotspot !== null) setSelectedHotspot(null);
        else onClose();
      } else if (e.key === 'ArrowRight' && !editMode) setStopIndex((i) => Math.min(stops.length - 1, i + 1));
      else if (e.key === 'ArrowLeft' && !editMode) setStopIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stops.length, onClose, editMode, selectedHotspot]);

  // Auto-advance — skipped while editing.
  useEffect(() => {
    if (editMode) return;
    const sec = tour.autoAdvanceSec ?? 0;
    if (sec <= 0) return;
    const t = setTimeout(() => {
      setStopIndex((i) => (i + 1) % stops.length);
    }, sec * 1000);
    return () => clearTimeout(t);
  }, [stopIndex, tour.autoAdvanceSec, stops.length, editMode]);

  // Reset hotspot selection when changing stops.
  useEffect(() => setSelectedHotspot(null), [stopIndex]);

  useEffect(() => {
    if (!onActiveStopChange || !stop) return;
    onActiveStopChange({ id: stop.id, name: stop.name, narration: stop.narration });
  }, [stop, onActiveStopChange, stopIndex]);

  const goToStop = (id: string) => {
    const idx = stops.findIndex((s) => s.id === id);
    if (idx >= 0) setStopIndex(idx);
  };

  const writeStop = (next: DesignTourStop) => {
    if (!onEditStops) return;
    const allIdx = tour.stops.findIndex((s) => s.id === next.id);
    if (allIdx < 0) return;
    const copy = tour.stops.slice();
    copy[allIdx] = next;
    onEditStops(copy);
  };

  const addHotspotAt = (yawDeg: number, pitchDeg: number) => {
    if (!stop) return;
    const nextStop = stops[stopIndex + 1] ?? stops[0];
    if (!nextStop) return;
    const list = stop.hotspots ?? [];
    if (list.length >= 20) return;
    const next: DesignTourStop = {
      ...stop,
      hotspots: [
        ...list,
        {
          targetId: nextStop.id,
          yawDeg: clamp(yawDeg, -180, 180),
          pitchDeg: clamp(pitchDeg, -90, 90),
          label: `Go to ${nextStop.name}`,
        },
      ],
    };
    writeStop(next);
    setSelectedHotspot(list.length);
  };

  const moveHotspot = (idx: number, yawDeg: number, pitchDeg: number) => {
    if (!stop) return;
    const list = (stop.hotspots ?? []).slice();
    const h = list[idx];
    if (!h) return;
    list[idx] = { ...h, yawDeg: clamp(yawDeg, -180, 180), pitchDeg: clamp(pitchDeg, -90, 90) };
    writeStop({ ...stop, hotspots: list });
  };

  const patchHotspot = (idx: number, patch: Partial<Hotspot>) => {
    if (!stop) return;
    const list = (stop.hotspots ?? []).slice();
    const h = list[idx];
    if (!h) return;
    list[idx] = { ...h, ...patch };
    writeStop({ ...stop, hotspots: list });
  };

  const deleteHotspot = (idx: number) => {
    if (!stop) return;
    const list = (stop.hotspots ?? []).slice();
    list.splice(idx, 1);
    writeStop({ ...stop, hotspots: list });
    setSelectedHotspot(null);
  };

  if (!stop) {
    return (
      <div className="fixed inset-0 z-[200] grid place-items-center bg-black/90 text-white">
        <div className="text-center space-y-2">
          <p>No baked panoramas in this tour.</p>
          <button onClick={onClose} className="rounded border border-white/40 px-3 py-1 text-sm">
            Close
          </button>
        </div>
      </div>
    );
  }

  const selected = selectedHotspot !== null ? stop.hotspots?.[selectedHotspot] : undefined;

  return (
    <div className="fixed inset-0 z-[200] bg-black">
      <Canvas camera={{ position: [0, 0, 0.01], fov: 80 }} gl={{ preserveDrawingBuffer: false }}>
        <PanoSphere
          stop={stop}
          editMode={editMode}
          selectedHotspot={selectedHotspot}
          onHotspotClick={(idx) => {
            if (editMode) setSelectedHotspot(idx);
            else if (stop.hotspots?.[idx]) goToStop(stop.hotspots[idx]!.targetId);
          }}
          onHotspotDrag={moveHotspot}
          onAddHotspot={addHotspotAt}
        />
      </Canvas>

      {/* Per-stop title + narration (play mode) */}
      {!editMode && !hideNarrationOverlay && (stop.narration || stop.name) && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 max-w-lg w-[min(100%,32rem)] px-3 pointer-events-none z-[201]">
          <div className="bg-black/70 backdrop-blur-sm rounded-md px-3 py-2 text-center text-white text-sm leading-snug border border-white/10">
            <div className="font-semibold">{stop.name}</div>
            {stop.narration ? <p className="text-xs opacity-90 mt-0.5">{stop.narration}</p> : null}
          </div>
        </div>
      )}

      {/* Top bar */}
      <div className="absolute top-0 inset-x-0 flex items-center justify-between p-3 text-white pointer-events-none">
        <div className="pointer-events-auto bg-black/60 rounded px-3 py-1 text-xs">
          <div className="font-semibold">{tour.name}</div>
          <div className="opacity-80">
            Stop {stopIndex + 1} / {stops.length} · {stop.name}
          </div>
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          {onEditStops && (
            <button
              onClick={() => setEditMode((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs ${
                editMode ? 'bg-amber-500 text-black hover:bg-amber-400' : 'bg-black/60 hover:bg-black/80 text-white'
              }`}
              title="Toggle hotspot edit mode (shift-click sphere to add)"
            >
              <PencilSquareIcon className="size-4" />
              {editMode ? 'Editing hotspots' : 'Edit hotspots'}
            </button>
          )}
          <button
            onClick={onClose}
            className="rounded-full bg-black/60 p-2 hover:bg-black/80 text-white"
            aria-label="Close tour"
          >
            <XMarkIcon className="size-5" />
          </button>
        </div>
      </div>

      {/* Edit instructions */}
      {editMode && !selected && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 pointer-events-none">
          <div className="bg-amber-500/90 text-black text-xs rounded px-3 py-1.5 shadow">
            Shift-click empty pano to add a hotspot. Drag a hotspot to move it. Click to edit.
          </div>
        </div>
      )}

      {/* Hotspot inspector popover */}
      {editMode && selected && selectedHotspot !== null && (
        <div className="absolute top-16 right-3 w-72 bg-white text-slate-900 rounded-lg shadow-xl p-3 text-xs space-y-2 pointer-events-auto">
          <div className="flex items-center justify-between">
            <div className="font-semibold">Hotspot {selectedHotspot + 1}</div>
            <button
              onClick={() => deleteHotspot(selectedHotspot)}
              className="rounded p-1 text-red-600 hover:bg-red-500/10"
              title="Delete hotspot"
            >
              <TrashIcon className="size-4" />
            </button>
          </div>
          <label className="block">
            <span className="block text-[10px] uppercase tracking-wider text-slate-500 mb-0.5">Label</span>
            <input
              value={selected.label ?? ''}
              onChange={(e) => patchHotspot(selectedHotspot, { label: e.target.value })}
              className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
              maxLength={80}
            />
          </label>
          <label className="block">
            <span className="block text-[10px] uppercase tracking-wider text-slate-500 mb-0.5">Target stop</span>
            <select
              value={selected.targetId}
              onChange={(e) => patchHotspot(selectedHotspot, { targetId: e.target.value })}
              className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
            >
              {stops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="block text-[10px] uppercase tracking-wider text-slate-500 mb-0.5">Yaw°</span>
              <input
                type="number"
                value={Math.round(selected.yawDeg)}
                onChange={(e) => patchHotspot(selectedHotspot, { yawDeg: clamp(Number(e.target.value) || 0, -180, 180) })}
                className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
              />
            </label>
            <label className="block">
              <span className="block text-[10px] uppercase tracking-wider text-slate-500 mb-0.5">Pitch°</span>
              <input
                type="number"
                value={Math.round(selected.pitchDeg)}
                onChange={(e) => patchHotspot(selectedHotspot, { pitchDeg: clamp(Number(e.target.value) || 0, -90, 90) })}
                className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
              />
            </label>
          </div>
        </div>
      )}

      {/* Bottom controls */}
      <div className="absolute bottom-0 inset-x-0 p-3 flex items-center justify-center gap-2 pointer-events-none">
        <button
          disabled={stopIndex === 0}
          onClick={() => setStopIndex((i) => Math.max(0, i - 1))}
          className="pointer-events-auto rounded-full bg-black/60 p-2 text-white disabled:opacity-30 hover:bg-black/80"
          aria-label="Previous stop"
        >
          <ChevronLeftIcon className="size-5" />
        </button>
        <button
          disabled={stopIndex === stops.length - 1}
          onClick={() => setStopIndex((i) => Math.min(stops.length - 1, i + 1))}
          className="pointer-events-auto rounded-full bg-black/60 p-2 text-white disabled:opacity-30 hover:bg-black/80"
          aria-label="Next stop"
        >
          <ChevronRightIcon className="size-5" />
        </button>
      </div>
    </div>
  );
}

function PanoSphere({
  stop,
  editMode,
  selectedHotspot,
  onHotspotClick,
  onHotspotDrag,
  onAddHotspot,
}: {
  stop: DesignTourStop;
  editMode: boolean;
  selectedHotspot: number | null;
  onHotspotClick: (idx: number) => void;
  onHotspotDrag: (idx: number, yawDeg: number, pitchDeg: number) => void;
  onAddHotspot: (yawDeg: number, pitchDeg: number) => void;
}) {
  const { camera, gl, scene } = useThree();
  const sphereRef = useRef<THREE.Mesh>(null);
  const orientation = useRef({ lon: stop.initialYawDeg ?? 0, lat: stop.initialPitchDeg ?? 0 });
  const dragRef = useRef<
    | { kind: 'pan'; x: number; y: number; lon: number; lat: number }
    | { kind: 'hotspot'; idx: number; downX: number; downY: number; moved: boolean }
    | null
  >(null);

  useEffect(() => {
    orientation.current.lon = stop.initialYawDeg ?? 0;
    orientation.current.lat = stop.initialPitchDeg ?? 0;
  }, [stop.id, stop.initialYawDeg, stop.initialPitchDeg]);

  const texture = useMemo(() => {
    if (!stop.panoUrl) return null;
    const loader = new THREE.TextureLoader();
    const tex = loader.load(stop.panoUrl);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.mapping = THREE.EquirectangularReflectionMapping;
    return tex;
  }, [stop.panoUrl]);

  // Raycast helpers — shared between shift-click "add" and drag-to-move.
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const ndc = useMemo(() => new THREE.Vector2(), []);

  const intersectSphere = useCallback(
    (e: PointerEvent): { yawDeg: number; pitchDeg: number } | null => {
      const rect = gl.domElement.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      if (!sphereRef.current) return null;
      const hits = raycaster.intersectObject(sphereRef.current);
      const hit = hits[0];
      if (!hit) return null;
      const p = hit.point;
      // Inverse of the spherical formula used by Hotspot:
      //   x = r sin(phi) cos(theta)
      //   y = r cos(phi)
      //   z = r sin(phi) sin(theta)
      // → pitch = 90 - phi(deg), yaw = theta(deg)
      const r = p.length();
      const phi = Math.acos(THREE.MathUtils.clamp(p.y / r, -1, 1));
      const theta = Math.atan2(p.z, p.x);
      return {
        yawDeg: THREE.MathUtils.radToDeg(theta),
        pitchDeg: 90 - THREE.MathUtils.radToDeg(phi),
      };
    },
    [camera, gl, ndc, raycaster]
  );

  // Pointer interactions.
  useEffect(() => {
    const canvas = gl.domElement;

    const pickHotspotIdx = (e: PointerEvent): number | null => {
      const rect = canvas.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const targets = scene.children
        .filter((o) => o.userData?.isHotspot)
        .flatMap((o) => o);
      const hits = raycaster.intersectObjects(targets, false);
      const hit = hits[0];
      if (!hit) return null;
      const idx = hit.object.userData?.hotspotIdx;
      return typeof idx === 'number' ? idx : null;
    };

    const onDown = (e: PointerEvent) => {
      const hsIdx = pickHotspotIdx(e);
      if (hsIdx !== null && editMode) {
        dragRef.current = { kind: 'hotspot', idx: hsIdx, downX: e.clientX, downY: e.clientY, moved: false };
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      if (hsIdx !== null && !editMode) {
        // Click navigation handled on pointerup.
        dragRef.current = { kind: 'hotspot', idx: hsIdx, downX: e.clientX, downY: e.clientY, moved: false };
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      // Empty pano: shift-click to add (edit mode); otherwise pan.
      if (editMode && e.shiftKey) {
        const hit = intersectSphere(e);
        if (hit) onAddHotspot(hit.yawDeg, hit.pitchDeg);
        return;
      }
      dragRef.current = {
        kind: 'pan',
        x: e.clientX,
        y: e.clientY,
        lon: orientation.current.lon,
        lat: orientation.current.lat,
      };
      canvas.setPointerCapture(e.pointerId);
    };

    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      if (d.kind === 'pan') {
        orientation.current.lon = d.lon - (e.clientX - d.x) * 0.2;
        orientation.current.lat = Math.max(-89, Math.min(89, d.lat + (e.clientY - d.y) * 0.2));
      } else {
        const dist = Math.hypot(e.clientX - d.downX, e.clientY - d.downY);
        if (dist > 4) d.moved = true;
        if (editMode && d.moved) {
          const hit = intersectSphere(e);
          if (hit) onHotspotDrag(d.idx, hit.yawDeg, hit.pitchDeg);
        }
      }
    };

    const onUp = (e: PointerEvent) => {
      const d = dragRef.current;
      dragRef.current = null;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      if (d?.kind === 'hotspot' && !d.moved) onHotspotClick(d.idx);
    };

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointerleave', onUp);
    return () => {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointerleave', onUp);
    };
  }, [
    gl,
    camera,
    scene,
    editMode,
    onAddHotspot,
    onHotspotClick,
    onHotspotDrag,
    raycaster,
    ndc,
    intersectSphere,
  ]);

  // Per-frame: aim camera.
  useEffect(() => {
    let raf: number;
    const tick = () => {
      const phi = THREE.MathUtils.degToRad(90 - orientation.current.lat);
      const theta = THREE.MathUtils.degToRad(orientation.current.lon);
      const target = new THREE.Vector3(
        500 * Math.sin(phi) * Math.cos(theta),
        500 * Math.cos(phi),
        500 * Math.sin(phi) * Math.sin(theta)
      );
      camera.lookAt(target);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [camera]);

  return (
    <>
      <mesh ref={sphereRef} scale={[-1, 1, 1]}>
        <sphereGeometry args={[500, 60, 40]} />
        {texture ? (
          <meshBasicMaterial map={texture} side={THREE.BackSide} />
        ) : (
          <meshBasicMaterial color="#222" side={THREE.BackSide} />
        )}
      </mesh>
      {(stop.hotspots ?? []).map((h, i) => (
        <HotspotMesh
          key={`${stop.id}-${i}`}
          idx={i}
          yawDeg={h.yawDeg}
          pitchDeg={h.pitchDeg}
          selected={selectedHotspot === i}
          editMode={editMode}
        />
      ))}
    </>
  );
}

function HotspotMesh({
  idx,
  yawDeg,
  pitchDeg,
  selected,
  editMode,
}: {
  idx: number;
  yawDeg: number;
  pitchDeg: number;
  selected: boolean;
  editMode: boolean;
}) {
  const phi = THREE.MathUtils.degToRad(90 - pitchDeg);
  const theta = THREE.MathUtils.degToRad(yawDeg);
  const r = 50;
  const pos: [number, number, number] = [
    r * Math.sin(phi) * Math.cos(theta),
    r * Math.cos(phi),
    r * Math.sin(phi) * Math.sin(theta),
  ];
  const color = selected ? '#f59e0b' : editMode ? '#10b981' : '#3b82f6';
  return (
    <mesh
      position={pos}
      userData={{ isHotspot: true, hotspotIdx: idx }}
      onPointerOver={() => (document.body.style.cursor = 'pointer')}
      onPointerOut={() => (document.body.style.cursor = 'default')}
    >
      <sphereGeometry args={[2.4, 16, 16]} />
      <meshBasicMaterial color={color} transparent opacity={0.92} />
    </mesh>
  );
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
