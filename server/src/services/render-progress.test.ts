import { describe, expect, it } from 'vitest';
import { nativeRenderProgressFromLine } from './render-progress.js';

describe('native Blender render progress', () => {
  it.each([
    'Fra:1 Mem:198.00M | Time:00:42.10 | Mem:94.17M, Peak:112.3M | Scene, ViewLayer | Sample 24/128',
    '00:01.154  render           | Fra: 1 | Remaining: 00:20.12 | Mem: 2M | Sample 24/128',
    'Rendering 24 / 128 samples',
  ])('reads the actual sample count from %s', line => {
    expect(nativeRenderProgressFromLine(line)).toEqual({ phase: 'sampling', completed: 24, limit: 128 });
  });

  it('reports scene rendering and finishing separately', () => {
    expect(nativeRenderProgressFromLine('[lamna-render-phase] rendering')).toEqual({ phase: 'rendering' });
    expect(nativeRenderProgressFromLine('Fra:1 | Time:02:18.19 | Scene, ViewLayer | Denoising')).toEqual({ phase: 'saving' });
    expect(nativeRenderProgressFromLine("00:00.531  render           | Saved: 'still.png'")).toEqual({ phase: 'saving' });
  });

  it.each(['', 'Fra:1 | Sample 24/0', 'Fra:1 | Sample 100/64', 'Fra:1 | Loading textures'])(
    'ignores non-progress output %j', line => {
      expect(nativeRenderProgressFromLine(line)).toBeUndefined();
    },
  );
});
