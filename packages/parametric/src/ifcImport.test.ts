import { describe, it, expect } from 'vitest';
import { importIfc } from './ifcImport.js';

const FIXTURE = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('lamna'),'2;1');
FILE_NAME('test.ifc','2026-04-21',('lamna'),(''),'lamna','lamna','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCCARTESIANPOINT((0.0,0.0,0.0));
#2=IFCAXIS2PLACEMENT3D(#1,$,$);
#3=IFCLOCALPLACEMENT($,#2);
#4=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,3.000,0.100);
#5=IFCEXTRUDEDAREASOLID(#4,$,$,2.400);
#6=IFCSHAPEREPRESENTATION($,'Body','SweptSolid',(#5));
#7=IFCPRODUCTDEFINITIONSHAPE($,$,(#6));
#8=IFCWALLSTANDARDCASE('GUID-W1',$,'Wall-1',$,$,#3,#7,$,.NOTDEFINED.);
#9=IFCCARTESIANPOINT((1.500,0.050,0.0));
#10=IFCAXIS2PLACEMENT3D(#9,$,$);
#11=IFCLOCALPLACEMENT(#3,#10);
#12=IFCDOOR('GUID-D1',$,'Door-1',$,$,#11,$,$,2.100,0.900);
ENDSEC;
END-ISO-10303-21;`;

describe('importIfc', () => {
  it('parses our own IFC fixture into walls + doors', () => {
    const r = importIfc(FIXTURE);
    expect(r.walls).toHaveLength(1);
    const w = r.walls[0]!;
    expect(w.start).toEqual({ x: 0, y: 0 });
    expect(w.end.x).toBeCloseTo(3000, 0);
    expect(w.thickness).toBeCloseTo(100, 0);
    expect(w.height).toBeCloseTo(2400, 0);
    expect(r.doors).toHaveLength(1);
    expect(r.doors[0]!.wallId).toBe(w.id);
    expect(r.doors[0]!.width).toBeCloseTo(900, 0);
    expect(r.doors[0]).toMatchObject({ height: 2100, leverFinish: 'brushed-steel' });
    expect(r.unmapped).toHaveLength(0);
  });
});
