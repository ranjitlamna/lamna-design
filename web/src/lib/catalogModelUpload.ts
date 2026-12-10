import { SUPPLIER_SUPPORT_COLUMNS, SUPPLIER_SUPPORT_ROWS } from '@lamna/types';
import { Box3, Group, LoadingManager, Mesh, MeshPhongMaterial, MeshStandardMaterial, Scene, Texture, Vector3, type Material, type Object3D } from 'three';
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
  const textures = new Set<Texture>();
  root.traverse((obj) => {
    if (obj instanceof Mesh) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m) for (const value of Object.values(m)) if (value instanceof Texture) textures.add(value);
        m?.dispose?.();
      }
    }
  });
  for (const texture of textures) {
    texture.dispose();
    if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) texture.image.close();
  }
}

/** Sample the highest mesh surface over the fitted model's plan footprint. */
export function furnitureSupportGrid(root: Group): string | undefined {
  const bounds = new Box3().setFromObject(root, true);
  const size = bounds.getSize(new Vector3());
  if (![size.x, size.y, size.z].every(value => Number.isFinite(value) && value > 0)) return;
  const columns = SUPPLIER_SUPPORT_COLUMNS, rows = SUPPLIER_SUPPORT_ROWS;
  const heights = new Uint16Array(columns * rows);
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  root.traverse(object => {
    if (!(object instanceof Mesh)) return;
    const vertices = object.geometry.getAttribute('position');
    if (!vertices) return;
    const indices = object.geometry.getIndex();
    const project = (vertex: Vector3, index: number) => {
      const i = indices ? indices.getX(index) : index;
      vertex.set(vertices.getX(i), vertices.getY(i), vertices.getZ(i)).applyMatrix4(object.matrixWorld);
      vertex.sub(bounds.min);
      vertex.x *= (columns - 1) / size.x;
      vertex.z *= (rows - 1) / size.z;
      vertex.y /= size.y;
    };
    for (let i = 0; i + 2 < (indices?.count ?? vertices.count); i += 3) {
      project(a, i);
      project(b, i + 1);
      project(c, i + 2);
      const left = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x) - 1e-7));
      const right = Math.min(columns - 1, Math.floor(Math.max(a.x, b.x, c.x) + 1e-7));
      const back = Math.max(0, Math.ceil(Math.min(a.z, b.z, c.z) - 1e-7));
      const front = Math.min(rows - 1, Math.floor(Math.max(a.z, b.z, c.z) + 1e-7));
      const bx = b.x - a.x, bz = b.z - a.z, cx = c.x - a.x, cz = c.z - a.z;
      const area = bx * cz - bz * cx;
      if (Math.abs(area) < 1e-10) continue;
      for (let z = back; z <= front; z++) for (let x = left; x <= right; x++) {
        const u = ((x - a.x) * cz - (z - a.z) * cx) / area;
        const v = (bx * (z - a.z) - bz * (x - a.x)) / area;
        if (u < -1e-7 || v < -1e-7 || u + v > 1 + 1e-7) continue;
        const y = (1 - u - v) * a.y + u * b.y + v * c.y;
        const value = Math.max(1, Math.min(65535, Math.round(y * 65535)));
        const offset = z * columns + x;
        heights[offset] = Math.max(heights[offset]!, value);
      }
    }
  });
  if (!heights.some(value => value > 0)) return;
  const bytes = new Uint8Array(2 * heights.length);
  const packed = new DataView(bytes.buffer);
  heights.forEach((value, index) => packed.setUint16(2 * index, value, true));
  return btoa(String.fromCharCode(...bytes));
}

