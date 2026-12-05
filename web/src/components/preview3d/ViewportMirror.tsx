import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import type { FurniturePart } from '@lamna/parametric';
import { chooseViewportMirrors, type MirrorCandidate } from '../../lib/viewportMirrorBudget';
import { useWorkspaceStore } from '../../stores/workspace.store';

type MirrorBudget = {
  panes: Map<string, MirrorCandidate>;
  reflectors: Set<Reflector>;
  active: string[];
  resolution: number;
};

const Mirrors = createContext<MirrorBudget | null>(null);
const empty: string[] = [];

export function ViewportMirrorBudget({ children }: { children: ReactNode }) {
  const quality = useWorkspaceStore(s => s.qualityFx);
  const bakeView = useWorkspaceStore(s => s.bakeView);
  const [active, setActive] = useState<string[]>(empty);
  const chosen = useRef(empty);
  const panes = useMemo(() => new Map<string, MirrorCandidate>(), []);
  const reflectors = useMemo(() => new Set<Reflector>(), []);
  const limit = bakeView || quality === 'low' ? 0 : quality === 'high' ? 2 : 1;
  const resolution = limit === 2 ? 512 : limit === 1 ? 384 : 0;
  useFrame(({ camera, gl }) => {
    const desired = limit && panes.size && !gl.xr.isPresenting ? chooseViewportMirrors(camera, panes.values(), limit) : empty;
    if (desired.length === chosen.current.length && desired.every((id, i) => id === chosen.current[i])) return;
    chosen.current = desired;
    setActive(desired);
  });
  const budget = useMemo(() => ({ panes, reflectors, active, resolution }), [panes, reflectors, active, resolution]);
  return <Mirrors.Provider value={budget}>{children}</Mirrors.Provider>;
}

export function ViewportMirrorPane({ id, part, children }: { id: string; part: FurniturePart; children: ReactNode }) {
  const mirror = useContext(Mirrors);
  const panes = mirror?.panes;
  const pane = useMemo((): MirrorCandidate => {
    const normal = new Vector3(Math.sin(part.yaw), 0, Math.cos(part.yaw));
    const origin = new Vector3(...part.center).multiplyScalar(.001)
      .addScaledVector(normal, (part.mesh?.positions[2] ?? 0) * part.size[2] * .001);
    return { id, normal, origin, width: part.size[0] * .001, height: part.size[1] * .001 };
  }, [id, part]);
  useEffect(() => {
    if (!panes) return;
    panes.set(id, pane);
    return () => { panes.delete(id); };
  }, [id, pane, panes]);
  if (!mirror?.resolution || !mirror.active.includes(id)) return children;
  return <MirrorReflection pane={pane} part={part} resolution={mirror.resolution} reflectors={mirror.reflectors} />;
}

function MirrorReflection({ pane, part, resolution, reflectors }: {
  pane: MirrorCandidate; part: FurniturePart; resolution: number; reflectors: Set<Reflector>;
}) {
  const camera = useThree(state => state.camera);
  const reflector = useMemo(() => {
    const { positions, indices } = part.mesh!;
    const geometry = new BufferGeometry();
    const front = positions.map((p, i) => i % 3 === 0 ? p * pane.width : i % 3 === 1 ? p * pane.height : 0);
    geometry.setAttribute('position', new Float32BufferAttribute(front, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const object = new Reflector(geometry, { color: new Color(.5, .5, .5),
      textureWidth: resolution, textureHeight: resolution, multisample: 0, clipBias: .003 });
    object.name = 'Catalogue mirror reflection';
    object.position.copy(pane.origin);
    object.rotation.y = part.yaw;
    const capture = object.onBeforeRender;
    object.onBeforeRender = function(renderer, scene, renderCamera, ...rest) {
      if (renderCamera !== camera || scene.overrideMaterial || renderer.xr.isPresenting) return;
      // Only a single reflection bounce in preview. Don't show stale captures in other panes.
      const hidden = [...reflectors].filter(peer => peer !== object && peer.visible);
      for (const peer of hidden) peer.visible = false;
      try { capture.call(object, renderer, scene, renderCamera, ...rest); }
      finally { for (const peer of hidden) peer.visible = true; }
    };
    return object;
  }, [camera, part, pane, resolution, reflectors]);
  useEffect(() => {
    reflectors.add(reflector);
    return () => {
      reflectors.delete(reflector);
      reflector.geometry.dispose();
      reflector.dispose();
    };
  }, [reflector, reflectors]);
  return <primitive object={reflector} dispose={null} />;
}
