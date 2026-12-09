import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { loginLive } from './helpers/live-api';

const reportDir = path.resolve('qa/reports');
const reportPath = path.join(reportDir, 'review3-remaining.json');

test.describe('@live review 3 remaining evidence', () => {
  test('blank design, resized wall, DXF, site notes, reopen, billing', async ({ page }) => {
    test.setTimeout(240_000);
    const stamp = Date.now();
    const designName = `Review3 apartment ${stamp}`;
    const report: Record<string, unknown> = {
      designName,
      preservedQaDesign: 'cmwawuawy000115d01hcqhm3g',
      loggedOut: false,
    };
    mkdirSync(reportDir, { recursive: true });
    const save = () => writeFileSync(reportPath, JSON.stringify(report, null, 2));

    try {
      await loginLive(page);
      const project = page.locator('section').first().locator('li').first();
      await project.waitFor({ timeout: 20_000 });
      await project.click();
      const create = page.getByRole('button', { name: '+ New design' });
      await expect(create).toBeEnabled();
      await create.click();
      await page.getByRole('button', { name: /Blank design/ }).click();
      await page.getByRole('button', { name: 'Continue' }).click();
      await page.locator('#design-name').fill(designName);
      await page.getByRole('button', { name: 'Create design' }).click();
      await page.waitForURL(/\/design\//, { timeout: 30_000 });
      const designId = page.url().split('/design/')[1]?.split(/[?#]/)[0] ?? '';
      report.designId = designId;
      expect(designId, 'new design id').toBeTruthy();
      expect(designId).not.toBe('cmwawuawy000115d01hcqhm3g');

      await page.getByRole('button', { name: /^Walls\b/ }).click({ timeout: 20_000 });
      const centre = page.getByRole('spinbutton', { name: /Centreline|Chord/ });
      await centre.fill('5200');
      await centre.press('Enter');
      const blocked = page.getByText('That lock does not close the room.');
      await expect.poll(async () => {
        if (await blocked.count()) return 'blocked';
        const saved = await page.request.get(`/api/v1/designs/${designId}`);
        const text = await saved.text();
        report.lastSaveStatus = saved.status();
        return text.includes('5200') ? 'saved' : 'pending';
      }, { timeout: 30_000 }).toBe('saved');

      await palette(page, 'Rooms panel', /Toggle Rooms panel/);
      await page.getByRole('button', { name: 'New room' }).locator('xpath=ancestor::div[1]').getByText('Room', { exact: true }).click();
      await page.getByLabel('Service kind').selectOption('socket');
      await page.getByLabel('Service height').fill('450');
      await page.getByLabel('Service note').fill('electrical service');
      await page.getByRole('button', { name: 'Add service point' }).click();
      await page.getByRole('button', { name: 'Suggest decor row (longest wall)' }).click();
      await palette(page, 'Outliner panel', /Toggle Outliner panel/);
      const moduleButton = page.locator('[data-testid^="outliner-module-"]').first();
      await moduleButton.waitFor({ timeout: 15_000 });
      await moduleButton.click();
      await page.getByLabel(/Installation detail/).fill('shoe storage');
      await page.getByLabel(/Installation detail/).blur();
      await page.getByTestId('module-mechanism').fill('wardrobe track');
      await page.getByTestId('module-inside-finish').fill('White');
      await page.getByTestId('module-inside-finish').blur();

      await placeOnPlan(page, 'Door');
      await placeOnPlan(page, 'Filler');
      await placeOnPlan(page, 'Worktop');

      await expect.poll(async () => {
        const saved = await page.request.get(`/api/v1/designs/${designId}`);
        const body = await saved.json() as { state?: DesignBody };
        const state = body.state;
        const notes = JSON.stringify(state ?? {});
        return notes.includes('electrical service') && notes.includes('wardrobe track') && notes.includes('White') && notes.includes('shoe storage');
      }, { timeout: 30_000 }).toBeTruthy();

      const saved = await page.request.get(`/api/v1/designs/${designId}`);
      expect(saved.ok()).toBeTruthy();
      const body = await saved.json() as { state?: DesignBody };
      const state = body.state;
      const room = state?.rooms?.[0];
      const walls = room?.walls ?? [];
      report.roomId = room?.id;
      report.wallIds = walls.map((wall) => wall.id);
      report.doorIds = (room?.doors ?? []).map((door) => door.id);
      report.moduleIds = (room?.modules ?? []).map((mod) => mod.id);
      report.fillerIds = (room?.fillers ?? []).map((filler) => filler.id);
      report.worktopIds = (room?.worktops ?? []).map((top) => top.id);
      report.servicePointIds = (room?.servicePoints ?? []).map((point) => point.id);
      const lengths = walls.map((wall) => Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y));
      report.wallLengthsMm = lengths.map((n) => Math.round(n * 10) / 10);
      expect(lengths.some((n) => Math.abs(n - 5200) < 1), `room ${room?.id} walls ${report.wallIds}`).toBeTruthy();

      const dxf = await page.request.get(`/api/v1/designs/${designId}/dxf`);
      expect(dxf.ok()).toBeTruthy();
      const dxfText = await dxf.text();
      expect(dxfText).toMatch(/\$INSUNITS\n70\n4\n/);
      const dxfLengths = dxfLineLengths(dxfText);
      report.dxfLineLengthsMm = dxfLengths.map((n) => Math.round(n * 10) / 10);
      for (const length of lengths) {
        expect(
          dxfLengths.some((drawn) => Math.abs(drawn - length) < 1),
          `room ${room?.id} wall ${length} mm missing from DXF lines ${report.dxfLineLengthsMm}`,
        ).toBeTruthy();
      }
      save();

      await palette(page, 'Outputs hub', /Toggle Outputs hub panel/);
      const downloadPromise = page.waitForEvent('download', { timeout: 90_000 }).catch(() => null);
      await page.getByTestId('publish-drawing-set').click();
      const download = await downloadPromise;
      if (download) {
        const pdfPath = path.join(reportDir, 'review3-gfc.pdf');
        await download.saveAs(pdfPath);
        const raw = readFileSync(pdfPath).toString('latin1');
        report.gfcBytes = readFileSync(pdfPath).length;
        report.gfcHasFitterBlank = raw.includes('Fitter sign-off: ________');
        report.gfcHasShoe = raw.includes('shoe storage');
        report.gfcHasTrack = raw.includes('wardrobe track');
        report.gfcHasService = raw.includes('electrical service');
        report.gfcSigned = /Fitter sign-off: [^_\s]/.test(raw);
      } else {
        report.gfc = 'no download';
      }
      expect(report.gfcSigned, 'fitter line stays blank').not.toBe(true);

      const browser = page.context().browser();
      expect(browser).toBeTruthy();
      const fresh = await browser!.newContext();
      const other = await fresh.newPage();
      await loginLive(other);
      await other.goto(`/design/${designId}`);
      await other.getByRole('button', { name: /^Walls\b/ }).click({ timeout: 20_000 });
      await expect(other.getByRole('spinbutton', { name: /Centreline|Chord/ })).toHaveValue(/5200/);
      report.reopenedInFreshClient = true;
      await fresh.close();

      await page.goto('/admin/billing');
      const billingHeading = page.getByRole('heading', { name: 'Billing & subscription' });
      if (await billingHeading.count()) {
        const january = page.getByText('The 31 January 2027 decision does not include a live charge.');
        report.billingSentence = await january.count() > 0;
        if (await january.count()) await expect(january).toBeVisible();
        else report.billingPage = (await page.locator('main').innerText()).slice(0, 500);
      } else {
        report.billingPage = page.url();
      }

      await page.goto('/admin/users');
      const invite = page.locator('form').filter({ hasText: 'Invite a designer' });
      if (await invite.count()) {
        const email = `review3-${stamp}@example.com`;
        report.invitationEmail = email;
        await invite.locator('input[name="firstName"]').fill('Review');
        await invite.locator('input[name="lastName"]').fill('Three');
        await invite.locator('input[name="email"]').fill(email);
        await invite.locator('input[name="phone"]').fill(`9${String(stamp).slice(-9)}`);
        await invite.getByRole('button', { name: 'Send invitation' }).click();
        const status = invite.getByRole('status');
        await expect(status).not.toHaveText('', { timeout: 20_000 });
        report.invitation = (await status.innerText()).trim();
      } else {
        report.invitation = `form not shown at ${page.url()}`;
      }
      expect(page.url()).not.toContain('logout');
      save();
    } finally {
      save();
    }
  });
});

test('@live openings, catalogue array, sink fields, and billing text', async ({ page }) => {
  test.setTimeout(240_000);
  const designId = 'cmwtm7vu200011530c9kxkrid';
  const extra: Record<string, unknown> = {};
  const save = () => {
    const prior = JSON.parse(readFileSync(reportPath, 'utf8')) as Record<string, unknown>;
    writeFileSync(reportPath, JSON.stringify({ ...prior, followUp: extra }, null, 2));
  };
  try {
    await loginLive(page);
    await page.goto(`/design/${designId}`);
    await page.getByRole('button', { name: 'Plan (1)' }).click({ timeout: 20_000 });
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: /Zoom extents/ }).first().click();
    const before = await page.request.get(`/api/v1/designs/${designId}`);
    const state = ((await before.json()) as { state?: DesignBody }).state;
    const room = state?.rooms?.[0];
    expect(room).toBeTruthy();
    const canvas = await largestCanvas(page);
    const cam = planCamera(room!, { width: canvas.width, height: canvas.height });
    const wall = room!.walls[0]!;
    const mid = { x: (wall.start.x + wall.end.x) / 2, y: (wall.start.y + wall.end.y) / 2 };
    const at = (world: { x: number; y: number }) => ({
      x: canvas.x + world.x * cam.scale + cam.offsetX,
      y: canvas.y + world.y * cam.scale + cam.offsetY,
    });
    extra.wallClick = at(mid);
    extra.camera = cam;
    await page.screenshot({ path: path.join(reportDir, 'exploratory', 'review3-plan.png') });
    await page.getByRole('button', { name: 'Door (D)' }).click();
    const doorAt = at(mid);
    await page.mouse.move(doorAt.x, doorAt.y);
    await page.waitForTimeout(200);
    await page.mouse.click(doorAt.x, doorAt.y);
    await palette(page, 'Filler', /^Filler\b/);
    const inside = at({ x: (wall.start.x + wall.end.x) / 2, y: 2000 });
    await page.mouse.click(inside.x, inside.y);
    await page.getByTestId('sketchup-toolbar-build').click();
    await page.getByTestId('sketchup-place-kitchen-run').click();
    extra.catalogAdded = 'Place kitchen run';

    const firstModule = room!.modules?.[0];
    if (firstModule) {
      await page.getByRole('button', { name: 'Select (Space)' }).first().click();
      const moduleAt = at({ x: firstModule.x + firstModule.width / 2, y: firstModule.y + firstModule.depth / 2 });
      await page.mouse.click(moduleAt.x, moduleAt.y);
    }
    await page.getByRole('button', { name: 'More tools' }).click();
    await page.getByTestId('sketchup-pattern-array').click();
    const arrayDialog = page.getByRole('dialog');
    await arrayDialog.getByRole('spinbutton', { name: 'Columns (total)' }).fill('2');
    await arrayDialog.getByRole('spinbutton', { name: 'Rows (total)' }).fill('1');
    await arrayDialog.getByRole('button', { name: 'Apply' }).click();

    const started = Date.now();
    let base: NonNullable<NonNullable<DesignBody['rooms']>[number]['modules']>[number] | undefined;
    while (Date.now() - started < 22_000) {
      const saved = await page.request.get(`/api/v1/designs/${designId}`);
      const body = ((await saved.json()) as { state?: DesignBody }).state?.rooms?.[0];
      extra.doorIds = (body?.doors ?? []).map((door) => door.id);
      extra.fillerIds = (body?.fillers ?? []).map((filler) => filler.id);
      extra.moduleCount = body?.modules?.length ?? 0;
      base = body?.modules?.find((mod) => mod.type === 'base' || mod.type === 'corner');
      if ((extra.doorIds as string[]).length > 0 && (extra.fillerIds as string[]).length > 0 && base) break;
      await page.waitForTimeout(1000);
    }
    expect((extra.doorIds as string[]).length, JSON.stringify(extra.wallClick)).toBeGreaterThan(0);
    expect((extra.fillerIds as string[]).length).toBeGreaterThan(0);
    extra.baseModuleId = base?.id ?? null;
    if (base) {
      await palette(page, 'Worktop', /^Worktop\b/);
      const topAt = at({ x: base.x + base.width / 2, y: base.y + base.depth / 2 });
      await page.mouse.click(topAt.x, topAt.y);
      const slabWait = Date.now();
      while (Date.now() - slabWait < 12_000) {
        const saved = await page.request.get(`/api/v1/designs/${designId}`);
        const body = ((await saved.json()) as { state?: DesignBody }).state?.rooms?.[0];
        extra.worktopIds = (body?.worktops ?? []).map((top) => top.id);
        if ((extra.worktopIds as string[]).length > 0) {
          await page.getByRole('button', { name: 'Select (Space)' }).first().click();
          const corner = body?.worktops?.[0]?.polygon?.[0];
          if (corner) await page.mouse.click(at(corner).x, at(corner).y);
          const slab = page.getByRole('spinbutton', { name: /Retained slab/ });
          if (await slab.count()) {
            await slab.fill('40');
            await slab.press('Enter');
            await page.getByRole('spinbutton', { name: /Inset from front/ }).fill('50');
            await page.getByLabel('Fixing instruction').fill('inset sink');
            extra.sinkDetail = 'inset sink';
          }
          break;
        }
        await page.waitForTimeout(1000);
      }
    }

    await page.getByRole('button', { name: 'Select (Space)' }).first().click();
    await page.mouse.click(canvas.x + 12, canvas.y + 12);
    await page.getByRole('button', { name: /^Walls\b/ }).click();
    const centre = page.getByRole('spinbutton', { name: /Centreline|Chord/ });
    await centre.fill('5400');
    await centre.press('Enter');
    const doorBefore = [...(extra.doorIds as string[])];
    await expect.poll(async () => {
      const saved = await page.request.get(`/api/v1/designs/${designId}`);
      const body = ((await saved.json()) as { state?: DesignBody }).state?.rooms?.[0];
      const lengths = (body?.walls ?? []).map((item) => Math.hypot(item.end.x - item.start.x, item.end.y - item.start.y));
      const doors = (body?.doors ?? []).map((door) => door.id);
      extra.lengthsAfterDoor = lengths.map((n) => Math.round(n));
      extra.doorsAfterResize = doors;
      return lengths.some((n) => Math.abs(n - 5400) < 1) && doorBefore.every((id) => doors.includes(id));
    }, { timeout: 25_000 }).toBeTruthy();

    await page.goto('/admin/billing');
    await page.getByRole('heading').first().waitFor({ timeout: 15_000 });
    extra.billingText = (await page.locator('body').innerText()).slice(0, 700);
    await page.goto('/admin/users');
    await page.getByRole('heading').first().waitFor({ timeout: 15_000 });
    extra.usersText = (await page.locator('body').innerText()).slice(0, 700);
    const invite = page.locator('form').filter({ hasText: 'Invite a designer' });
    if (await invite.count()) {
      const email = `review3-follow@example.com`;
      await invite.locator('input[name="firstName"]').fill('Review');
      await invite.locator('input[name="lastName"]').fill('Follow');
      await invite.locator('input[name="email"]').fill(email);
      await invite.locator('input[name="phone"]').fill('9000000011');
      await invite.getByRole('button', { name: 'Send invitation' }).click();
      extra.invitation = (await invite.getByRole('status').innerText()).trim();
    }
    save();
  } finally {
    save();
  }
});

