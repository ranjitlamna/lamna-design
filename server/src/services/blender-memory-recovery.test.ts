import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { PNG } from 'pngjs';
import { expect, it, vi } from 'vitest';
import { env } from '../config/env.js';
import { renderWithBlender } from './blender-renderer.js';
import { storeRenderTexture } from './render-catalogue-swatches.js';

const mocks = vi.hoisted(() => ({ spawn: vi.fn(), findJob: vi.fn() }));

vi.mock('node:child_process', async importOriginal => ({
  ...await importOriginal<typeof import('node:child_process')>(),
  spawn: mocks.spawn,
}));

vi.mock('../db.js', () => ({
  prisma: {
    designVersion: { findFirst: async () => ({
      state: JSON.stringify({ rooms: [{ id: 'room', name: 'Kitchen', walls: [], modules: [] }] }),
    }) },
    design: { findUnique: async () => null },
    renderJob: { findUnique: mocks.findJob },
  },
}));

it.each([
  { firstError: 'EXR_ERR_OUT_OF_MEMORY', secondError: undefined, thirdError: undefined, count: 2, exitsSuccessfully: false },
  { firstError: 'EXR_ERR_OUT_OF_MEMORY', secondError: 'Malloc returns null', thirdError: undefined, count: 3, exitsSuccessfully: false },
  { firstError: 'EXR_ERR_OUT_OF_MEMORY', secondError: 'The Cycles GPU device failed', thirdError: undefined, count: 3, exitsSuccessfully: false },
  { firstError: 'out of memory during denoising', secondError: undefined, thirdError: undefined, count: 2, exitsSuccessfully: true },
  { firstError: 'Error: System is out of GPU and shared host memory', secondError: undefined, thirdError: undefined, count: 2, exitsSuccessfully: false },
  { firstError: 'out of memory during denoising', secondError: 'Malloc returns null', thirdError: 'Out of memory', count: 3, exitsSuccessfully: true },
  { firstError: 'Calloc returns null: len=33177600 in Combined', secondError: undefined, thirdError: undefined, count: 2, exitsSuccessfully: false },
  { firstError: 'Asset file could not be read', secondError: undefined, thirdError: undefined, count: 1, exitsSuccessfully: false },
])('uses the same pinned render when recovering from $firstError ($count attempts)', async ({
  firstError, secondError, thirdError, count, exitsSuccessfully,
}) => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'lamna-cycles-memory-'));
  const priorUploadDir = env.UPLOAD_DIR;
  env.UPLOAD_DIR = folder;
  const inputs: string[] = [];
  const cleanup: boolean[] = [];
  mocks.spawn.mockReset().mockImplementation((_exe, args: string[], options: { env: NodeJS.ProcessEnv }) => {
    const index = mocks.spawn.mock.calls.length - 1;
    const child = Object.assign(new EventEmitter(), {
      stdout: new PassThrough(), stderr: new PassThrough(), kill: vi.fn(),
    });
    const input = args[args.indexOf('--scene') + 1]!;
    const output = args[args.indexOf('--output') + 1]!;
    const linear = path.join(path.dirname(output), `.${path.basename(output)}.linear.exr`);
    setImmediate(async () => {
      inputs.push(await fs.readFile(input, 'utf8'));
      cleanup.push(await fs.stat(output).then(() => false, () => true) &&
        await fs.stat(linear).then(() => false, () => true));
      const failure = [firstError, secondError, thirdError][index];
      if (failure) {
        await Promise.all([fs.writeFile(output, 'partial'), fs.writeFile(linear, 'partial')]);
        const stream = exitsSuccessfully ? child.stdout : child.stderr;
        stream.write(failure.slice(0, 8));
        stream.write(failure.slice(8) + '\n' + 'padding\n'.repeat(1100));
      } else {
        await fs.writeFile(output, 'success');
        const compute = options.env.BLENDER_CYCLES_DEVICE === 'GPU' ? 'cycles-gpu' : 'cycles-cpu';
        child.stderr.end(`[lamna-render-compute] ${compute}\n`);
      }
      child.stdout.end();
      child.stderr.end();
      child.emit('close', failure && !exitsSuccessfully ? 1 : 0);
    });
    return child;
  });
  try {
    const photo = await storeRenderTexture(PNG.sync.write(new PNG({ width: 1, height: 1 })), 'png');
    mocks.findJob.mockResolvedValue({ payload: { catalogueSwatches: { 150: photo } } });
    const pending = renderWithBlender({
      jobId: 'memory-test', designId: 'design', designVersionId: 'original', kind: 'still_hd',
      engine: 'cycles-gpu', lighting: { cyclesDetail: true, autoExposure: true },
    });
    if (count === 1) await expect(pending).rejects.toThrow('Blender exited with code 1');
    else if (thirdError) await expect(pending).rejects.toThrow('ran out of memory');
    else await expect(pending).resolves.toMatchObject({ renderCompute: secondError ? 'cycles-cpu' : 'cycles-gpu' });
    expect(mocks.spawn).toHaveBeenCalledTimes(count);
    expect(cleanup.every(Boolean)).toBe(true);
    expect(new Set(inputs).size).toBe(1);
    expect(JSON.parse(inputs[0]!).lighting.cyclesDetail).toBe(true);
    expect(await fs.readdir(path.join(folder, 'renders'))).not.toContain('memory-test.scene.json');
    if (thirdError) expect(await fs.readdir(path.join(folder, 'renders'))).not.toContain('memory-test.png');
    if (count >= 2) {
      const [, args, options] = mocks.spawn.mock.calls[1]!;
      expect(args).toContain('--gpu-memory-retry');
      expect(options.env.BLENDER_CYCLES_DEVICE).toBe('GPU');
    }
    if (count === 3) {
      const [, args, options] = mocks.spawn.mock.calls[2]!;
      expect(args).not.toContain('--gpu-memory-retry');
      expect(args.slice(0, 2)).toEqual(['--threads', '6']);
      expect(options.env.BLENDER_CYCLES_DEVICE).toBe('CPU');
    }
  } finally {
    env.UPLOAD_DIR = priorUploadDir;
    await fs.rm(folder, { recursive: true, force: true });
  }
});
