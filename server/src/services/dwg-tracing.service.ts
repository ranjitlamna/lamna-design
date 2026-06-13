import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';
import { layerNamesFromDxfText, parseDxf, type ParsedDxf } from '@lamna/dwg';
import type { CadDocument } from '@node-projects/acad-ts';
import { DwgReader, DxfWriter, Entity, SvgWriter } from '@node-projects/acad-ts';

export interface DwgTracingMeta {
  layerNames: string[];
}

export function toArrayBuffer(buf: Buffer): ArrayBuffer {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

/**
 * Best-effort pixel-like size from an SVG string (for `mmPerPx` / aspect on the client).
 * Prefer `viewBox="minX minY width height"`; fall back to numeric `width`/`height` attributes.
 */
export function intrinsicSvgSizePx(svg: string): { w: number; h: number } | undefined {
  const vb = svg.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
  if (vb) {
    const parts = vb[1]!
      .trim()
      .split(/[\s,]+/)
      .map((s) => Number.parseFloat(s));
    if (
      parts.length >= 4 &&
      Number.isFinite(parts[2]) &&
      Number.isFinite(parts[3]) &&
      parts[2]! > 0 &&
      parts[3]! > 0
    ) {
      return { w: Math.round(parts[2]!), h: Math.round(parts[3]!) };
    }
  }
  const wm = svg.match(/\bwidth\s*=\s*["']([^"'%]+)["']/i);
  const hm = svg.match(/\bheight\s*=\s*["']([^"'%]+)["']/i);
  if (wm && hm) {
    const w = Number.parseFloat(wm[1]!);
    const h = Number.parseFloat(hm[1]!);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return { w: Math.round(w), h: Math.round(h) };
    }
  }
  return undefined;
}

export function emitDxfAscii(doc: CadDocument): string {
  const chunks: string[] = [];
  DxfWriter.writeToStream(
    {
      write(value: string) {
        chunks.push(value);
      },
    },
    doc,
    false
  );
  return chunks.join('');
}

/** Open binary DWG and emit sidecar ASCII DXF (geometry import + tracing). */
export function dwgBufferToDxfText(buffer: Buffer): string {
  let doc: CadDocument;
  try {
    doc = DwgReader.readFromStream(toArrayBuffer(buffer));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const e = new Error(`DWG_OPEN_FAILED:${msg}`);
    (e as Error & { code?: string }).code = 'DWG_OPEN_FAILED';
    throw e;
  }
  return emitDxfAscii(doc);
}

export function listLayerNamesFromDocument(doc: CadDocument): string[] {
  const dxf = emitDxfAscii(doc);
  return [...new Set(parseDxf(dxf).layers)].sort((a, b) => a.localeCompare(b));
}

function collectSvgOutput(doc: CadDocument): string {
  const sw = new SvgWriter(new Uint8Array(0), doc);
  sw.write();
  const w = (sw as unknown as { _writer?: { getOutput?: () => string } })._writer;
  const s = w?.getOutput?.();
  if (!s || s.length < 20) throw new Error('SVG export produced no output');
  return s;
}

export function filterDocumentToVisibleLayers(doc: CadDocument, visible: Set<string>): void {
  const ms = doc.modelSpace;
  if (!ms) return;
  const dead: Entity[] = [];
  for (const e of ms.entities) {
    if (e instanceof Entity) {
      const nm = e.layer?.name ?? '';
      if (!visible.has(nm)) dead.push(e);
    }
  }
  for (const e of dead) {
    ms.entities.remove(e);
  }
}

export async function writeTracingMeta(assetId: string, meta: DwgTracingMeta): Promise<void> {
  const dir = path.resolve(env.UPLOAD_DIR, 'tracing');
  await fs.mkdir(dir, { recursive: true });
  const p = path.join(dir, `trace-${assetId}.meta.json`);
  await fs.writeFile(p, JSON.stringify(meta), 'utf8');
}

export async function readTracingMeta(assetId: string): Promise<DwgTracingMeta | null> {
  const p = path.resolve(env.UPLOAD_DIR, 'tracing', `trace-${assetId}.meta.json`);
  try {
    const raw = await fs.readFile(p, 'utf8');
    return JSON.parse(raw) as DwgTracingMeta;
  } catch {
    return null;
  }
}

export function viewSlug(visibleLayers: string[]): string {
  const h = createHash('sha1').update([...visibleLayers].sort().join('\n')).digest('hex').slice(0, 12);
  return h;
}