test('@live republish drawing set after the sink detail', async ({ page }) => {
  test.setTimeout(120_000);
  const designId = 'cmwtm7vu200011530c9kxkrid';
  await loginLive(page);
  await page.goto(`/design/${designId}`);
  await page.getByRole('button', { name: 'Plan (1)' }).waitFor({ timeout: 20_000 });
  await page.getByTestId('sketchup-toolbar-outputs').click();
  await page.getByRole('button', { name: 'Outputs hub' }).click();
  const downloadPromise = page.waitForEvent('download', { timeout: 90_000 });
  await page.getByTestId('publish-drawing-set').click();
  const download = await downloadPromise;
  const pdfPath = path.join(reportDir, 'review3-gfc.pdf');
  await download.saveAs(pdfPath);
  const raw = readFileSync(pdfPath).toString('latin1');
  const prior = JSON.parse(readFileSync(reportPath, 'utf8')) as Record<string, unknown>;
  prior.gfcBytes = readFileSync(pdfPath).length;
  prior.gfcHasFitterBlank = raw.includes('Fitter sign-off: ________');
  prior.gfcHasShoe = raw.includes('shoe storage');
  prior.gfcHasTrack = raw.includes('wardrobe track');
  prior.gfcHasService = raw.includes('electrical service');
  prior.gfcHasSink = raw.includes('inset sink');
  prior.gfcSigned = /Fitter sign-off: [^_\s]/.test(raw);
  writeFileSync(reportPath, JSON.stringify(prior, null, 2));
  expect(prior.gfcHasFitterBlank).toBe(true);
  expect(prior.gfcSigned).toBe(false);
});

