import { useEffect, useState, type RefObject } from 'react';
import { Html, Line } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { Group, Mesh, Raycaster, Vector2, Vector3 } from 'three';

/** Measure the visible room meshes in world space, including rotated furniture. */
export function RoomTapeMeasure({ room }: { room: RefObject<Group | null> }) {
  const { gl, camera } = useThree();
  const [start, setStart] = useState<Vector3>();
  const [end, setEnd] = useState<Vector3>();
  const [hover, setHover] = useState<Vector3>();
  useEffect(() => {
    const canvas = gl.domElement;
    const ray = new Raycaster();
    const pick = (e: PointerEvent | MouseEvent) => {
      if (!room.current) return;
      const rect = canvas.getBoundingClientRect();
      const pointer = new Vector2((e.clientX - rect.left) * 2 / rect.width - 1, 1 - (e.clientY - rect.top) * 2 / rect.height);
      ray.setFromCamera(pointer, camera);
      const meshes: Mesh[] = [];
      room.current.traverseVisible(o => { if (o instanceof Mesh) meshes.push(o); });
      const hit = ray.intersectObjects(meshes, false)[0];
      if (!hit || !hit.face) return;
      const mesh = hit.object as Mesh;
      let point = hit.point;
      let closest = 10;
      for (const index of [hit.face.a, hit.face.b, hit.face.c]) {
        const vertex = mesh.localToWorld(mesh.getVertexPosition(index, new Vector3()));
        const screen = vertex.clone().project(camera);
        const pixels = Math.hypot((screen.x-pointer.x)*rect.width/2, (screen.y-pointer.y)*rect.height/2);
        if (pixels < closest) { point = vertex; closest = pixels; }
      }
      return point;
    };
    const move = (e: PointerEvent) => { if (!e.buttons) setHover(pick(e)); };
    const down = (e: PointerEvent) => { if (e.button === 0) e.stopImmediatePropagation(); };
    const click = (e: MouseEvent) => {
      if (e.button !== 0) return;
      e.stopImmediatePropagation();
      const point = pick(e);
      if (!point) return;
      if (!start || end) { setStart(point); setEnd(undefined); setHover(point); }
      else setEnd(point);
    };
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerdown', down, true);
    canvas.addEventListener('click', click, true);
    return () => {
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerdown', down, true);
      canvas.removeEventListener('click', click, true);
    };
  }, [gl, camera, room, start, end]);
  const tip = end ?? hover;
  return <>
    {hover && <mesh position={hover} renderOrder={10}><sphereGeometry args={[.012, 12, 8]} /><meshBasicMaterial color="#ffb000" depthTest={false} /></mesh>}
    {start && tip && <><Line points={[start, tip]} color="#ffb000" lineWidth={2} depthTest={false} renderOrder={10}/>
      <Html center position={start.clone().lerp(tip, .5)} style={{pointerEvents:'none'}}>
        <output data-testid="room-tape-distance" className="whitespace-nowrap rounded bg-slate-900 px-2 py-1 text-xs text-white">{Math.round(start.distanceTo(tip)*1000)} mm</output>
      </Html></>}
  </>;
}
