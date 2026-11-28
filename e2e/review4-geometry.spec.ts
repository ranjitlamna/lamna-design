import { test, expect } from '@playwright/test';
import { inflateRawSync, inflateSync } from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { loginLive } from './helpers/live-api';

const designId = 'cmwtm7vu200011530c9kxkrid';
const reportDir = path.join(process.cwd(), 'qa', 'reports');
const reportPath = path.join(reportDir, 'review4-geometry.json');

type Point = { x: number; y: number };
type Wall = { id: string; start: Point; end: Point; thickness?: number };
type Door = { id: string; wallId?: string; position?: number; width?: number };
type Filler = { id: string; position?: { x: number; y: number }; width?: number; depth?: number };
type Module = {
  id: string;
  x: number;
  y: number;
  width: number;
  depth: number;
  mechanismNote?: string;
  installationDetail?: string;
  innerFinish?: string;
};
type Worktop = { id: string; polygon?: Point[]; fixingInstruction?: string; retainedSlabMm?: number; insetFromFrontMm?: number };
type Room = { id: string; walls: Wall[]; doors?: Door[]; fillers?: Filler[]; modules?: Module[]; worktops?: Worktop[]; servicePoints?: Array<{ id: string; note?: string }> };

function wallLength(wall: Wall) {
  return Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y);
}

function dxfLines(text: string) {
  const rows = text.split(/\r?\n/);
  const tags: Array<{ code: number; value: string }> = [];
  for (let i = 0; i < rows.length - 1; i += 2) {
    const code = Number(rows[i]?.trim());
    if (!Number.isInteger(code)) continue;
    tags.push({ code, value: (rows[i + 1] ?? '').trim() });
  }
  const lines: Array<{ x1: number; y1: number; x2: number; y2: number; length: number }> = [];
  for (let i = 0; i < tags.length; i++) {
    if (tags[i]?.code !== 0 || tags[i]?.value !== 'LINE') continue;
    const entity: Record<number, number> = {};
    for (let j = i + 1; j < tags.length && tags[j]?.code !== 0; j++) {
      const code = tags[j]!.code;
      if (entity[code] === undefined) entity[code] = Number(tags[j]!.value);
    }
    const x1 = entity[10];
    const y1 = entity[20];
    const x2 = entity[11];
    const y2 = entity[21];
    if ([x1, y1, x2, y2].every((n) => typeof n === 'number' && Number.isFinite(n))) {
      lines.push({ x1: x1!, y1: y1!, x2: x2!, y2: y2!, length: Math.hypot(x2! - x1!, y2! - y1!) });
    }
  }
  return lines;
}

function pdfText(file: string) {
  const raw = readFileSync(file);
  const latin = raw.toString('latin1');
  const parts = [latin];
  const re = /stream\r?\n([\s\S]*?)endstream/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(latin))) {
    const bytes = Buffer.from(match[1] ?? '', 'latin1');
    try { parts.push(inflateSync(bytes).toString('latin1')); } catch { /* not zlib */ }
    try { parts.push(inflateRawSync(bytes).toString('latin1')); } catch { /* not raw */ }
  }
  return parts.join('\n');
}

function scaleBarMm(text: string) {
  const points = 20 * 72 / 25.4;
  const lengths: number[] = [];
  const re = /([\d.]+)\s+([\d.]+)\s+m\s+([\d.]+)\s+([\d.]+)\s+l/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    const x1 = Number(match[1]);
    const y1 = Number(match[2]);
    const x2 = Number(match[3]);
    const y2 = Number(match[4]);
    lengths.push(Math.hypot(x2 - x1, y2 - y1));
  }
  return lengths.filter((n) => Math.abs(n - points) < 0.6);
}

