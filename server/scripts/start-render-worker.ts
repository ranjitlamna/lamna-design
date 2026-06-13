/**
 * One-command render worker launcher (Track T4.1).
 *
 * - Loads server/.env
 * - Auto-detects BLENDER_PATH when unset
 * - Validates REDIS_URL + Blender before starting BullMQ consumer
 */
import { config } from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { blenderInstallHints, detectBlenderPath } from '../src/lib/blender-path.js';

const here = path.dirname(fileURLToPath(import.meta.url));
config({ path: path.resolve(here, '../.env') });

const detected = detectBlenderPath();
if (!process.env.BLENDER_PATH?.trim() && detected) {
  process.env.BLENDER_PATH = detected;
  console.log(`[render:worker] Auto-detected BLENDER_PATH=${detected}`);
}

if (!process.env.BLENDER_PATH?.trim()) {
  console.error('[render:worker] BLENDER_PATH not set and Blender was not found.');
  for (const line of blenderInstallHints()) console.error(`  · ${line}`);
  console.error('  See docs/render-worker.md');
  process.exit(1);
}

if (!process.env.REDIS_URL?.trim()) {
  console.error('[render:worker] REDIS_URL is required for the BullMQ worker.');
  console.error('  Add to server/.env: REDIS_URL=redis://127.0.0.1:6379');
  console.error('  Without Redis the API uses inline Blender (BLENDER_PATH only) or CPU preview.');
  process.exit(1);
}

const redisDisplay = process.env.REDIS_URL.replace(/\/\/([^@/]+@)?/, '//');
console.log('[render:worker] Starting BullMQ consumer…');
console.log(`  BLENDER_PATH=${process.env.BLENDER_PATH}`);
console.log(`  REDIS_URL=${redisDisplay}`);
console.log('  Waiting for jobs on queue "renders" (Ctrl+C to stop).');

await import('../src/worker/render-worker.js');
