import { describe, expect, it } from 'vitest';
import { Mesh, MeshPhongMaterial } from 'three';
import {
  prepareCatalogModelFile,
  parseObjWithMaterials,
  CATALOG_MODEL_MAX_BYTES,
  staticSketchUpScene,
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

it('strips exported viewpoints and source lights while keeping node transforms, PBR materials and binary payload', () => {
  const scene = {asset:{version:'2.0'}, nodes:[{mesh:0,translation:[3,1,2]}, {camera:0}, {extensions:{KHR_lights_punctual:{light:0}}}],
    cameras:[{type:'perspective'}], extensions:{KHR_lights_punctual:{lights:[{}]}},
    extensionsUsed:['KHR_lights_punctual','KHR_materials_variants'], materials:[{name:'Oak'}]};
  const json = new TextEncoder().encode(JSON.stringify(scene));
  const padded = Math.ceil(json.length/4)*4;
  const bytes = new Uint8Array(20+padded+12);
  const view = new DataView(bytes.buffer);
  [0x46546c67,2,bytes.length,padded,0x4e4f534a].forEach((v,i) => view.setUint32(i*4,v,true));
  bytes.fill(0x20,20,20+padded);
  bytes.set(json,20);
  view.setUint32(20+padded,4,true);
  view.setUint32(24+padded,0x004e4942,true);
  bytes.set([6,7,8,9],28+padded);
  const result = staticSketchUpScene(bytes.buffer), header = new DataView(result);
  const parsed = JSON.parse(new TextDecoder().decode(new Uint8Array(result,20,header.getUint32(12,true))));
  expect(parsed.nodes[0]).toEqual(scene.nodes[0]);
  expect(parsed.nodes[1].camera).toBeUndefined();
  expect(parsed.extensionsUsed).toEqual(['KHR_materials_variants']);
  expect(parsed.materials).toEqual(scene.materials);
  expect([...new Uint8Array(result).slice(-12)]).toEqual([...bytes.slice(-12)]);
  expect(header.getUint32(8,true)).toBe(result.byteLength);
});
