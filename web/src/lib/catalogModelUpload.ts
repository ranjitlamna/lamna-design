import { Group, Mesh, Scene, type Object3D } from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';

/** Align with server default `MAX_UPLOAD_MB` (see `server/src/config/env.ts`). */
export const CATALOG_MODEL_MAX_MB = 20;
export const CATALOG_MODEL_MAX_BYTES = CATALOG_MODEL_MAX_MB * 1024 * 1024;

/** Hard cap so conversion stays responsive in the browser. */
export const CATALOG_MODEL_MAX_TRIANGLES = 350_000;

export const CATALOG_MODEL_ACCEPT = '.glb,.gltf,.obj,.mtl,.fbx,.skp,.blend';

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
  return n.endsWith('.skp') || n.endsWith('.blend') || n.endsWith('.fbx');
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

export function isMtlFileName(name: string): boolean {
  return name.toLowerCase().endsWith('.mtl');
}

function mtllibName(objText: string): string | null {
  const m = objText.match(/^\s*mtllib\s+(\S+)/im);
  return m?.[1] ?? null;
}

/** Parse Wavefront MTL; used by the browser OBJ path (F2). */
export function parseMtlLibrary(mtlText: string): MTLLoader.MaterialCreator {
  const creator = new MTLLoader().parse(mtlText, '');
  creator.preload();
  return creator;
}

export function parseObjWithMaterials(objText: string, mtlByFileName: Record<string, string>): Group {
  const loader = new OBJLoader();
  const lib = mtllibName(objText);
  const mtlText =
    (lib ? mtlByFileName[lib] ?? mtlByFileName[lib.replace(/^.*[/\\]/, '')] : undefined) ??
    Object.values(mtlByFileName)[0];
  if (mtlText) {
    loader.setMaterials(parseMtlLibrary(mtlText));
  }
  return loader.parse(objText);
}

async function mtlMapFromFiles(files: File[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const f of files) {
    if (!isMtlFileName(f.name)) continue;
    const text = await f.text();
    out[f.name] = text;
    const base = f.name.replace(/^.*[/\\]/, '');
    out[base] = text;
  }
  return out;
}

/**
 * Converts a Wavefront OBJ `File` to a binary GLB `File` in the browser.
 * Performs size and triangle-count checks before export.
 * Sibling `.mtl` files supply Kd / map_Kd (F2).
 */
export async function convertObjFileToGlbFile(file: File, extras: File[] = []): Promise<File> {
  assertFileSize(file);
  const text = await file.text();
  if (text.length > CATALOG_MODEL_MAX_BYTES) {
    throw new Error('OBJ text is unexpectedly large.');
  }
  const mtlByName = await mtlMapFromFiles(extras);
  const root = parseObjWithMaterials(text, mtlByName);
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
export async function prepareCatalogModelFile(file: File, extras: File[] = []): Promise<File> {
  assertFileSize(file);
  const name = file.name.toLowerCase();
  if (isMtlFileName(name)) {
    throw new Error('Select the .obj as the main file; .mtl is a companion.');
  }
  if (isObjFileName(name)) {
    return convertObjFileToGlbFile(file, extras);
  }
  if (isSketchupOrBlendFileName(name)) {
    return file;
  }
  if (!isGltfBinaryFileName(name)) {
    throw new Error('Unsupported model format. Use .glb, .gltf, .obj, .fbx, .skp, or .blend.');
  }
  return file;
}
