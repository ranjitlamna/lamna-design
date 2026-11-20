import { describe, expect, it } from 'vitest';
import { create } from '@react-three/test-renderer';
import React from 'react';

describe('R3F test-renderer harness', () => {
  it('creates a scene with one mesh', async () => {
    const renderer = await create(<mesh name="qa-harness-mesh" />);
    expect(renderer.scene.children.length).toBeGreaterThan(0);
    await renderer.unmount();
  });
});
