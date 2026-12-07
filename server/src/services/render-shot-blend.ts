import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { env } from '../config/env.js';

export const ShotBlendReceiptSchema = z.object({
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  bytes: z.number().int().positive(),
});

export type ShotBlendReceipt = z.infer<typeof ShotBlendReceiptSchema>;

export function shotBlendPath(jobId: string, format: 'blend' | 'exr' = 'blend'): string {
  const key = createHash('sha256').update(jobId).digest('hex');
  return path.resolve(env.UPLOAD_DIR, '.render-blends', `${key}.${format}`);
}

export async function readShotBlendReceipt(file: string): Promise<ShotBlendReceipt> {
  const digest = createHash('sha256');
  let bytes = 0;
  for await (const chunk of createReadStream(file)) {
    digest.update(chunk);
    bytes += chunk.length;
  }
  return ShotBlendReceiptSchema.parse({ sha256: digest.digest('hex'), bytes });
}
