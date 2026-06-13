import { dxfToSpace, parseDxf, type ParsedDxf } from '@lamna/dwg';
import type { Space } from '@lamna/types';
import { dwgBufferToDxfText } from './dwg-tracing.service.js';

export function parseDwgBuffer(buffer: Buffer): { dxfText: string; parsed: ParsedDxf } {
  const dxfText = dwgBufferToDxfText(buffer);
  const parsed = parseDxf(dxfText);
  assertImportable(parsed);
  return { dxfText, parsed };
}

export function dwgBufferToSpace(
  buffer: Buffer,
  opts: { name: string; idFactory: () => string }
): { space: Space; parsed: ParsedDxf; dxfText: string } {
  const { dxfText, parsed } = parseDwgBuffer(buffer);
  const space = dxfToSpace(dxfText, opts);
  return { space, parsed, dxfText };
}

function assertImportable(parsed: ParsedDxf): void {
  if (
    parsed.walls.length === 0 &&
    parsed.modules.length === 0 &&
    parsed.dimensionHints.length === 0 &&
    parsed.hatchLoops.length === 0
  ) {
    throw new Error(
      'DWG contained no walls, cabinets, dimensions, or hatches on a recognised layer after DXF conversion'
    );
  }
}
