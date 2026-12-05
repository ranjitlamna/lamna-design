import { prisma } from '../db.js';
import { logger } from '../logger.js';

export type NativeRenderProgress =
  | { phase: 'preparing' | 'rendering' | 'saving' }
  | { phase: 'sampling'; completed: number; limit: number };

export function nativeRenderProgressFromLine(line: string): NativeRenderProgress | undefined {
  if (line === '[lamna-render-phase] rendering') return { phase: 'rendering' };
  if (/\|\s*Denoising\s*$/.test(line) || /(?:^|\|)\s*Saved: /.test(line)) return { phase: 'saving' };
  const samples = line.match(/(?:^|\|)\s*(?:Sample\s+(\d+)\s*\/\s*(\d+)|Rendering\s+(\d+)\s*\/\s*(\d+)\s+samples)\s*$/i);
  if (!samples) return;
  const completed = Number(samples[1] ?? samples[3]);
  const limit = Number(samples[2] ?? samples[4]);
  if (Number.isSafeInteger(completed) && Number.isSafeInteger(limit) && completed <= limit && limit > 0) {
    return { phase: 'sampling', completed, limit };
  }
}

export function nativeRenderProgressReporter(jobId: string) {
  let last: NativeRenderProgress['phase'] | undefined;
  let lastAt = 0;
  let writing: Promise<unknown> = Promise.resolve();
  return (progress: NativeRenderProgress) => {
    const now = Date.now();
    if (progress.phase === last && (progress.phase !== 'sampling' || now - lastAt < 4000)) return;
    last = progress.phase;
    lastAt = now;
    // Update one key atomically and leave the original settings and render
    // deadline intact. A late signal must never overwrite a terminal result.
    writing = writing.then(() => prisma.$executeRaw`
      UPDATE "RenderJob"
      SET payload = jsonb_set(COALESCE(payload, '{}'::jsonb), '{nativeProgress}', ${JSON.stringify(progress)}::jsonb)
      WHERE id = ${jobId} AND status = 'running'
    `).catch(error => logger.debug({ jobId, error }, 'Render progress update failed'));
  };
}
