import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';
import { parseDxf } from '@lamna/dwg';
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

export async function renderDwgTracingView(
  assetId: string,
  visibleLayerNames: string[]
): Promise<{ bytes: Buffer; ext: 'svg' | 'png'; mime: string }> {
  const dir = path.resolve(env.UPLOAD_DIR, 'tracing');
  const dwgPath = path.join(dir, `trace-${assetId}.dwg`);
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
