import { describe, expect, it } from 'vitest';
import { blenderModeForImportKind, importKindFromFilename } from './importKind.js';

describe('K4 import kind', () => {
  it('sniffs obj and fbx', () => {
    expect(importKindFromFilename('chair.OBJ')).toBe('obj');
    expect(importKindFromFilename('rig.fbx')).toBe('fbx');
    expect(blenderModeForImportKind('obj')).toBe('import_obj');
    expect(blenderModeForImportKind('fbx')).toBe('import_fbx');
  });

  it('rejects unknown', () => {
    expect(importKindFromFilename('mesh.stl')).toBeNull();
  });
});