function layerVisible(layer: string, visible: Set<string>, allLayers: string[]): boolean {
  if (visible.size === 0 && allLayers.length > 0) return true;
  return visible.has(layer);
}

/** Build SVG underlay from parsed ASCII DXF (lines + closed polylines). */
export function svgFromParsedDxf(parsed: ParsedDxf, visibleLayerNames?: Set<string>): string {
  const allLayers = [...new Set(parsed.layers)].sort();
  const vis = visibleLayerNames ?? new Set(allLayers);
  const segments: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  const polylines: Array<Array<{ x: number; y: number }>> = [];

  for (const w of parsed.walls) {
    if (!layerVisible(w.layer, vis, allLayers)) continue;
    segments.push({ x1: w.start.x, y1: w.start.y, x2: w.end.x, y2: w.end.y });
  }
  for (const s of parsed.strayLines) {
    if (!layerVisible(s.layer, vis, allLayers)) continue;
    segments.push({ x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2 });
  }
  for (const d of parsed.dimSegments) {
    if (!layerVisible(d.layer, vis, allLayers)) continue;
    segments.push({ x1: d.start.x, y1: d.start.y, x2: d.end.x, y2: d.end.y });
  }
  for (const p of parsed.plotPolylines) {
    if (!layerVisible(p.layer, vis, allLayers)) continue;
    if (p.points.length >= 2) polylines.push(p.points);
  }
  for (const h of parsed.hatchLoops) {
    if (!layerVisible(h.layer, vis, allLayers)) continue;
    if (h.points.length >= 2) polylines.push(h.points);
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const touch = (x: number, y: number) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  for (const s of segments) {
    touch(s.x1, s.y1);
    touch(s.x2, s.y2);
  }
  for (const pl of polylines) {
    for (const p of pl) touch(p.x, p.y);
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 1000;
    maxY = 1000;
  }
  const pad = 20;
  const w = Math.max(1, maxX - minX + pad * 2);
  const h = Math.max(1, maxY - minY + pad * 2);
  const tx = (x: number) => (x - minX + pad).toFixed(2);
  const ty = (y: number) => (h - (y - minY + pad)).toFixed(2);

  const lineEls = segments
    .map(
      (s) =>
        `<line x1="${tx(s.x1)}" y1="${ty(s.y1)}" x2="${tx(s.x2)}" y2="${ty(s.y2)}" stroke="#334155" stroke-width="1" vector-effect="non-scaling-stroke"/>`
    )
    .join('\n');
  const polyEls = polylines
    .map((pts) => {
      const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${tx(p.x)},${ty(p.y)}`).join(' ');
      const closed = pts.length >= 3 ? ' Z' : '';
      return `<path d="${d}${closed}" fill="none" stroke="#475569" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
    })
    .join('\n');

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(2)} ${h.toFixed(2)}" width="${Math.round(w)}" height="${Math.round(h)}">`,
    `<rect width="100%" height="100%" fill="#f8fafc"/>`,
    lineEls,
    polyEls,
    `</svg>`,
  ].join('\n');
}

async function readDxfTextForAsset(assetId: string): Promise<string> {
  const dir = path.resolve(env.UPLOAD_DIR, 'tracing');
  const dxfPath = path.join(dir, `trace-${assetId}.dxf`);
  return fs.readFile(dxfPath, 'utf8');
}

export async function renderDxfTracingView(
  assetId: string,
  visibleLayerNames: string[]
): Promise<{ bytes: Buffer; ext: 'svg'; mime: string }> {
  const dxfText = await readDxfTextForAsset(assetId);
  const parsed = parseDxf(dxfText);
  const meta = await readTracingMeta(assetId);
  const all = meta?.layerNames ?? layerNamesFromDxfText(dxfText);
  let vis = new Set(visibleLayerNames);
  if (vis.size === 0 && all.length > 0) vis = new Set(all);
  const svg = svgFromParsedDxf(parsed, vis);
  return { bytes: Buffer.from(svg, 'utf8'), ext: 'svg', mime: 'image/svg+xml' };
}

