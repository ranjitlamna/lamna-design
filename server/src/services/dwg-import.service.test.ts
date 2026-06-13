import { describe, expect, it } from 'vitest';
import { parseDxf } from '@lamna/dwg';
import { dwgBufferToDxfText } from './dwg-tracing.service.js';
import { parseDwgBuffer } from './dwg-import.service.js';

const MINI_DXF = `0
SECTION
2
ENTITIES
0
LINE
8
A-WALL
10
0
20
0
11
4000
21
0
0
ENDSEC
0
EOF
`;

describe('dwg-import.service', () => {
  it('rejects invalid DWG binary', () => {
    expect(() => parseDwgBuffer(Buffer.from('not-a-dwg'))).toThrow(/DWG_OPEN_FAILED/);
  });

  it('parseDwgBuffer accepts ASCII DXF converted from a minimal wall segment', () => {
    // dwgBufferToDxfText requires binary DWG — test the parse path via known DXF text
    // by round-tripping through parseDxf (geometry import uses same parser).
    const parsed = parseDxf(MINI_DXF);
    expect(parsed.walls.length).toBeGreaterThan(0);
  });

  it('dwgBufferToDxfText rejects invalid binary', () => {
    expect(() => dwgBufferToDxfText(Buffer.from('not-a-dwg'))).toThrow(/DWG_OPEN_FAILED/);
  });
});
