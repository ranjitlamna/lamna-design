import * as fs from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildLocalRenderPackage } from './local-render-package.js';

const config = vi.hoisted(() => ({ UPLOAD_DIR: '', HDRI_DIR: '' }));
const prepare = vi.hoisted(() => vi.fn());
vi.mock('../config/env.js', () => ({ env: config }));
vi.mock('./blender-renderer.js', () => ({ prepareNativeRender: prepare }));

const params = { jobId: 'job-1', designId: 'test-room', kind: 'still_hd', engine: 'cycles-gpu' } as const;
let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(tmpdir(), 'lamna-package-test-'));
  config.UPLOAD_DIR = path.join(root, 'uploads');
  await fs.mkdir(config.UPLOAD_DIR);
  prepare.mockReset();
});
afterEach(async () => { await fs.rm(root, { recursive: true, force: true }); });

describe('local render scene packaging', () => {
  it('relocates textures, model assets, and texture map keys consistently', async () => {
    const photo = path.join(config.UPLOAD_DIR, 'finish.jpg');
    const model = path.join(config.UPLOAD_DIR, 'chair.glb');
    await fs.writeFile(photo, 'surface');
    await fs.writeFile(model, 'model');
    prepare.mockResolvedValue({
      scene: {
        rooms: [{ modules: [{ albedo: photo }], furniture: [{ model: { file: model } }],
          cataloguePhotoSpansMm: { [photo]: [1200, 600] } }],
      },
      stillFormat: 'portrait',
    });

    const bundle = await buildLocalRenderPackage(params);
    const scene = bundle.scene as {
      rooms: Array<{ modules: Array<{ albedo: string }>; furniture: Array<{ model: { file: string } }>;
        cataloguePhotoSpansMm: Record<string, number[]> }>;
    };
    const [room] = scene.rooms;
    const packedPhoto = room!.modules[0]!.albedo;
    const packedModel = room!.furniture[0]!.model.file;
    expect(bundle.stillFormat).toBe('portrait');
    expect(bundle.engine).toBe('cycles-gpu');
    expect(bundle.scriptHash).toMatch(/^[a-f0-9]{64}$/);
    expect(packedPhoto).toMatch(/^assets\/[a-f0-9]{64}\.jpg$/);
    expect(room!.cataloguePhotoSpansMm[packedPhoto]).toEqual([1200, 600]);
    expect(Buffer.from(bundle.assets[packedPhoto]!, 'base64').toString()).toBe('surface');
    expect(Buffer.from(bundle.assets[packedModel]!, 'base64').toString()).toBe('model');
  });

  it('rejects file references outside render asset roots', async () => {
    const outside = path.join(root, 'private.jpg');
    await fs.writeFile(outside, 'private');
    prepare.mockResolvedValue({ scene: { rooms: [{ albedo: outside }] } });
    await expect(buildLocalRenderPackage(params)).rejects.toThrow('nonportable asset');
  });
});
