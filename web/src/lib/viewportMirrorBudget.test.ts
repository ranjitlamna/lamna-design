import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { chooseViewportMirrors, type MirrorCandidate } from './viewportMirrorBudget';

const candidate = (id: string, x: number, z: number, facing = 1): MirrorCandidate => ({ id,
  origin: new Vector3(x, 0, z), normal: new Vector3(0, 0, facing), width: .9, height: 1.2,
});

it('picks the largest visible facing reflections within the room budget', () => {
  const camera = new PerspectiveCamera(55, 1.6, .05, 70);
  camera.position.set(0, 0, 4);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const panes = [candidate('outside', 40, 0), candidate('backwards', 0, 2, -1),
    candidate('distant', .55, -1), candidate('centre', 0, 1), candidate('middle', .2, 0)];
  expect(chooseViewportMirrors(camera, panes, 0)).toEqual([]);
  expect(chooseViewportMirrors(camera, panes, 1)).toEqual(['centre']);
  expect(chooseViewportMirrors(camera, panes, 2)).toEqual(['centre', 'middle']);
});
