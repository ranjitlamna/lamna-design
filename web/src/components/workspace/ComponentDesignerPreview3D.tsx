import { useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { panelsOf } from '@lamna/parametric';
import type { Module } from '@lamna/types';

function PanelMesh({
  solid,
  selected,
  onSelect,
}: {
  solid: ReturnType<typeof panelsOf>[number];
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const [sx, sy, sz] = solid.boxSize;
  return (
    <mesh
      position={solid.origin}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(solid.id);
      }}
    >
      <boxGeometry args={[Math.max(sx, 1), Math.max(sy, 1), Math.max(sz, 1)]} />
      <meshStandardMaterial
        color={selected ? '#f59e0b' : '#cbd5e1'}
        roughness={0.55}
        metalness={0.05}
      />
    </mesh>
  );
}

export function ComponentDesignerPreview3D({
  module,
  selectedSolidId,
  onSelectSolid,
}: {
  module: Module;
  selectedSolidId: string | null;
  onSelectSolid: (id: string) => void;
}) {
  const solids = useMemo(() => panelsOf(module), [module]);
  const span = Math.max(module.width, module.height, module.depth, 400);
  const cam = span * 1.35;

  return (
    <div
      className="h-[180px] w-full overflow-hidden rounded-md border border-[color:var(--border)] bg-[color:var(--muted)]"
      data-testid="cd-preview-3d"
      data-selected-solid={selectedSolidId ?? ''}
    >
      <Canvas
        camera={{ position: [cam * 0.7, cam * 0.55, cam], fov: 40 }}
        onPointerMissed={() => onSelectSolid('')}
      >
        <ambientLight intensity={0.75} />
        <directionalLight position={[span, span, span]} intensity={0.85} />
        <group>
          {solids.map((s) => (
            <PanelMesh
              key={s.id}
              solid={s}
              selected={s.id === selectedSolidId}
              onSelect={onSelectSolid}
            />
          ))}
        </group>
        <OrbitControls enablePan={false} makeDefault />
      </Canvas>
    </div>
  );
}
