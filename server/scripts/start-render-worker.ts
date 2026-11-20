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
  console.warn('[render:worker] BLENDER_PATH not set and Blender was not found — skipping worker.');
  for (const line of blenderInstallHints()) console.warn(`  · ${line}`);
  console.warn('  API will use CPU preview or inline Blender when configured. See docs/render-worker.md');
  process.exit(0);
}

if (!process.env.REDIS_URL?.trim()) {
  console.warn('[render:worker] REDIS_URL unset — skipping BullMQ worker (inline Blender/CPU preview on API).');
  console.warn('  Add to server/.env: REDIS_URL=redis://127.0.0.1:6379');
  process.exit(0);
}

const redisDisplay = process.env.REDIS_URL.replace(/\/\/([^@/]+@)?/, '//');
console.log('[render:worker] Starting BullMQ consumer…');
console.log(`  BLENDER_PATH=${process.env.BLENDER_PATH}`);
console.log(`  REDIS_URL=${redisDisplay}`);
console.log('  Waiting for jobs on queue "renders" (Ctrl+C to stop).');

await import('../src/worker/render-worker.js');
