import * as THREE from 'three';
import type { Object3D } from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { colorForMaterialName, stockSurface } from '@lamna/parametric';
import type { DesignState } from '@lamna/types';
import { importMeshToBufferGeometry } from './meshPushPull';
import { designStateMeshBoxes } from './designStateMeshBoxes';

const M = 0.001;

/** TASK-USDZ — client GLB from parametric boxes (no bake). USDZ still bake-only. */
export async function designStateToGlbBlob(state: DesignState): Promise<Blob> {
  const scene = new THREE.Scene();
  const boxes = designStateMeshBoxes(state);
  for (const b of boxes) {
    const mesh = new THREE.Mesh(
      b.geometry ? importMeshToBufferGeometry(b.geometry) : new THREE.BoxGeometry(b.boxSize[0] * M, b.boxSize[1] * M, b.boxSize[2] * M),
      new THREE.MeshStandardMaterial({ name: b.material, color: colorForMaterialName(b.material), ...stockSurface(b.material) })
    );
    mesh.name = b.partName;
    mesh.userData.moduleId = b.moduleId;
    const yaw = (b.yawDeg * Math.PI) / 180;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const [ox, oy, oz] = b.origin;
    const wx = b.planCenter[0] + ox * c - oz * s;
    const wz = b.planCenter[1] + ox * s + oz * c;
    const wy = b.elevationMm + b.carcassCenterYMm + oy;
    mesh.position.set(wx * M, wy * M, wz * M);
    mesh.rotation.y = -yaw;
    scene.add(mesh);
  }
  const exporter = new GLTFExporter();
  const out = await exporter.parseAsync(scene as unknown as Object3D, { binary: true });
  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      const mat = obj.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat.dispose();
    }
  });
  if (!(out instanceof ArrayBuffer)) {
    throw new Error('GLB exporter did not return binary data');
  }
  return new Blob([out], { type: 'model/gltf-binary' });
}
