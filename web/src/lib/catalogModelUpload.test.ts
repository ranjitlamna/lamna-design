import { describe, expect, it } from 'vitest';
import { Mesh, MeshPhongMaterial } from 'three';
import {
  prepareCatalogModelFile,
  parseObjWithMaterials,
  CATALOG_MODEL_MAX_BYTES,
} from './catalogModelUpload';

describe('prepareCatalogModelFile', () => {
  it('rejects unsupported extensions', async () => {
    const f = new File(['x'], 'model.stl', { type: 'application/octet-stream' });
    await expect(prepareCatalogModelFile(f)).rejects.toThrow(/Unsupported model format/);
  });

  it('rejects empty files', async () => {
    const f = new File([], 'empty.glb', { type: 'model/gltf-binary' });
    await expect(prepareCatalogModelFile(f)).rejects.toThrow(/empty/);
  });

  it('passes small GLB through without reading as OBJ', async () => {
    const buf = new Uint8Array([0x67, 0x6c, 0x54, 0x46]).buffer; // not valid glb header but tiny
    const f = new File([buf], 'tiny.glb', { type: 'model/gltf-binary' });
    const out = await prepareCatalogModelFile(f);
    expect(out.name).toBe('tiny.glb');
    expect(out.size).toBe(4);
  });

  it('passes FBX through for server Blender convert', async () => {
    const f = new File([new Uint8Array([1, 2, 3])], 'kit.fbx', { type: 'application/octet-stream' });
    const out = await prepareCatalogModelFile(f);
    expect(out.name).toBe('kit.fbx');
  });

  it('rejects files over max bytes', async () => {
    const buf = new Uint8Array(CATALOG_MODEL_MAX_BYTES + 1);
    const f = new File([buf], 'huge.glb', { type: 'model/gltf-binary' });
    await expect(prepareCatalogModelFile(f)).rejects.toThrow(/too large/);
  });

  it('applies Kd from sibling MTL onto OBJ mesh (F2)', () => {
    const obj = `mtllib cube.mtl
usemtl red
v 0 0 0
v 1 0 0
v 1 1 0
f 1 2 3
`;
    const mtl = `newmtl red
Kd 1.0 0.0 0.0
`;
    const root = parseObjWithMaterials(obj, { 'cube.mtl': mtl });
    let hex: number | undefined;
    root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      hex = (mat as MeshPhongMaterial).color?.getHex();
    });
    expect(hex).toBe(0xff0000);
  });
});
