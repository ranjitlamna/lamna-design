import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { placeCatalogDecor } from '@lamna/parametric';
import { expect, it, vi } from 'vitest';
import { env } from '../config/env.js';
import { renderWithBlender } from './blender-renderer.js';

const mock = vi.hoisted(() => ({ version: vi.fn(), catalog: vi.fn(), spawn: vi.fn() }));

vi.mock('node:child_process', async importOriginal => ({
  ...await importOriginal<typeof import('node:child_process')>(), spawn: mock.spawn,
}));
vi.mock('../db.js', () => ({ prisma: {
  designVersion: { findFirst: mock.version }, design: { findUnique: async () => ({ orgId: 'org' }) },
  material: { findMany: async () => [] }, catalogItem: { findMany: mock.catalog },
  renderJob: { findUnique: async () => ({ payload: {} }), update: async () => ({}) },
} }));

it('binds imported GLB files only for exact authorized catalogue URLs and preserves existing paths', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'lamna-imported-furniture-'));
  const priorUploadDir = env.UPLOAD_DIR;
  env.UPLOAD_DIR = folder;
  const file = '37653f07-ee02-4ec1-891d-889790ce0b0f.glb';
  const converted = `/uploads/imports/${file}`;
  const direct = `/uploads/${file}`;
  const personal = `/api/v1/catalog/personal-models/${file}`;
  const room = { id: 'room', name: 'Furniture', modules: [], walls: [] };
  const rows = [
    { id: 'converted', modelUrl: converted }, { id: 'direct', modelUrl: direct },
    { id: 'personal', modelUrl: personal }, { id: 'unavailable', modelUrl: converted },
    { id: 'different-url', modelUrl: converted }, { id: 'old-fallback' },
  ];
  const decor = rows.map((row, i) => placeCatalogDecor({ ...row, name: row.id, type: 'custom', decorKind: 'chair',
    defaultWidth: 480, defaultDepth: 520, defaultHeight: 850, defaultThick: 18, defaultShelves: 0, defaultDrawers: 0,
  }, room, { x: 600 * i, y: 800 }, row.id));
  mock.version.mockResolvedValue({ state: JSON.stringify({ rooms: [{ ...room, decor }] }) });
  mock.catalog.mockResolvedValue([...rows.slice(0, 3), { id: 'different-url', modelUrl: direct },
    { id: 'old-fallback', modelUrl: converted }]);

  let furniture: Array<{ supplier?: { url: string; file?: string } }> = [];
  mock.spawn.mockImplementation((_executable, args: string[]) => {
    const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), kill: vi.fn() });
    setImmediate(async () => {
      const scene = args[args.indexOf('--scene') + 1]!;
      furniture = JSON.parse(await fs.readFile(scene, 'utf8')).rooms[0].furniture;
      child.stdout.end();
      child.stderr.end();
      child.emit('close', 1);
    });
    return child;
  });
  try {
    await expect(renderWithBlender({ jobId: 'test', designId: 'design', designVersionId: 'revision',
      kind: 'still_hd', roomId: room.id, engine: 'cycles-cpu' })).rejects.toThrow('Blender exited with code 1');
    expect(mock.catalog).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
      OR: [{ orgId: 'org' }, { orgId: null }],
    }) }));
    expect(furniture.map(item => item.supplier)).toMatchObject([
      { url: converted, file: path.join(folder, 'imports', file) }, { url: direct, file: path.join(folder, file) },
      { url: personal, file: path.join(folder, '.personal-models', file) }, { url: converted }, { url: converted }, undefined,
    ]);
    expect(furniture.slice(3, 5).map(item => item.supplier?.file)).toEqual([undefined, undefined]);
  } finally {
    env.UPLOAD_DIR = priorUploadDir;
    await fs.rm(folder, { recursive: true, force: true });
  }
});
