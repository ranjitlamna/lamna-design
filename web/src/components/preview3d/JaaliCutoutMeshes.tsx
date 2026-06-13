import { useMemo } from 'react';
import * as THREE from 'three';
import type { Module, Space } from '@lamna/types';
import { moduleJaaliHoles } from '../../lib/jaaliGlyphs';

const M = 0.001;

function mat(color: string, opts?: { roughness?: number; metalness?: number }) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts?.roughness ?? 0.7,
    metalness: opts?.metalness ?? 0,
    side: THREE.DoubleSide,
  });
}

/**
 * Visible back-panel cutouts for jaali / fretwork — elevation + 3D.
 * Uses production `holesMm` so glyphs match cutlist / nesting data.
 */
export function JaaliCutoutMeshes({
  mod,
  room,
  w,
  h,
  d,
  toeH,
}: {
  mod: Module;
  room: Space;
  w: number;
  h: number;
  d: number;
  toeH: number;
}) {
  const holes = useMemo(() => moduleJaaliHoles(mod, room), [mod, room]);
  const cutMaterial = useMemo(() => mat('#0c4a6e', { roughness: 0.85 }), []);

  if (!holes.length) return null;

  const t = (mod.thick || 18) * M;

  return (
    <group>
      {holes.map((hole, i) => {
        let u0 = Infinity;
        let u1 = -Infinity;
        let v0 = Infinity;
        let v1 = -Infinity;
        for (const [u, v] of hole) {
          u0 = Math.min(u0, u);
          u1 = Math.max(u1, u);
          v0 = Math.min(v0, v);
          v1 = Math.max(v1, v);
        }
        if (!Number.isFinite(u0)) return null;
        const hu = (u1 - u0) * M;
        const hv = (v1 - v0) * M;
        const cx = -w / 2 + ((u0 + u1) / 2) * M;
        const cy = -h / 2 + toeH + ((v0 + v1) / 2) * M;
        const cz = -d / 2 - t * 0.15;
        return (
          <mesh
            key={`${mod.id}-jaali-${i}`}
            position={[cx, cy, cz]}
            material={cutMaterial}
            castShadow
            receiveShadow
            userData={{ jaaliHole: true, testId: `jaali-hole-elev-${mod.id}-${i}` }}
          >
            <boxGeometry args={[Math.max(hu, 0.008), Math.max(hv, 0.008), t * 1.2]} />
          </mesh>
        );
      })}
    </group>
  );
}