test('@live catalog base and inset sink', async ({ page }) => {
  test.setTimeout(120_000);
  const designId = 'cmwtm7vu200011530c9kxkrid';
  const sink: Record<string, unknown> = {};
  const save = () => {
    const prior = JSON.parse(readFileSync(reportPath, 'utf8')) as Record<string, unknown>;
    prior.sink = sink;
    writeFileSync(reportPath, JSON.stringify(prior, null, 2));
  };
  try {
    await loginLive(page);
    await page.goto(`/design/${designId}`);
    await page.getByRole('button', { name: 'Plan (1)' }).click({ timeout: 20_000 });
    const existing = await page.request.get(`/api/v1/designs/${designId}`);
    const existingRoom = ((await existing.json()) as { state?: DesignBody }).state?.rooms?.[0];
    if (!existingRoom?.worktops?.length) {
      await palette(page, 'Catalog panel', /Toggle Catalog panel/);
      const search = page.getByPlaceholder('Search…');
      await search.waitFor({ timeout: 10_000 });
      await search.fill('base');
      const add = page.locator('button[title="Add to room origin"]').first();
      await add.waitFor({ timeout: 10_000 });
      sink.catalogName = (await add.innerText()).replace(/\s+/g, ' ').slice(0, 120);
      await add.click();
    } else {
      sink.catalogName = 'worktop already on the design';
    }
    let baseId = '';
    const started = Date.now();
    while (Date.now() - started < 20_000) {
      const saved = await page.request.get(`/api/v1/designs/${designId}`);
      const room = ((await saved.json()) as { state?: DesignBody }).state?.rooms?.[0];
      sink.fillerIds = (room?.fillers ?? []).map((filler) => filler.id);
      const base = room?.modules?.find((mod) => mod.type === 'base' || mod.type === 'corner');
      if (base) {
        baseId = base.id;
        break;
      }
      await page.waitForTimeout(1000);
    }
    expect(baseId, String(sink.catalogName)).toBeTruthy();
    await page.getByRole('button', { name: /Zoom extents/ }).first().click();
    await page.waitForTimeout(300);
    const canvas = await largestCanvas(page);
    const roomRes = await page.request.get(`/api/v1/designs/${designId}`);
    const room = ((await roomRes.json()) as { state?: DesignBody }).state!.rooms![0]!;
    const cam = planCamera(room, { width: canvas.width, height: canvas.height });
    const at = (world: { x: number; y: number }) => ({
      x: canvas.x + world.x * cam.scale + cam.offsetX,
      y: canvas.y + world.y * cam.scale + cam.offsetY,
    });
    const base = room.modules!.find((mod) => mod.id === baseId)!;
    await palette(page, 'Worktop', /^Worktop\b/);
    const centre = at({ x: base.x + base.width / 2, y: base.y + base.depth / 2 });
    await page.mouse.click(centre.x, centre.y);
    const slabWait = Date.now();
    while (Date.now() - slabWait < 15_000) {
      const saved = await page.request.get(`/api/v1/designs/${designId}`);
      const body = ((await saved.json()) as { state?: DesignBody }).state?.rooms?.[0];
      const top = body?.worktops?.[0];
      const pts = top?.polygon ?? [];
      if (pts.length >= 3) {
        const centroid = {
          x: pts.reduce((sum, point) => sum + point.x, 0) / pts.length,
          y: pts.reduce((sum, point) => sum + point.y, 0) / pts.length,
        };
        const edgeMids = pts.map((point, index) => {
          const next = pts[(index + 1) % pts.length]!;
          return { x: (point.x + next.x) / 2, y: (point.y + next.y) / 2 };
        });
        sink.worktopCentroid = centroid;
        await page.getByRole('button', { name: 'Select (Space)' }).first().click();
        const slab = page.getByRole('spinbutton', { name: /Retained slab/ });
        for (const point of [centroid, ...edgeMids]) {
          const hit = at(point);
          await page.mouse.click(hit.x, hit.y);
          if (await slab.isVisible().catch(() => false)) break;
        }
        await slab.waitFor({ timeout: 3_000 });
        await slab.fill('40');
        await slab.press('Enter');
        await page.getByRole('spinbutton', { name: /Inset from front/ }).fill('50');
        await page.getByLabel('Fixing instruction').fill('inset sink');
        await page.getByLabel('Fixing instruction').blur();
        sink.worktopId = top.id;
        break;
      }
      await page.waitForTimeout(1000);
    }
    await expect.poll(async () => {
      const saved = await page.request.get(`/api/v1/designs/${designId}`);
      return (await saved.text()).includes('inset sink');
    }, { timeout: 20_000 }).toBeTruthy();
    sink.saved = true;
    save();
  } finally {
    save();
  }
});

