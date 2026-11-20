import { describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import { computeAiViewportCreditCost, saveViewportCapture } from './ai-viewport-render.service.js';
import { env } from '../config/env.js';

describe('ai-viewport-render.service', () => {
  it('computeAiViewportCreditCost uses env default', () => {
    expect(computeAiViewportCreditCost()).toBe(env.RENDER_CREDIT_AI_VIEWPORT);
  });

  it('saveViewportCapture writes png under uploads/renders', async () => {
    const png1x1 =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const url = await saveViewportCapture('test-job-ai', png1x1);
    expect(url).toMatch(/^\/uploads\/renders\/test-job-ai-viewport\.png$/);
    const abs = path.join(path.resolve(env.UPLOAD_DIR), 'renders', 'test-job-ai-viewport.png');
    const stat = await fs.stat(abs);
    expect(stat.size).toBeGreaterThan(50);
    await fs.unlink(abs).catch(() => undefined);
  });
});
