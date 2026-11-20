import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DesignState } from '@lamna/types';
import { prisma } from '../../src/db.js';

export async function waitFor(
  predicate: () => Promise<boolean> | boolean,
  { timeoutMs = 10_000, intervalMs = 50 } = {}
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return true;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return predicate();
}

/** Poll until the render job leaves queued/running; returns the final row. */
export async function waitForRenderJob(jobId: string, timeoutMs = 15_000) {
  let job = await prisma.renderJob.findUnique({ where: { id: jobId } });
  await waitFor(
    async () => {
      job = await prisma.renderJob.findUnique({ where: { id: jobId } });
      return job?.status === 'done' || job?.status === 'failed';
    },
    { timeoutMs }
  );
  return job;
}

/** Throwaway UPLOAD_DIR plus a regular file that makes any `mkdir` beneath it fail. */
export function makeUploadDirs(tag: string) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `lamna-${tag}-`));
  const good = path.join(root, 'uploads');
  fs.mkdirSync(good, { recursive: true });
  const broken = path.join(root, 'not-a-dir');
  fs.writeFileSync(broken, 'blocks mkdir');
  return {
    root,
    good,
    broken,
    cleanup: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

export function kitchenState(widths: number[], name = 'Risk test'): DesignState {
  return {
    designName: name,
    rooms: [
      {
        id: 'room-1',
        name: 'Kitchen',
        walls: [],
        modules: widths.map((width, i) => ({
          id: `mod-${i + 1}`,
          type: 'base',
          x: i * 1000,
          y: 0,
          width,
          height: 720,
          depth: 580,
          thick: 18,
          shelves: 1,
          drawers: 0,
          material: 'White Laminate',
        })),
      },
    ],
  } as DesignState;
}