async function palette(page: Page, query: string, option: RegExp) {
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  const input = page.getByPlaceholder('Type a command, tool, or jump…');
  await input.waitFor({ state: 'visible', timeout: 8_000 });
  await input.fill(query);
  await page.getByRole('option', { name: option }).first().click();
}

async function placeOnPlan(page: Page, tool: string) {
  await palette(page, tool, new RegExp(`^${tool}\\b`));
  const canvas = page.locator('canvas').first();
  const box = await canvas.boundingBox();
  if (!box) return;
  const points = [
    [0.5, 0.72],
    [0.3, 0.5],
    [0.7, 0.4],
  ];
  for (const [x, y] of points) {
    await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
  }
}

function dxfLineLengths(text: string): number[] {
  const rows = text.split(/\r?\n/);
  const tags: Array<{ code: number; value: string }> = [];
  for (let i = 0; i < rows.length - 1; i += 2) {
    const code = Number(rows[i]?.trim());
    if (!Number.isInteger(code)) continue;
    tags.push({ code, value: (rows[i + 1] ?? '').trim() });
  }
  const lengths: number[] = [];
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
      lengths.push(Math.hypot(x2! - x1!, y2! - y1!));
    }
  }
  return lengths;
}

async function largestCanvas(page: Page) {
  const boxes = await page.locator('canvas').evaluateAll((nodes) =>
    nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    }),
  );
  return boxes.sort((a, b) => b.width * b.height - a.width * a.height)[0]!;
}

