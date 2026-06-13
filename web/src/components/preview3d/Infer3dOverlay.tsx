import { useMemo } from 'react';
import { Html, Line } from '@react-three/drei';
import type { Infer3dResult } from '@lamna/parametric';
import { inferKindColor, inferKindLabel } from '../../lib/sketchInference';

const M = 0.001;

/** SketchUp-style inference marker + dashed guide in the 3D viewport. */
export function Infer3dOverlay({ result }: { result: Infer3dResult | null }) {
  const overlay = useMemo(() => {
    if (!result || result.kind === 'free') return null;
    const color = inferKindColor(result.kind);
    const label = inferKindLabel(result.kind);
    const markerM = { x: result.point.x * M, y: result.point.y * M, z: result.point.z * M };
    const guide =
      result.guide &&
      (result.kind === 'parallel' ||
        result.kind === 'perpendicular' ||
        result.kind === 'intersection' ||
        result.kind.startsWith('axis'))
        ? [
            { x: result.guide.a.x * M, y: result.guide.a.y * M, z: result.guide.a.z * M },
            { x: result.guide.b.x * M, y: result.guide.b.y * M, z: result.guide.b.z * M },
          ]
        : null;
    const guide2 =
      result.guide2 && result.kind === 'intersection'
        ? [
            { x: result.guide2.a.x * M, y: result.guide2.a.y * M, z: result.guide2.a.z * M },
            { x: result.guide2.b.x * M, y: result.guide2.b.y * M, z: result.guide2.b.z * M },
          ]
        : null;
    return { color, label, markerM, guide, guide2 };
  }, [result]);

  if (!overlay) return null;

  return (
    <group>
      {overlay.guide && (
        <Line
          points={overlay.guide.map((p) => [p.x, p.y, p.z] as [number, number, number])}
          color={overlay.color}
          lineWidth={1}
          dashed
          dashScale={50}
        />
      )}
      {overlay.guide2 && (
        <Line
          points={overlay.guide2.map((p) => [p.x, p.y, p.z] as [number, number, number])}
          color={overlay.color}
          lineWidth={1}
          dashed
          dashScale={50}
        />
      )}
      <mesh position={[overlay.markerM.x, overlay.markerM.y, overlay.markerM.z]} renderOrder={999}>
        <sphereGeometry args={[0.012, 12, 12]} />
        <meshBasicMaterial color={overlay.color} depthTest={false} toneMapped={false} />
      </mesh>
      <Html
        position={[overlay.markerM.x, overlay.markerM.y, overlay.markerM.z]}
        center
        distanceFactor={3}
        zIndexRange={[100, 0]}
      >
        <div
          style={{
            transform: 'translate(14px, -14px)',
            whiteSpace: 'nowrap',
            fontSize: 11,
            fontWeight: 600,
            color: '#fff',
            background: overlay.color,
            padding: '1px 5px',
            borderRadius: 4,
            pointerEvents: 'none',
          }}
        >
          {overlay.label}
        </div>
      </Html>
    </group>
  );
}
