// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { SUPPLIER_SUPPORT_COLUMNS, SUPPLIER_SUPPORT_ROWS } from '@lamna/types';
import {
  furnitureSupportGrid,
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
    expect(out).toBe(f);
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

  const obj = `mtllib exported/cube materials.mtl
usemtl red
v 0 0 0
v 1 0 0
v 1 1 0
vt 0 0
vt 1 0
vt 1 1
f 1/1 2/2 3/3
`;
  const library = (finish: string) => new File([`newmtl red\nKd 1 0 0\n${finish}\n`], 'Cube Materials.mtl');

  it.each([['Ns 900\nillum 2', 0.217], ['Ns 8\nillum 2', 0.669], ['Ns 900\nillum 1', 1], ['', 1]])(
    'converts the Phong finish %j to a nonmetallic PBR material', async (finish, expected) => {
      const root = await parseObjWithMaterials(obj, [library(finish)]);
      const material = (root.children[0] as Mesh).material as MeshStandardMaterial;
      expect(material).toBeInstanceOf(MeshStandardMaterial);
      expect(material.color.getHex()).toBe(0xff0000);
      expect(material.metalness).toBe(0);
      expect(material.roughness).toBeCloseTo(expected, 3);
    });

  it('identifies missing and ambiguous local companions without loading any remote URLs', async () => {
    await expect(parseObjWithMaterials(obj, [new File(['Kd 1 0 0'], 'other.mtl')])).rejects.toThrow(/Attach.*cube materials\.mtl/);
    const material = library('map_Kd maps/painted oak.png');
    await expect(parseObjWithMaterials(obj, [material])).rejects.toThrow(/Attach.*painted oak\.png/);
    await expect(parseObjWithMaterials(obj, [material, new File(['a'], 'painted oak.png'),
      new File(['b'], 'Painted Oak.PNG')])).rejects.toThrow(/More than one attachment.*painted oak\.png/);
    await expect(parseObjWithMaterials(obj, [library('map_Kd https://example.test/oak.png'),
      new File(['a'], 'oak.png')])).rejects.toThrow(/local texture filenames/);
  });

  it('rejects missing UVs on a textured face even when another face defines UVs', async () => {
    const textured = library('map_Kd oak.png');
    await expect(parseObjWithMaterials(`${obj}f 1 3 2\n`, [textured])).rejects.toThrow(/UV coordinates on every textured face/);
    await expect(parseObjWithMaterials(`${obj}usemtl plain\nf 1 3 2\n`, [textured])).rejects.toThrow(/Attach.*oak\.png/);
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

it('samples nested sofa geometry with distinct seat heights and clear space', () => {
  const sofa = new Group();
  const raisedSide = new Group();
  raisedSide.position.set(1, .25, 0);
  const raised = new Mesh(new BoxGeometry(.8, 1.5, 2));
  raised.position.y = .75;
  raisedSide.add(raised);
  const seat = new Mesh(new BoxGeometry(.8, 1, 2));
  seat.position.set(-1, .5, 0);
  sofa.add(seat, raisedSide);
  const grid = furnitureSupportGrid(sofa);
  expect(grid).toHaveLength(3432);
  const rows = SUPPLIER_SUPPORT_ROWS, cols = SUPPLIER_SUPPORT_COLUMNS;
  const values = Buffer.from(grid!, 'base64');
  const at = (column: number) => values.readUInt16LE(2 * (Math.floor(rows / 2) * cols + column));
  expect(at(1) / 65535).toBeCloseTo(1 / 1.75);
  expect(at(Math.floor(cols / 2))).toBe(0);
  expect(at(cols - 2)).toBe(65535);
});
