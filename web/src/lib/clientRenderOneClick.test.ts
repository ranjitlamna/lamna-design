import { describe, expect, it } from 'vitest';
import { CLIENT_RENDER_PRESET } from './clientRenderOneClick';

describe('clientRenderOneClick', () => {
  it('uses eevee still preset for client review', () => {
    expect(CLIENT_RENDER_PRESET.kind).toBe('still_hd');
    expect(CLIENT_RENDER_PRESET.engine).toBe('eevee');
    expect(CLIENT_RENDER_PRESET.useProjectMaterials).toBe(true);
  });
});