export async function sampleCatalogSofa(file: File): Promise<string | undefined> {
  if (!file.name.toLowerCase().endsWith('.glb')) return;
  const manager = new LoadingManager();
  manager.setURLModifier(url => {
    if (url.startsWith('blob:') || url.startsWith('data:')) return url;
    throw new Error('Embed the textures and geometry in a single GLB before importing.');
  });
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  try {
    const model = await new GLTFLoader(manager).parseAsync(await file.arrayBuffer(), '');
    try {
      if (countTriangles(model.scene) > CATALOG_MODEL_MAX_TRIANGLES) return;
      return furnitureSupportGrid(model.scene);
    } finally {
      for (const scene of model.scenes) disposeObject(scene);
    }
  } catch {
    // Let the normal catalog upload validate the asset and preserve existing import behavior.
    return;
  }
}
/** Retain the mesh scene and its embedded data. Lamna supplies the presentation cameras and lights. */
export function staticSketchUpScene(buffer: ArrayBuffer): ArrayBuffer {
  const view = new DataView(buffer);
  if (view.byteLength < 20 || view.getUint32(0,true) !== 0x46546c67 || view.getUint32(4,true) !== 2 ||
      view.getUint32(8,true) !== buffer.byteLength || view.getUint32(16,true) !== 0x4e4f534a) {
    throw new Error('Choose a binary glTF 2.0 model (.glb).');
  }
  const end = 20 + view.getUint32(12,true);
  if (end > buffer.byteLength || end % 4) throw new Error('Incomplete GLB. Export the model again.');
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,end-20)));
  if (doc.animations?.length || doc.skins?.length) throw new Error('Export the model as static geometry without animations or rigs.');
  const lights = 'KHR_lights_punctual';
  if (!doc.cameras?.length && !doc.extensionsUsed?.includes(lights)) return buffer;
  delete doc.cameras;
  if (doc.extensions) delete doc.extensions[lights];
  for (const node of doc.nodes ?? []) {
    delete node.camera;
    if (node.extensions) delete node.extensions[lights];
  }
  for (const key of ['extensionsUsed','extensionsRequired']) {
    if (!doc[key]) continue;
    doc[key] = doc[key].filter((extension: string) => extension !== lights);
    if (!doc[key].length) delete doc[key];
  }
  const json = new TextEncoder().encode(JSON.stringify(doc));
  const padded = Math.ceil(json.length/4)*4;
  const bytes = new Uint8Array(20+padded+buffer.byteLength-end);
  bytes.set(new Uint8Array(buffer,0,20));
  bytes.fill(0x20,20,20+padded);
  bytes.set(json,20);
  bytes.set(new Uint8Array(buffer,end),20+padded);
  const header = new DataView(bytes.buffer);
  header.setUint32(8,bytes.length,true);
  header.setUint32(12,padded,true);
  return bytes.buffer;
}

/** SketchUp GLB uses metres and +Y up. Evaluate nested component transforms before measuring. */
export async function prepareSketchUpModel(file: File) {
  assertFileSize(file);
  if (!file.name.toLowerCase().endsWith('.glb')) {
    throw new Error('In SketchUp, use File → Export → 3D Model and choose GLTF Binary (.glb).');
  }
  const manager = new LoadingManager();
  manager.setURLModifier(url => {
    if (url.startsWith('blob:') || url.startsWith('data:')) return url;
    throw new Error('Embed the textures and geometry in a single GLB before importing.');
  });
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const source = await file.arrayBuffer();
  const geometry = staticSketchUpScene(source);
  const model = await new GLTFLoader(manager).parseAsync(geometry, '');
  try {
    const bounds = new Box3().setFromObject(model.scene, true);
    const size = bounds.getSize(new Vector3()).multiplyScalar(1000);
    if (![size.x,size.y,size.z].every(value => Number.isFinite(value) && value >= .5 && value <= 100_000)) {
      throw new Error('Import a solid object between 1 mm and 100 m on each axis.');
    }
    return {
      file: source === geometry ? file : new File([geometry],file.name,{type:'model/gltf-binary'}),
      size: {defaultWidth: Math.round(size.x), defaultHeight: Math.round(size.y), defaultDepth: Math.round(size.z)},
    };
  } finally {
    for (const scene of model.scenes) disposeObject(scene);
  }
}

export function isMtlFileName(name: string): boolean {
  return name.toLowerCase().endsWith('.mtl');
}

