import { Group, Mesh, Scene, type Object3D } from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';

/** Align with server default `MAX_UPLOAD_MB` (see `server/src/config/env.ts`). */
export const CATALOG_MODEL_MAX_MB = 20;
export const CATALOG_MODEL_MAX_BYTES = CATALOG_MODEL_MAX_MB * 1024 * 1024;

/** Hard cap so conversion stays responsive in the browser. */
export const CATALOG_MODEL_MAX_TRIANGLES = 350_000;

export const CATALOG_MODEL_ACCEPT = '.glb,.gltf,.obj,.skp,.blend';

function assertFileSize(file: File): void {
  if (file.size <= 0) {
    throw new Error('Model file is empty.');
  }
  if (file.size > CATALOG_MODEL_MAX_BYTES) {
    throw new Error(`Model file is too large (max ${CATALOG_MODEL_MAX_MB} MB).`);
  }
}

export function isObjFileName(name: string): boolean {
  return name.toLowerCase().endsWith('.obj');
}

export function isGltfBinaryFileName(name: string): boolean {
  const n = name.toLowerCase();
  return n.endsWith('.glb') || n.endsWith('.gltf');
}

export function isSketchupOrBlendFileName(name: string): boolean {
  const n = name.toLowerCase();
  return n.endsWith('.skp') || n.endsWith('.blend');
}

function countTriangles(root: Scene | Group): number {
  let triangles = 0;
  root.traverse((obj) => {
    if (!(obj instanceof Mesh) || !obj.geometry) return;
    const g = obj.geometry;
    const idx = g.getIndex();
    if (idx) {
      triangles += idx.count / 3;
    } else {
      const pos = g.getAttribute('position');
      if (pos) triangles += pos.count / 3;
    }
  });
  return Math.floor(triangles);
}

function disposeObject(root: Scene | Group): void {
  root.traverse((obj) => {
    if (obj instanceof Mesh) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        m?.dispose?.();
      }
    }
  });
}

/**
 * Converts a Wavefront OBJ `File` to a binary GLB `File` in the browser.
 * Performs size and triangle-count checks before export.
 */
export async function convertObjFileToGlbFile(file: File): Promise<File> {
  assertFileSize(file);
  const text = await file.text();
  if (text.length > CATALOG_MODEL_MAX_BYTES) {
    throw new Error('OBJ text is unexpectedly large.');
  }
  const loader = new OBJLoader();
  const root = loader.parse(text);
  if (!root || root.children.length === 0) {
    throw new Error('OBJ contained no geometry.');
  }
  const scene = new Scene();
  scene.add(root);
  scene.updateMatrixWorld(true);
  const tri = countTriangles(scene);
  if (tri > CATALOG_MODEL_MAX_TRIANGLES) {
    disposeObject(scene);
    throw new Error(
      `Model has about ${tri.toLocaleString()} triangles (max ${CATALOG_MODEL_MAX_TRIANGLES.toLocaleString()}). Simplify in SketchUp or Blender, then retry.`
    );
  }
  try {
    const exporter = new GLTFExporter();
    const out = await exporter.parseAsync(scene as unknown as Object3D, { binary: true });
    if (!(out instanceof ArrayBuffer)) {
      throw new Error('Exporter did not return binary GLB data.');
    }
    const base = file.name.replace(/\.obj$/i, '') || 'model';
    return new File([out], `${base}.glb`, { type: 'model/gltf-binary' });
  } finally {
    disposeObject(scene);
  }
}

/**
 * Validates size, converts `.obj` → `.glb`, passes `.glb` / `.gltf` through.
 * @throws {Error} with a user-facing message when validation fails.
 */
export async function prepareCatalogModelFile(file: File): Promise<File> {
  assertFileSize(file);
  const name = file.name.toLowerCase();
  if (isObjFileName(name)) {
    return convertObjFileToGlbFile(file);
  }
  if (isSketchupOrBlendFileName(name)) {
    return file;
  }
  if (!isGltfBinaryFileName(name)) {
    throw new Error('Unsupported model format. Use .glb, .gltf, .obj, .skp, or .blend.');
  }
  return file;
}
