import { describe, expect, it } from 'vitest';
import { detectBlenderPath } from './blender-path.js';

describe('detectBlenderPath', () => {
  it('returns null when env path does not exist', () => {
    expect(detectBlenderPath('/nonexistent/blender-unit-test')).toBeNull();
  });

  it('prefers existing BLENDER_PATH env', () => {
    const node = process.execPath;
    expect(detectBlenderPath(node)).toBe(node);
  });
});