export async function convertDxfUpload(buffer: Buffer, assetId: string): Promise<{
  rasterUrl: string;
  rasterMime: string;
  vectorDxfUrl: string;
  layerNames: string[];
  sourcePixelWidth?: number;
  sourcePixelHeight?: number;
}> {
  const dxfText = buffer.toString('utf8');
  let parsed: ParsedDxf;
  try {
    parsed = parseDxf(dxfText);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const e = new Error(`DXF_PARSE_FAILED:${msg}`);
    (e as Error & { code?: string }).code = 'DXF_PARSE_FAILED';
    throw e;
  }

  const dir = path.resolve(env.UPLOAD_DIR, 'tracing');
  await fs.mkdir(dir, { recursive: true });
  const dxfPath = path.join(dir, `trace-${assetId}.dxf`);
  await fs.writeFile(dxfPath, dxfText, 'utf8');

  const layerNames = layerNamesFromDxfText(dxfText);
  await writeTracingMeta(assetId, { layerNames });

  const slug = viewSlug(layerNames);
  const svg = svgFromParsedDxf(parsed, new Set(layerNames));
  const name = `trace-${assetId}-view-${slug}.svg`;
  await fs.writeFile(path.join(dir, name), svg, 'utf8');
  const intrinsic = intrinsicSvgSizePx(svg);
  return {
    rasterUrl: `/uploads/tracing/${name}`,
    rasterMime: 'image/svg+xml',
    vectorDxfUrl: `/uploads/tracing/trace-${assetId}.dxf`,
    layerNames,
    ...(intrinsic ? { sourcePixelWidth: intrinsic.w, sourcePixelHeight: intrinsic.h } : {}),
  };
}

export async function renderDwgTracingView(
  assetId: string,
  visibleLayerNames: string[]
): Promise<{ bytes: Buffer; ext: 'svg' | 'png'; mime: string }> {
  const dir = path.resolve(env.UPLOAD_DIR, 'tracing');
  const dwgPath = path.join(dir, `trace-${assetId}.dwg`);
  try {
    await fs.access(dwgPath);
  } catch {
    return renderDxfTracingView(assetId, visibleLayerNames);
  }
  const buf = await fs.readFile(dwgPath);
  const meta = await readTracingMeta(assetId);
  const all = meta?.layerNames ?? [];
  let vis = new Set(visibleLayerNames);
  if (vis.size === 0 && all.length > 0) {
    vis = new Set(all);
  }
  const doc = DwgReader.readFromStream(toArrayBuffer(buf));
  filterDocumentToVisibleLayers(doc, vis);
  const svg = collectSvgOutput(doc);
  return { bytes: Buffer.from(svg, 'utf8'), ext: 'svg', mime: 'image/svg+xml' };
}

export async function convertDwgUpload(buffer: Buffer, assetId: string): Promise<{
  rasterUrl: string;
  rasterMime: string;
  vectorDxfUrl: string;
  layerNames: string[];
  sourcePixelWidth?: number;
  sourcePixelHeight?: number;
}> {
  const dir = path.resolve(env.UPLOAD_DIR, 'tracing');
  await fs.mkdir(dir, { recursive: true });
  const dwgPath = path.join(dir, `trace-${assetId}.dwg`);
  await fs.writeFile(dwgPath, buffer);

  let doc: CadDocument;
  try {
    doc = DwgReader.readFromStream(toArrayBuffer(buffer));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const e = new Error(`DWG_OPEN_FAILED:${msg}`);
    (e as Error & { code?: string }).code = 'DWG_OPEN_FAILED';
    throw e;
  }

  const dxfText = emitDxfAscii(doc);
  const dxfPath = path.join(dir, `trace-${assetId}.dxf`);
  await fs.writeFile(dxfPath, dxfText, 'utf8');

  const layerNames = listLayerNamesFromDocument(doc);
  await writeTracingMeta(assetId, { layerNames });

  // Vector SVG underlay so per-layer visibility can be re-rendered (embedded
  // DWG PNG previews cannot be filtered by layer without a raster pipeline).
  const slug = viewSlug(layerNames);
  const svg = collectSvgOutput(doc);
  const name = `trace-${assetId}-view-${slug}.svg`;
  await fs.writeFile(path.join(dir, name), svg, 'utf8');
  const intrinsic = intrinsicSvgSizePx(svg);
  return {
    rasterUrl: `/uploads/tracing/${name}`,
    rasterMime: 'image/svg+xml',
    vectorDxfUrl: `/uploads/tracing/trace-${assetId}.dxf`,
    layerNames,
    ...(intrinsic
      ? { sourcePixelWidth: intrinsic.w, sourcePixelHeight: intrinsic.h }
      : {}),
  };
}