function localName(reference: string): string {
  return reference.trim().replace(/^(['"])(.*)\1$/, '$2').replace(/^.*[/\\]/, '').toLowerCase();
}

function pickCompanion(reference: string, files: File[]): File {
  const name = localName(reference);
  const matches = files.filter(file => localName(file.name) === name);
  if (matches.length > 1) throw new Error(`More than one attachment matches “${name}”. Keep one file with that name.`);
  if (!matches[0]) throw new Error(`Attach “${name}” along with the OBJ to retain its materials.`);
  return matches[0];
}

function checkDiffuseTextureUvs(objText: string, materials: MTLLoader.MaterialCreator['materialsInfo']) {
  if (!Object.values(materials).some(material => material.map_kd)) return;
  let diffuseTexture = false;
  let uvCount = 0;
  for (const line of objText.replace(/\\\r?\n/g, '').split('\n')) {
    const match = line.trimStart().match(/^(vt|usemtl|f)\s+(.+)/);
    if (!match) continue;
    const [ , kind, value] = match;
    if (kind === 'vt') uvCount++;
    else if (kind === 'usemtl') diffuseTexture = Boolean(materials[value!.trim()]?.map_kd);
    else if (diffuseTexture) {
      const corners = value!.split('#', 1)[0]!.trim().split(/\s+/);
      const valid = corners.every(corner => {
        const index = Number(corner.split('/')[1]);
        return Number.isInteger(index) && index !== 0 && Math.abs(index) <= uvCount;
      });
      if (!valid) throw new Error('Export the OBJ with UV coordinates on every textured face so its image can be placed correctly.');
    }
  }
}

export async function parseObjWithMaterials(objText: string, companions: File[]): Promise<Group> {
  const loader = new OBJLoader();
  const libraries = companions.filter(file => isMtlFileName(file.name));
  const references = [...new Set(Array.from(objText.matchAll(/^[\t ]*mtllib[\t ]+([^\r\n]+)$/gim),
    match => match[1]!.trim()))];
  if (references.length > 1 || (!references.length && libraries.length > 1)) {
    throw new Error('Export the OBJ with a single material library and select that MTL with its textures.');
  }
  const library = references[0] ? pickCompanion(references[0], libraries) : libraries[0];
  if (!library) return loader.parse(objText);
  assertFileSize(library);
  const creator = new MTLLoader().parse(await library.text(), '');
  checkDiffuseTextureUvs(objText, creator.materialsInfo);
  const pending = new Map<Texture, File>();
  creator.loadTexture = (url) => {
    const reference = url.replace(/^(['"])(.*)\1$/, '$2');
    const drivePath = /^[a-z]:[/\\]/i.test(reference);
    if (!drivePath && /^(?:[a-z][a-z\d+.-]*:|[/\\]{2})/i.test(reference)) {
      throw new Error('Export the MTL with local texture filenames and attach the image files.');
    }
    const file = pickCompanion(reference, companions);
    if (!/\.(?:png|jpe?g|webp)$/i.test(file.name)) {
      throw new Error(`Save “${file.name}” as PNG, JPEG or WebP and update the MTL to use it.`);
    }
    assertFileSize(file);
    const texture = new Texture();
    pending.set(texture, file);
    return texture;
  };
  loader.setMaterials(creator);
  let root: Group | undefined;
  const converted = new Map<MeshPhongMaterial, MeshStandardMaterial>();
  const images = new Map<File, ImageBitmap>();
  try {
    root = loader.parse(objText);
    const retainedTextures = new Set<Texture>();
    const toStandard = (material: Material) => {
      if (!(material instanceof MeshPhongMaterial)) return material;
      const existing = converted.get(material);
      if (existing) return existing;
      const original = creator.materialsInfo[material.name] as { ns?: number | string; illum?: number | string } | undefined;
      const exponent = Number(original?.ns);
      // Approximate the width of a lit Phong highlight with GGX perceptual roughness.
      const roughness = Number.isFinite(exponent) && exponent >= 0 && Number(original?.illum ?? 2) >= 2
        ? Math.pow(2 / (exponent + 2), .25) : 1;
      const standard = new MeshStandardMaterial({ name: material.name, color: material.color, roughness, metalness: 0,
        map: material.map, emissive: material.emissive, emissiveMap: material.emissiveMap,
        normalMap: material.normalMap, normalScale: material.normalScale, side: material.side,
        opacity: material.opacity, transparent: material.transparent, alphaMap: material.alphaMap,
        vertexColors: material.vertexColors, flatShading: material.flatShading,
      });
      for (const texture of [standard.map, standard.emissiveMap, standard.normalMap, standard.alphaMap]) {
        if (texture) retainedTextures.add(texture);
      }
      converted.set(material, standard);
      return standard;
    };
    root.traverse(object => {
      if (!(object instanceof Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material.map(toStandard) : [toStandard(object.material)];
      object.material = Array.isArray(object.material) ? materials : materials[0]!;
    });
    for (const [texture, file] of pending) {
      if (!retainedTextures.has(texture)) {
        texture.dispose();
        continue;
      }
      try {
        let bitmap = images.get(file);
        if (!bitmap) {
          bitmap = await createImageBitmap(file);
          images.set(file, bitmap);
        }
        texture.image = bitmap;
        texture.needsUpdate = true;
      } catch {
        throw new Error(`Could not read “${file.name}”. Check the image or export it again.`);
      }
    }
    return root;
  } catch (error) {
    if (root) disposeObject(root);
    for (const texture of pending.keys()) texture.dispose();
    for (const image of images.values()) image.close();
    throw error;
  } finally {
    for (const material of Object.values(creator.materials)) material.dispose();
  }
}

/**
 * Converts a Wavefront OBJ `File` to a binary GLB `File` in the browser.
 * Performs size and triangle-count checks before export.
 * Local MTL and image attachments preserve diffuse colour, maps and highlight width.
 */
export async function convertObjFileToGlbFile(file: File, extras: File[] = []): Promise<File> {
  assertFileSize(file);
  const text = await file.text();
  if (text.length > CATALOG_MODEL_MAX_BYTES) {
    throw new Error('OBJ text is unexpectedly large.');
  }
  const root = await parseObjWithMaterials(text, extras);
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
