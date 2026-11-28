import { describe, expect, it } from 'vitest';
import { knownEdgeTapeGaugeMm, parseEdgeTape } from './edgeTape.js';
import { buildNestedSheetGcode } from './gcodeNestExport.js';
import { calcEdgeBandingReduction, packWithMaxRects } from './maxRectsGuillotinePack.js';
import { buildNestedSheetDxf } from './nestedSheetExport.js';

describe('edge tape gauge', () => {
  it('treats a numeric 2 mm gauge and ABS*2*22 as the same thickness', () => {
    expect(knownEdgeTapeGaugeMm('2')).toBe(2);
    expect(knownEdgeTapeGaugeMm('ABS*2*22')).toBe(2);
    expect(parseEdgeTape('ABS*2*22')).toMatchObject({ notation: 'ABS', widthMm: 22 });
    const finishedLength = 600;
    const finishedWidth = 400;
    const numericBlank = finishedLength + knownEdgeTapeGaugeMm('2');
    const namedBlank = finishedLength + knownEdgeTapeGaugeMm('ABS*2*22');
    expect(numericBlank).toBe(602);
    expect(namedBlank).toBe(numericBlank);
    const blankLength = finishedLength + knownEdgeTapeGaugeMm('2') + knownEdgeTapeGaugeMm('PVC*1*22');
    const blankWidth = finishedWidth + knownEdgeTapeGaugeMm('C1*0.8*22') + knownEdgeTapeGaugeMm('0');
    expect(blankLength).toBe(603);
    expect(blankWidth).toBe(400.8);
    const saw = calcEdgeBandingReduction('C1*0.8*22-0-2-PVC*1*22');
    expect(saw.widthReduction).toBeCloseTo(0.8);
    expect(saw.lengthReduction).toBe(3);
    expect(finishedLength + saw.lengthReduction).toBe(603);
    expect(finishedLength - saw.lengthReduction).toBe(597);
  });

  it('rejects notation that does not carry a gauge', () => {
    expect(parseEdgeTape('blue').ok).toBe(false);
    expect(parseEdgeTape('pvc-2mm')).toMatchObject({ ok: true, gaugeMm: 2 });
    expect(parseEdgeTape('pvc-21mm').ok).toBe(false);
    expect(parseEdgeTape('pvc-blue').ok).toBe(false);
    expect(knownEdgeTapeGaugeMm('none')).toBe(0);
  });

  it('keeps a hyphenated supplier code and throws when the four sides are not readable', () => {
    const finishedWidth = 560;
    const finishedLength = 720;
    expect(parseEdgeTape('ABS-WHITE*2*22')).toMatchObject({ ok: true, gaugeMm: 2 });
    const hyphenated = calcEdgeBandingReduction('ABS-WHITE*2*22-0-0-0');
    expect(hyphenated.widthReduction).toBe(2);
    expect(hyphenated.lengthReduction).toBe(0);
    const mixed = calcEdgeBandingReduction('ABS-WHITE*2*22-0-PVC*1*22-C1*0.8*22');
    expect(mixed.widthReduction).toBe(2);
    expect(mixed.lengthReduction).toBeCloseTo(1.8);
    expect(calcEdgeBandingReduction('0-0-0-0')).toEqual({ widthReduction: 0, lengthReduction: 0 });
    expect(calcEdgeBandingReduction('')).toEqual({ widthReduction: 0, lengthReduction: 0 });
    expect(() => calcEdgeBandingReduction('blue')).toThrow(/four sides|not a known notation/);
    expect(() => calcEdgeBandingReduction('ABS-WHITE*2*22-0-0')).toThrow(/four sides/);
    expect(() => calcEdgeBandingReduction('0-0-0')).toThrow(/four sides/);

    const material = { name: 'Test', width: 1220, length: 2440, thickness: 18, hasGrain: true };
    const config = {
      kerf: 4,
      stockTrim: 5,
      partPadding: 0,
      rotation: true,
      grainConstraint: true,
      packingStrategy: 'low-waste' as const,
      grainMatching: false,
    };
    const packed = packWithMaxRects(
      [
        {
          id: 1,
          partNumber: 1,
          description: 'Side',
          copies: 1,
          thickness: 18,
          width: finishedWidth,
          length: finishedLength,
          materialName: 'Test',
          edgeBanding: 'ABS-WHITE*2*22|0|0|0',
          grainConstraint: true,
        },
      ],
      material,
      config,
    );
    const placed = packed.layouts[0]?.sheets[0]?.parts[0];
    const issuedBlankWidth = finishedWidth + hyphenated.widthReduction;
    const nestedCutWidth = finishedWidth - hyphenated.widthReduction;
    expect(issuedBlankWidth).toBe(562);
    expect(nestedCutWidth).toBe(558);
    expect(placed?.originalWidth).toBe(finishedWidth);
    expect(placed?.width).toBe(nestedCutWidth);

    const turned = packWithMaxRects(
      [
        {
          id: 2,
          partNumber: 2,
          description: 'Side',
          copies: 1,
          thickness: 18,
          width: finishedWidth,
          length: finishedLength,
          materialName: 'Test',
          edgeBanding: '0|0|ABS-WHITE*2*22|0',
          grainWidthConstraint: true,
        },
      ],
      material,
      config,
    );
    const grain = turned.layouts[0]?.sheets[0]?.parts[0];
    expect(grain?.rotated).toBe(true);
    expect(grain?.originalLength).toBe(finishedLength);
    expect(grain?.length).toBe(finishedLength - 2);
    expect(finishedLength + 2).toBe(722);
  });

  it('sends the substrate to the saw and leaves the added blank off the machine path', () => {
    const finishedWidth = 560;
    const finishedLength = 720;
    const widthGauge = 2;
    const lengthGauge = 1;
    const substrateWidth = finishedWidth - widthGauge;
    const substrateLength = finishedLength - lengthGauge;
    const issueBlankWidth = finishedWidth + widthGauge;
    const issueBlankLength = finishedLength + lengthGauge;
    expect(issueBlankWidth - substrateWidth).toBe(widthGauge * 2);
    expect(issueBlankLength - substrateLength).toBe(lengthGauge * 2);
    const kerf = 3.2;
    const material = { name: 'Test', width: 1220, length: 2440, thickness: 18, hasGrain: true };
    const config = {
      kerf,
      stockTrim: 5,
      partPadding: 0,
      rotation: true,
      grainConstraint: true,
      packingStrategy: 'low-waste' as const,
      grainMatching: false,
    };
    const packed = packWithMaxRects(
      [
        {
          id: 1,
          partNumber: 1,
          description: 'Side',
          copies: 1,
          thickness: 18,
          width: finishedWidth,
          length: finishedLength,
          materialName: 'Test',
          edgeBanding: 'ABS-WHITE*2*22|0|PVC*1*22|0',
          grainConstraint: true,
        },
      ],
      material,
      config,
    );
    const placed = packed.layouts[0]?.sheets[0]?.parts[0];
    expect(placed?.rotated).toBe(false);
    expect(placed?.width).toBe(substrateWidth);
    expect(placed?.length).toBe(substrateLength);
    expect(placed?.rectWidth).toBeCloseTo(substrateWidth + kerf);
    expect(placed?.rectLength).toBeCloseTo(substrateLength + kerf);
    expect(placed?.width).not.toBe(issueBlankWidth);
    const oneBand = packWithMaxRects(
      [
        {
          id: 3,
          partNumber: 3,
          description: 'Side',
          copies: 1,
          thickness: 18,
          width: finishedWidth,
          length: finishedLength,
          materialName: 'Test',
          edgeBanding: 'ABS-WHITE*2*22|0|0|0',
          grainConstraint: true,
        },
      ],
      material,
      config,
    );
    const one = oneBand.layouts[0]?.sheets[0]?.parts[0];
    expect(one?.width).toBe(558);
    expect(one?.length).toBe(720);
    expect(one?.rectLength).toBeCloseTo(723.2);
    expect(one?.rectWidth).toBeCloseTo(561.2);

    const board = {
      boardCode: 'copy-length',
      boardWidth: 1220,
      boardLength: 2440,
      thickness: 18,
      placements: [{
        panel: 'Side#1',
        posX: 0,
        posY: 0,
        width: placed?.width ?? 0,
        length: placed?.length ?? 0,
        thickness: 18,
      }],
    };
    const gcode = buildNestedSheetGcode(board);
    expect(gcode).toContain('719.000x558.000');
    expect(gcode).not.toContain('562.000');
    expect(gcode).not.toContain('721.000');
    const dxf = buildNestedSheetDxf(board);
    expect(dxf).toContain('\n558\n');
    expect(dxf).toContain('\n719\n');
    expect(dxf).not.toContain('\n562\n');

    const turned = packWithMaxRects(
      [
        {
          id: 2,
          partNumber: 2,
          description: 'End',
          copies: 1,
          thickness: 18,
          width: finishedWidth,
          length: finishedLength,
          materialName: 'Test',
          edgeBanding: '0|0|ABS-WHITE*2*22|0',
          grainWidthConstraint: true,
        },
      ],
      material,
      { ...config, kerf: 3.2 },
    );
    const grain = turned.layouts[0]?.sheets[0]?.parts[0];
    expect(grain?.rotated).toBe(true);
    expect(grain?.length).toBe(finishedLength - widthGauge);
    expect(grain?.length).not.toBe(finishedLength + widthGauge);
    const turnedBoard = {
      boardCode: 'copy-width',
      boardWidth: 1220,
      boardLength: 2440,
      thickness: 18,
      placements: [{
        panel: 'End#1',
        posX: 0,
        posY: 0,
        width: grain?.width ?? 0,
        length: grain?.length ?? 0,
        thickness: 18,
      }],
    };
    expect(buildNestedSheetGcode(turnedBoard)).toContain('718.000');
    expect(buildNestedSheetGcode(turnedBoard)).not.toContain('722.000');
  });
});
