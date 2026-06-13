import { describe, expect, it } from 'vitest';
import { parseDxf } from '@lamna/dwg';
import { svgFromParsedDxf } from './dwg-tracing.service.js';

const MINI_DXF = `0
SECTION
2
ENTITIES
0
LINE
8
WALLS
10
0
20
0
11
1000
21
0
0
LINE
8
WALLS
10
1000
20
0
11
1000
21
800
0
ENDSEC
0
EOF
`;

describe('svgFromParsedDxf', () => {
  it('emits SVG with line elements for wall segments', () => {
    const parsed = parseDxf(MINI_DXF);
    const svg = svgFromParsedDxf(parsed);
    expect(svg).toContain('<svg');
    expect(svg).toContain('<line');
    expect(svg).toContain('viewBox');
  });

  it('respects layer visibility filter', () => {
    const parsed = parseDxf(MINI_DXF);
    const all = svgFromParsedDxf(parsed);
    const none = svgFromParsedDxf(parsed, new Set(['OTHER']));
    expect(all.match(/<line/g)?.length ?? 0).toBeGreaterThan(0);
    expect(none.match(/<line/g)?.length ?? 0).toBe(0);
  });
});