test('@live review 4 final geometry export', async ({ page }) => {
  test.setTimeout(120_000);
  mkdirSync(reportDir, { recursive: true });
  const report: Record<string, unknown> = { designId };
  await loginLive(page);
  await page.goto(`/design/${designId}`);
  await page.getByRole('button', { name: 'Plan (1)' }).waitFor({ timeout: 30_000 });
  const saved = await page.request.get(`/api/v1/designs/${designId}`);
  expect(saved.ok()).toBeTruthy();
  const body = await saved.json() as { state?: { rooms?: Room[] } };
  const room = body.state?.rooms?.[0];
  expect(room, 'saved room').toBeTruthy();
  const walls = room!.walls.map((wall) => ({
    id: wall.id,
    start: wall.start,
    end: wall.end,
    lengthMm: Math.round(wallLength(wall) * 10) / 10,
  }));
  report.walls = walls;
  expect(walls.some((wall) => Math.abs(wall.lengthMm - 5400) < 1)).toBeTruthy();
  expect(walls.some((wall) => Math.abs(wall.lengthMm - 4000) < 1)).toBeTruthy();

  const dxf = await page.request.get(`/api/v1/designs/${designId}/dxf`);
  expect(dxf.ok()).toBeTruthy();
  const dxfText = await dxf.text();
  const dxfPath = path.join(reportDir, 'review4-5400.dxf');
  writeFileSync(dxfPath, dxfText);
  expect(dxfText).toMatch(/\$INSUNITS\n70\n4\n/);
  const lines = dxfLines(dxfText);
  report.dxfBytes = Buffer.byteLength(dxfText);
  for (const wall of walls) {
    const startY = -wall.start.y;
    const endY = -wall.end.y;
    const match = lines.some((line) =>
      Math.abs(line.length - wall.lengthMm) < 1
      && (
        (Math.abs(line.x1 - wall.start.x) < 1 && Math.abs(line.y1 - startY) < 1
          && Math.abs(line.x2 - wall.end.x) < 1 && Math.abs(line.y2 - endY) < 1)
        || (Math.abs(line.x1 - wall.end.x) < 1 && Math.abs(line.y1 - endY) < 1
          && Math.abs(line.x2 - wall.start.x) < 1 && Math.abs(line.y2 - startY) < 1)
      ),
    );
    expect(match, `DXF endpoint match for wall ${wall.id} ${wall.lengthMm}`).toBeTruthy();
  }

  const doors = room!.doors ?? [];
  report.doors = doors.map((door) => ({ id: door.id, wallId: door.wallId, offsetAlongWallMm: door.position, widthMm: door.width }));
  const fillers = room!.fillers ?? [];
  report.fillers = fillers.map((filler) => ({ id: filler.id, position: filler.position, width: filler.width, depth: filler.depth }));
  const worktops = room!.worktops ?? [];
  report.worktops = worktops.map((top) => ({
    id: top.id,
    fixing: top.fixingInstruction,
    retainedSlabMm: top.retainedSlabMm,
    insetFromFrontMm: top.insetFromFrontMm,
    polygon: top.polygon,
  }));
  const tracked = (room!.modules ?? []).filter((mod) => mod.mechanismNote === 'wardrobe track' || mod.installationDetail === 'shoe storage');
  report.wardrobe = tracked.map((mod) => {
    const nearest = walls.reduce((best, wall) => Math.min(best, Math.hypot(mod.x - wall.start.x, mod.y - wall.start.y)), Infinity);
    return {
      id: mod.id,
      x: mod.x,
      y: mod.y,
      width: mod.width,
      depth: mod.depth,
      mechanism: mod.mechanismNote,
      installationDetail: mod.installationDetail,
      insideFinish: mod.innerFinish,
      clearanceToNearestWallStartMm: Math.round(nearest * 10) / 10,
    };
  });
  report.serviceNotes = (room!.servicePoints ?? []).map((point) => point.note);
  expect(fillers.length).toBeGreaterThan(0);
  expect(worktops.some((top) => top.fixingInstruction === 'inset sink')).toBeTruthy();
  expect(tracked.some((mod) => mod.mechanismNote === 'wardrobe track')).toBeTruthy();
  writeFileSync(reportPath, JSON.stringify(report, null, 2));

  await page.getByTestId('sketchup-toolbar-outputs').click();
  await page.getByRole('button', { name: 'Outputs hub' }).click();
  const publish = page.getByTestId('publish-drawing-set');
  await publish.scrollIntoViewIfNeeded();
  await expect(publish).toBeVisible();
  const downloadPromise = page.waitForEvent('download', { timeout: 90_000 });
  await publish.click();
  const download = await downloadPromise;
  const pdfPath = path.join(reportDir, 'review4-gfc.pdf');
  await download.saveAs(pdfPath);
  const text = pdfText(pdfPath);
  const bars = scaleBarMm(text);
  report.gfcBytes = readFileSync(pdfPath).length;
  report.gfcHasShoe = text.includes('shoe storage');
  report.gfcHasTrack = text.includes('wardrobe track');
  report.gfcHasService = text.includes('electrical service');
  report.gfcHasSink = text.includes('inset sink');
  report.gfcHasWhite = text.includes('White');
  report.gfcHasFitterBlank = text.includes('Fitter sign-off: ________');
  report.gfcSigned = /Fitter sign-off: [^_\s]/.test(text);
  report.gfcScale150 = text.includes('1:50');
  report.metreControlCount = bars.length;
  report.metreControlMm = bars.length ? 20 : null;
  writeFileSync(reportPath, JSON.stringify(report, null, 2));
  expect(report.gfcHasShoe).toBe(true);
  expect(report.gfcHasTrack).toBe(true);
  expect(report.gfcHasService).toBe(true);
  expect(report.gfcHasSink).toBe(true);
  expect(report.gfcHasFitterBlank).toBe(true);
  expect(report.gfcSigned).toBe(false);
  expect(report.gfcScale150).toBe(true);
  expect(bars.length).toBeGreaterThan(0);

  const browser = page.context().browser();
  const fresh = await browser!.newContext();
  const other = await fresh.newPage();
  await loginLive(other);
  await other.goto(`/design/${designId}`);
  await other.getByRole('button', { name: 'Plan (1)' }).waitFor({ timeout: 30_000 });
  const reopened = await other.request.get(`/api/v1/designs/${designId}`);
  const again = await reopened.json() as { state?: { rooms?: Room[] } };
  const reopenedWalls = (again.state?.rooms?.[0]?.walls ?? []).map(wallLength);
  expect(reopenedWalls.some((length) => Math.abs(length - 5400) < 1)).toBeTruthy();
  report.reopened5400 = true;
  writeFileSync(reportPath, JSON.stringify(report, null, 2));
  await fresh.close();
});