function planCamera(
  room: NonNullable<DesignBody['rooms']>[number],
  viewport: { width: number; height: number },
) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const grow = (x: number, y: number) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  for (const wall of room.walls) {
    grow(wall.start.x, wall.start.y);
    grow(wall.end.x, wall.end.y);
  }
  for (const mod of room.modules ?? []) {
    grow(mod.x, mod.y);
    grow(mod.x + mod.width, mod.y + mod.depth);
  }
  const margin = 0.1;
  const padX = (maxX - minX) * margin;
  const padY = (maxY - minY) * margin;
  const worldW = Math.max(maxX + padX - (minX - padX), 500);
  const worldH = Math.max(maxY + padY - (minY - padY), 500);
  const scale = Math.min(viewport.width / worldW, viewport.height / worldH);
  const cx = (minX - padX + maxX + padX) / 2;
  const cy = (minY - padY + maxY + padY) / 2;
  return {
    scale,
    offsetX: viewport.width / 2 - cx * scale,
    offsetY: viewport.height / 2 - cy * scale,
  };
}

interface DesignBody {
  rooms?: Array<{
    id: string;
    walls: Array<{ id: string; start: { x: number; y: number }; end: { x: number; y: number } }>;
    doors?: Array<{ id: string; wallId?: string }>;
    modules?: Array<{ id: string; type?: string; x: number; y: number; width: number; depth: number }>;
    fillers?: Array<{ id: string }>;
    worktops?: Array<{ id: string; polygon?: Array<{ x: number; y: number }> }>;
    servicePoints?: Array<{ id: string }>;
  }>;
}
