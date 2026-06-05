import { describe, expect, it } from 'vitest';
import { parseDxf, dxfToRoomPatch } from './parse.js';
import { extractPanelManifest, tryParseDxfPanelManifestJson } from './panelManifest.js';

const manifestObj = {
  version: 1 as const,
  module: { x: 10, y: 20, width: 600, depth: 560, height: 720, thick: 18, material: 'mdf-18' },
  panels: [
    {
      id: 'p-left',
      type: 'left' as const,
      name: 'Left side',
      width: 560,
      length: 720,
      thick: 18,
      copies: 1,
      material: 'mdf-18',
      f: 'front',
      b: '',
      l: '',
      r: '',
    },
    {
      id: 'p-shelf-adj',
      type: 'shelf_adjustable' as const,
      name: 'Shelf adj',
      width: 500,
      length: 560,
      thick: 18,
      copies: 2,
      material: 'mdf-18',
      f: 'front,back',
      b: '',
      l: '',
      r: '',
    },
    {
      id: 'p-drw-bottom',
      type: 'drawer_bottom' as const,
      name: 'Drawer bottom',
      width: 480,
      length: 520,
      thick: 12,
      copies: 1,
      material: 'mdf-18',
      f: '',
      b: '',
      l: '',
      r: '',
    },
  ],
};

const manifestJson = JSON.stringify(manifestObj);

function miniDxfWithManifest(): string {
  return `0
SECTION
2
HEADER
0
ENDSEC
0
SECTION
2
ENTITIES
0
TEXT
8
LAMNA_PANEL_MANIFEST
10
0
20
0
1
${manifestJson}
0
ENDSEC
0
EOF
`;
}

describe('DXF panel manifest', () => {
  it('parses JSON from TEXT on LAMNA_PANEL_MANIFEST', () => {
    const parsed = parseDxf(miniDxfWithManifest());
    const m = extractPanelManifest(parsed.textNotes);
    expect(m).not.toBeNull();
    expect(m!.panels).toHaveLength(3);
    expect(m!.panels[1]!.type).toBe('shelf_adjustable');
  });

  it('dxfToRoomPatch emits a single custom module with customPanels when manifest present', () => {
    let n = 0;
    const id = () => `id-${++n}`;
    const parsed = parseDxf(miniDxfWithManifest());
    const { modules, walls, dimensions, drafts } = dxfToRoomPatch(parsed, { idFactory: id });
    expect(dimensions).toHaveLength(0);
    expect(drafts).toHaveLength(0);
    expect(walls).toHaveLength(0);
    expect(modules).toHaveLength(1);
    const mod = modules[0]!;
    expect(mod.type).toBe('custom');
    expect(mod.customPanels?.length).toBe(4);
    expect(mod.shelves).toBe(2);
  });

  it('tryParseDxfPanelManifestJson accepts facia shutter rows', () => {
    const ok = tryParseDxfPanelManifestJson(
      JSON.stringify({
        version: 1,
        module: { x: 0, y: 0, width: 100, depth: 100, height: 100 },
        panels: [
          {
            id: 'a',
            type: 'facia',
            name: 'Shutter L',
            width: 100,
            length: 200,
            thick: 18,
            copies: 1,
            material: 'mdf-18',
            f: '',
            b: '',
            l: '',
            r: '',
          },
        ],
      })
    );
    expect(ok?.panels[0]?.type).toBe('facia');
  });
});
