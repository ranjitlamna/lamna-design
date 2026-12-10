import { expect, test } from './support/base-test';
import { WALKTHROUGH_DESIGN_ID, walkthroughDesignPayload } from './fixtures/walkthrough-design';
import { setupPresenceWsRelay } from './helpers/presence-ws-mock';
import { mockPersistedDesign } from './support/persistence-mocks';
import {
  blockOnboardingTour,
  login,
  openWalkthroughDesign,
  setupAuthMocks,
  setupDesignApiFallback,
  setupWalkthroughDesignMocks,
} from './helpers/mock-api';

async function openCabinetMaterials(page: import('@playwright/test').Page) {
  const accordion = page.getByTestId('sketchup-tray-materials');
  if (await accordion.getAttribute('aria-expanded') === 'false') await accordion.click();
  const back = page.getByRole('button', { name: 'Back to cabinet materials', exact: true });
  if (await back.isVisible()) await back.click();
}

async function openFinishOverrides(page: import('@playwright/test').Page) {
  await openCabinetMaterials(page);
  const summary = page.getByText('Cabinet finish overrides', { exact: true });
  if (!(await summary.evaluate(node => node.parentElement?.hasAttribute('open')))) await summary.click();
}

async function openSwatches(page: import('@playwright/test').Page) {
  const accordion = page.getByTestId('sketchup-tray-materials');
  if (await accordion.getAttribute('aria-expanded') === 'false') await accordion.click();
  const library = page.getByRole('button', { name: 'Project stock and swatches', exact: true });
  if (await library.isVisible()) await library.click();
}

test.describe('Infurnia P2 Design surfaces (D6/K2/K3/K5)', () => {
  test.setTimeout(90_000);

  test.beforeEach(async ({ page, context }) => {
    await setupPresenceWsRelay(context);
    await blockOnboardingTour(page);
    await setupAuthMocks(page);
    await setupDesignApiFallback(page);
    await setupWalkthroughDesignMocks(page);
  });

  test('Inspector expands one section in place and keeps the original header order', async ({ page }) => {
    await login(page);
    await openWalkthroughDesign(page);
    await page.getByRole('button', { name: 'Inspector', exact: true }).click();
    const tray = page.getByLabel('Inspector panel', { exact: true });
    const header = (id: string) => tray.getByTestId('sketchup-tray-' + id);
    await expect(header('entity')).toHaveAttribute('aria-expanded', 'true');
    await header('outliner').click();
    await page.getByTestId('outliner-module-mod-1').click();
    await expect(header('construction')).toBeVisible();
    const order = ['entity', 'construction', 'fronts', 'materials', 'geometry', 'tags', 'scenes', 'outliner', 'components'];
    for (const [width, height] of [[1024, 600], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      for (const id of order) {
        await header(id).focus();
        await header(id).press('Enter');
        await expect(header(id)).toHaveAttribute('aria-expanded', 'true');
        await expect(tray.locator('.design-tray-body:visible')).toHaveCount(1);
        const { ids, gaps, overflow } = await tray.evaluate(node => {
          const headings = Array.from(node.querySelectorAll('.lamna-section-heading'));
          const active = node.querySelector('[aria-expanded="true"].lamna-section-heading')!;
          const body = document.getElementById(active.getAttribute('aria-controls')!)!;
          body.scrollTop = body.scrollHeight;
          const bounds = node.getBoundingClientRect();
          const rows = headings.flatMap(h => h === active ? [h, body] : [h]);
          const gaps = rows.map((row, i) => row.getBoundingClientRect().top -
            (i ? rows[i - 1].getBoundingClientRect().bottom : bounds.top));
          gaps.push(bounds.bottom - rows[rows.length - 1].getBoundingClientRect().bottom);
          return { ids: headings.map(h => h.id), gaps, overflow: body.scrollWidth - body.clientWidth };
        });
        expect(ids).toEqual(order.map(key => 'inspector-heading-' + key));
        for (const gap of gaps) expect(Math.abs(gap)).toBeLessThan(1);
        expect(overflow).toBe(0);
      }
    }
    await header('components').click();
    await expect(tray.locator('.design-tray-body:visible')).toHaveCount(0);
  });

  test('Room finish labels match other fields and Inspector matches Lighting width', async ({ page }) => {
    await login(page);
    await openWalkthroughDesign(page);
    const inspectorTab = page.getByRole('button', { name: 'Inspector', exact: true });
    const lightingTab = page.getByTestId('lighting-tray-tab');
    const inspector = page.getByRole('complementary', { name: 'Inspector panel' });
    const lighting = page.getByRole('complementary', { name: 'Lighting settings' });

    for (const width of [680, 1024, 1920]) {
      await page.setViewportSize({ width, height: 768 });
      await inspectorTab.click();
      for (const name of ['Inside width', 'Inside depth']) {
        const dimension = inspector.locator('label').filter({ hasText: name });
        await expect(dimension.getByText(name, { exact: true })).toBeVisible();
        await expect(dimension.getByText('mm', { exact: true })).toHaveCount(1);
      }
      const roomLabel = inspector.getByText('Name', { exact: true });
      const fontSize = await roomLabel.evaluate(el => getComputedStyle(el).fontSize);
      for (const name of ['Wall skirting', 'Floor material']) {
        await expect(inspector.getByRole('combobox', { name })).toBeVisible();
        await expect(inspector.getByText(name, { exact: true })).toHaveCSS('font-size', fontSize);
      }
      const inspectorWidth = (await inspector.boundingBox())!.width;
      await lightingTab.click();
      await expect(lighting).toBeVisible();
      expect((await lighting.boundingBox())!.width).toBe(inspectorWidth);
    }
  });

  test('Add service point submits the Room Inspector form', async ({ page }) => {
    await login(page);
    await openWalkthroughDesign(page);
    await page.getByRole('button', { name: 'Inspector', exact: true }).click();
    const form = page.getByTestId('service-point-form');
    await form.getByLabel('Service height').fill('450');
    await form.getByLabel('Service note').fill('Socket beside desk');
    const add = form.getByRole('button', { name: 'Add service point' });
    const rightGap = await add.evaluate(el =>
      el.closest('form')!.getBoundingClientRect().right - el.getBoundingClientRect().right);
    expect(Math.abs(rightGap)).toBeLessThan(1);
    await add.click();
    await expect(page.getByText('socket at 450 mm. Socket beside desk', { exact: true })).toBeVisible();
  });

  test('D6 false-ceiling toggle in room inspector', async ({ page }) => {
    await login(page);
    await openWalkthroughDesign(page);
    await page.getByRole('button', { name: /Plan \(1\)/i }).click();
    await page.getByRole('button', { name: 'Inspector', exact: true }).click();
    const toggle = page.getByTestId('false-ceiling-enabled');
    await expect(toggle).toBeVisible({ timeout: 10_000 });
    const switchGap = await toggle.evaluate(el =>
      el.closest('label')!.getBoundingClientRect().right - el.getBoundingClientRect().right);
    expect(Math.abs(switchGap)).toBeLessThan(1);
    await toggle.click();
    await expect(page.getByTestId('false-ceiling-edit')).toBeVisible({ timeout: 5_000 });
    await page.getByTestId('false-ceiling-edit').click();
    const entity = page.locator('#inspector-body-entity');
    await expect(entity.getByRole('combobox', { name: 'Ceiling finish', exact: true })).toHaveCSS('grid-column-end', '-1');
    await expect(entity.getByLabel('Color', { exact: true })).toHaveCSS('grid-column-end', '-1');
    await page.getByTestId('lighting-tray-tab').click();
    await page.getByText('Ceiling lights & cove', { exact: true }).click();
    const cove = page.getByTestId('false-ceiling-cove');
    await expect(cove).toBeVisible({ timeout: 5_000 });
    await cove.click();
    await expect(cove).toHaveAttribute('aria-checked', 'true');
  });

  test('K2 shutter system SKU + K3 wardrobe kind from Outliner', async ({ page }) => {
    const payload = walkthroughDesignPayload();
    payload.state = structuredClone(payload.state);
    payload.state.rooms[0]!.modules[0]!.catalogItemId = 'wh-sliding';
    await page.route(`**/api/v1/designs/${WALKTHROUGH_DESIGN_ID}**`, async (route) => {
      if (route.request().method() === 'GET' && !route.request().url().includes('/lock')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(payload),
        });
        return;
      }
      await route.fallback();
    });
    await page.route('**/uploads/plan.png', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
          'base64'
        ),
      })
    );
    await login(page);
    await openWalkthroughDesign(page);
    await page.getByTestId('sketchup-tray-outliner').click();
    await page.getByTestId('outliner-module-mod-1').click();
    const sku = page.getByTestId('shutter-system-sku');
    await expect(sku).toBeVisible({ timeout: 10_000 });
    await sku.selectOption('SYS-SLIDING');
    await expect(sku).toHaveValue('SYS-SLIDING');

    await page.getByTestId('add-wardrobe-insert').click();
    const kind = page.getByTestId('wardrobe-kind');
    await expect(kind).toBeVisible();
    await kind.selectOption('shelf');
    await expect(kind).toHaveValue('shelf');
  });

  test('Browsing a stocked board preserves the cabinet until Apply, then saves its selected core', async ({ page }) => {
    const state = walkthroughDesignPayload().state;
    state.rooms[0]!.modules[0]!.material = 'BWR plywood 18';
    const saved = await mockPersistedDesign(page, WALKTHROUGH_DESIGN_ID, state);
    await page.route('**/lamnaplus/designs/*/links', route =>
      route.fulfill({ json: { design: { lamnaPlusProjectId: '731' }, spaces: [], items: [] } }));
    await page.route('**/lamnaplus/projects/731/materials', route =>
      route.fulfill({ json: { items: [{ id: 702, name: 'Oak Veneer HDHMR', finishName: 'Oak Veneer', woodType: 'HDHMR', thickness: 18 }] } }));
    await login(page);
    await openWalkthroughDesign(page);
    await page.getByRole('button', { name: 'Inspector', exact: true }).click();
    const outliner = page.getByTestId('sketchup-tray-outliner');
    if (await outliner.getAttribute('aria-expanded') === 'false') await outliner.click();
    await page.getByTestId('outliner-module-mod-1').click();
    await openSwatches(page);
    await expect(page.getByRole('textbox', { name: 'Choose a material' })).toBeVisible();
    await expect(page.getByTitle('Create a new material in LamnaPlus')).toHaveCount(0);
    await openFinishOverrides(page);
    await expect(page.getByLabel('Board core')).toHaveValue('BWR');
    await openSwatches(page);
    await page.getByTestId('material-swatch-lp-702').click();
    await page.getByRole('button', { name: 'Apply to selection' }).click();
    await openFinishOverrides(page);
    await expect(page.getByLabel('Board core')).toHaveValue('HDHMR');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => saved.state.rooms[0]?.modules[0]?.stockCore).toBe('HDHMR');
    expect(saved.state.rooms[0]?.modules[0]?.material).toBe('Oak Veneer');
  });

  test('Wire-basket fitting follows the bottle pull-out width', async ({ page }) => {
    const state = walkthroughDesignPayload().state;
    state.rooms[0]!.modules = [];
    const saved = await mockPersistedDesign(page, WALKTHROUGH_DESIGN_ID, state);
    await login(page);
    await openWalkthroughDesign(page);
    await page.keyboard.press('Control+k');
    await page.getByPlaceholder('Type a command, tool, or jump…').fill('Catalog panel');
    await page.getByText('Toggle Catalog panel', { exact: true }).click();
    await page.getByPlaceholder('Search…', { exact: true }).fill('Bottle pull-out, wire basket');
    await page.getByTitle('Add to room origin').filter({ hasText: 'Bottle pull-out, wire basket' }).click();
    await expect(page.getByText(/BPOSC2-100 · Ebco two-tier set/)).toBeVisible();
    const width = page.getByRole('spinbutton', { name: 'Width mm', exact: true });
    await width.fill('200');
    await width.press('Tab');
    await expect(page.getByText(/BPOSC2-150 · Ebco two-tier set/)).toBeVisible();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => saved.state.rooms[0]?.modules[0]).toMatchObject({
      width: 200, catalogAccessoryRefs: [{ hardwareSku: 'BPOSC2-150', role: 'bottle_pullout' }],
    });
  });

  test('Narrow metal pull-out shows Ozone planning fit and keeps the issue warning', async ({ page }) => {
    const state = walkthroughDesignPayload().state;
    Object.assign(state.rooms[0]!.modules[0]!, { width: 200, depth: 580, height: 720, drawers: 0, shelves: 0,
      catalogItemId: 'built-in:cab:kpull-bottle-tandem-200x720x580' });
    const saved = await mockPersistedDesign(page, WALKTHROUGH_DESIGN_ID, state);
    await login(page);
    await openWalkthroughDesign(page);
    const tray = page.getByTestId('sketchup-tray-outliner');
    if (await tray.getAttribute('aria-expanded') === 'false') await tray.click();
    await page.getByTestId('outliner-module-mod-1').click();
    await page.getByRole('combobox', { name: 'Fitting', exact: true }).selectOption('OK-BPO-SL50 GREY');
    await expect(page.getByText(/Planning fit only/)).toBeVisible();
    await page.getByRole('button', { name: 'Apply fitting', exact: true }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => saved.state.rooms[0]?.modules[0]?.catalogAccessoryRefs).toMatchObject([
      { hardwareSku: 'OK-BPO-SL50 GREY', role: 'narrow-tandem', qty: 1 },
    ]);
  });

  test('Corner fittings are blocked until the cabinet fits the selected hardware', async ({ page }) => {
    const state = walkthroughDesignPayload().state;
    Object.assign(state.rooms[0]!.modules[0]!, { type: 'corner', width: 900, depth: 580, height: 720,
      thick: 18, drawers: 0, shelves: 0, catalogItemId: 'built-in:cab:kcorn-base-blind-900x720x580-blind' });
    const saved = await mockPersistedDesign(page, WALKTHROUGH_DESIGN_ID, state);
    await login(page);
    await openWalkthroughDesign(page);
    await page.getByRole('button', { name: 'Inspector', exact: true }).click();
    const tray = page.getByTestId('sketchup-tray-outliner');
    if (await tray.getAttribute('aria-expanded') === 'false') await tray.click();
    await page.getByTestId('outliner-module-mod-1').click();
    await page.getByTestId('sketchup-tray-fronts').click();
    await page.getByRole('combobox', { name: 'Fitting', exact: true }).selectOption('MCM90G-L-AT');
    await expect(page.getByText(/530–540 mm clear depth/)).toBeVisible();
    const apply = page.getByRole('button', { name: 'Apply fitting', exact: true });
    await expect(apply).toBeDisabled();
    await page.getByTestId('sketchup-tray-entity').click();
    const depth = page.getByRole('spinbutton', { name: 'Depth mm', exact: true });
    await depth.fill('550');
    await depth.press('Tab');
    await page.getByTestId('sketchup-tray-fronts').click();
    await expect(apply).toBeEnabled();
    await apply.click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => saved.state.rooms[0]?.modules[0]?.catalogAccessoryRefs).toMatchObject([
      { hardwareSku: 'MCM90G-L-AT', role: 'corner-pullout', qty: 1 },
    ]);
  });

  test('Tandem base saves its selected metal drawer system', async ({ page }) => {
    const state = walkthroughDesignPayload().state;
    Object.assign(state.rooms[0]!.modules[0]!, { width: 600, depth: 580, height: 720,
      thick: 18, drawers: 3, shelves: 0, catalogItemId: 'built-in:cab:ktandem-base-600x720x580-3dr' });
    const saved = await mockPersistedDesign(page, WALKTHROUGH_DESIGN_ID, state);
    await login(page);
    await openWalkthroughDesign(page);
    const tray = page.getByTestId('sketchup-tray-outliner');
    if (await tray.getAttribute('aria-expanded') === 'false') await tray.click();
    await page.getByTestId('outliner-module-mod-1').click();
    await page.getByRole('combobox', { name: 'Fitting', exact: true }).selectOption('578.4501M');
    await page.getByRole('button', { name: 'Apply fitting', exact: true }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => saved.state.rooms[0]?.modules[0]?.catalogAccessoryRefs).toMatchObject([
      { hardwareSku: '578.4501M', role: 'tandem-box', qty: 3 },
    ]);
  });

  test('A shared metal drawer profile can be entered and applied to a tandem base', async ({ page }) => {
    const state = walkthroughDesignPayload().state;
    Object.assign(state.rooms[0]!.modules[0]!, { width: 600, depth: 580, height: 720, drawers: 3, shelves: 0,
      catalogItemId: 'built-in:cab:ktandem-base-600x720x580-3dr' });
    const saved = await mockPersistedDesign(page, WALKTHROUGH_DESIGN_ID, state);
    let shared: { id: string; profile: unknown } | undefined;
    await page.route('**/catalog/metal-drawer-profiles', async route => {
      if (route.request().method() === 'POST') {
        shared = { id: 'metal-profile-test-450', profile: route.request().postDataJSON() };
        await route.fulfill({ status: 201, json: shared });
      } else await route.fulfill({ json: { items: shared ? [shared] : [] } });
    });
    await login(page);
    await openWalkthroughDesign(page);
    const tray = page.getByTestId('sketchup-tray-outliner');
    if (await tray.getAttribute('aria-expanded') === 'false') await tray.click();
    await page.getByTestId('outliner-module-mod-1').click();
    await page.getByRole('button', { name: 'Add shared drawer profile' }).click();
    const values = {
      brand: 'Ebco', sku: 'TEST-450', name: 'Fixture for browser test',
      clearWidth: '264', depth: '455', clearHeight: '125', bottomDeduction: '25', backDeduction: '40',
      bottomLength: '420', backHeight: '79', thickness: '16',
      source: 'https://example.com/fixture.pdf', mounting: 'Test fixture mounting notes only.',
    };
    const editor = page.getByRole('form', { name: 'Shared drawer profile' });
    for (const [key, value] of Object.entries(values)) await editor.locator('[name="' + key + '"]').fill(value);
    await page.getByRole('button', { name: 'Save shared profile' }).click();
    await page.getByRole('button', { name: 'Apply fitting', exact: true }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => saved.state.rooms[0]?.modules[0]?.catalogAccessoryRefs?.[0]).toMatchObject({
      catalogItemId: 'metal-profile-test-450', hardwareSku: 'TEST-450', qty: 3,
      metalDrawerProfile: { bottomDeduction: 25, backHeight: 79, brand: 'Ebco' },
    });
  });

  test('Components lists three resizable kitchen shelf units with their starting sizes', async ({ page }) => {
    const state = walkthroughDesignPayload().state;
    state.rooms[0]!.modules = [];
    const saved = await mockPersistedDesign(page, WALKTHROUGH_DESIGN_ID, state);
    await login(page);
    await openWalkthroughDesign(page);
    await page.keyboard.press('Control+k');
    await page.getByPlaceholder('Type a command, tool, or jump…').fill('Catalog panel');
    await page.getByText('Toggle Catalog panel', { exact: true }).click();
    await page.getByPlaceholder('Search…', { exact: true }).fill('1 shelf');
    const cards = page.getByTitle('Add to room origin');
    await expect(cards).toHaveCount(3);
    await expect(cards.filter({ hasText: '1 shutter, 1 shelf' })).toContainText('600×720×580');
    await expect(cards.filter({ hasText: '2 shutters, 1 shelf' })).toContainText('900×720×580');
    await expect(cards.filter({ hasText: 'Blind corner, 1 shelf' })).toContainText('900×720×580');
    await cards.filter({ hasText: '2 shutters, 1 shelf' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => saved.state.rooms[0]?.modules[0]).toMatchObject({
      hingedShutterCount: 2, shelves: 1, drawers: 0, width: 900,
    });
  });

  test('Organization defaults use the project editor without changing existing project settings', async ({ page }) => {
    let org = { rules: [], bands: [] };
    const project = { rules: [{
      roomCategory: 'kitchen', unitType: 'base', carcassCore: 'BWR Plywood', shutterCore: 'HDHMR',
      inner: null, edgeBandCode: '', hingeSku: '',
    }], bands: [] };
    await page.route('**/projects/organization/design-settings', async route => {
      if (route.request().method() === 'PUT') org = route.request().postDataJSON();
      await route.fulfill({ json: org });
    });
    await page.route('**/projects/1/design-settings', route => route.fulfill({ json: project }));
    await login(page);
    await page.getByLabel(/^Profile for /).click();
    await page.getByRole('button', { name: 'Organization Design Defaults', exact: true }).click();
    await page.getByRole('button', { name: 'Add unit default' }).click();
    await page.getByRole('combobox', { name: 'Carcase core' }).selectOption('MR Plywood');
    await page.getByRole('button', { name: 'Save organization defaults' }).click();
    await expect(page.getByText('Organization settings saved.', { exact: true })).toBeVisible();
    expect(org.rules).toMatchObject([{ carcassCore: 'MR Plywood', shutterCore: 'HDHMR' }]);
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Organization Design Defaults' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await page.getByRole('checkbox', { name: /Show test projects/ }).check();
    await page.getByText('E2E Project', { exact: true }).first().click();
    await page.getByRole('button', { name: 'Project Settings', exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Carcase core' })).toHaveValue('BWR Plywood');
  });

  test('Project settings apply kitchen defaults to a new room and unit', async ({ page }) => {
    const state = walkthroughDesignPayload().state;
    const saved = await mockPersistedDesign(page, WALKTHROUGH_DESIGN_ID, state, '1');
    let settings: unknown = { rules: [], bands: [] };
    await page.route('**/projects/1/design-settings', async route => {
      if (route.request().method() === 'PUT') settings = route.request().postDataJSON();
      await route.fulfill({ json: settings });
    });
    await page.route('**/lamnaplus/laminate-catalogue?*', route => route.fulfill({ json: {
      data: [{ id: 12, name: 'Internal White', purpose: 'internal' }, { id: 34, name: 'Outer Grey', purpose: 'external' }],
      total: 2,
    } }));
    await login(page);
    await page.getByRole('checkbox', { name: /Show test projects/ }).check();
    await page.getByText('E2E Project', { exact: true }).first().click();
    await page.getByRole('button', { name: 'Project Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Add unit default' }).click();
    const carcase = page.getByRole('combobox', { name: 'Carcase core' });
    const unit = page.getByRole('combobox', { name: 'Unit type' });
    const roomType = page.getByRole('combobox', { name: 'Room type' });
    await expect(carcase).toHaveValue('BWP Plywood');
    await unit.selectOption('wall');
    await expect(carcase).toHaveValue('MR Plywood');
    await unit.selectOption('wall-ro');
    await expect(carcase).toHaveValue('BWP Plywood');
    await unit.selectOption('corner');
    await expect(carcase).toHaveValue('MR Plywood');
    for (const kind of ['loft', 'tall']) {
      await unit.selectOption(kind);
      await expect(carcase).toHaveValue('MR Plywood');
    }
    await expect(page.getByRole('combobox', { name: 'Shutter core' })).toHaveValue('HDHMR');
    await roomType.selectOption('bedroom');
    await expect(carcase).toHaveValue('MR Plywood');
    await roomType.selectOption('balcony');
    await expect(carcase).toHaveValue('BWP Plywood');
    await roomType.selectOption('kitchen');
    await unit.selectOption('base');
    await expect(carcase).toHaveValue('BWP Plywood');
    await expect(carcase.getByRole('option', { name: 'Blockboard' })).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: 'Shutter core' }).getByRole('option', { name: 'Blockboard' })).toHaveCount(1);
    await page.getByRole('combobox', { name: 'Shutter core' }).selectOption('HDHMR');
    const inner = page.getByRole('combobox', { name: 'Inner laminate', exact: true });
    await inner.fill('Internal');
    await expect(page.getByRole('option', { name: 'Outer Grey' })).toHaveCount(0);
    await page.getByRole('option', { name: 'Internal White', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Inner laminate edge-band code' })).toHaveValue('IN');
    await page.getByRole('button', { name: 'Save project settings' }).click();
    await expect(page.getByText('Project settings saved.')).toBeVisible();
    await openWalkthroughDesign(page);
    await page.keyboard.press('Control+k');
    await page.getByPlaceholder('Type a command, tool, or jump…').fill('Rooms panel');
    await page.getByText('Toggle Rooms panel', { exact: true }).click();
    await page.getByRole('button', { name: 'New room', exact: true }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => saved.state.rooms.at(-1)?.projectMaterialRules?.length).toBe(1);
    const room = saved.state.rooms.at(-1)!;
    await expect.poll(() => page.evaluate(async ({ modulePath, roomId }) => {
      const { useDesignStore } = await import(modulePath);
      return useDesignStore.getState().state.rooms.some((item: { id: string }) => item.id === roomId);
    }, { modulePath: '/src/stores/design.store.ts', roomId: room.id })).toBe(true);
    const placedRoom = await page.evaluate(async ({ modulePath, roomId }) => {
      const { useDesignStore } = await import(modulePath);
      useDesignStore.getState().addModule(roomId, {
        id: 'new-kitchen-base', type: 'base', x: 0, y: 0, width: 600, height: 720,
        depth: 580, thick: 18, shelves: 1, drawers: 0, material: 'mdf-18',
      });
      return useDesignStore.getState().state.rooms.find((item: { id: string }) => item.id === roomId);
    }, { modulePath: '/src/stores/design.store.ts', roomId: room.id });
    const rule = { carcassCore: 'BWP Plywood', shutterCore: 'HDHMR', inner: { id: 12 }, edgeBandCode: 'IN' };
    expect(placedRoom).toMatchObject({
      category: 'kitchen', projectMaterialRules: [rule], modules: [{ materialRule: rule }],
    });
  });

  test('Entity Info edits and persists the cabinet skirting height', async ({ page }) => {
    const state = walkthroughDesignPayload().state;
    state.rooms[0]!.modules[0]!.skirtingSpec = { heightMm: 85, material: 'Oak' };
    const saved = await mockPersistedDesign(page, WALKTHROUGH_DESIGN_ID, state);
    await login(page);
    await openWalkthroughDesign(page);
    const inspector = page.getByRole('button', { name: 'Inspector', exact: true });
    if (await inspector.getAttribute('aria-expanded') === 'false') await inspector.click();
    const outliner = page.getByTestId('sketchup-tray-outliner');
    if (await outliner.getAttribute('aria-expanded') === 'false') await outliner.click();
    await page.getByTestId('outliner-module-mod-1').click();
    const entity = page.getByTestId('sketchup-tray-entity');
    if (await entity.getAttribute('aria-expanded') === 'false') await entity.click();
    const height = page.getByRole('spinbutton', { name: 'Skirting height mm', exact: true });
    await expect(height).toHaveValue('85');
    await expect(page.getByRole('region', { name: 'Entity Info' }).getByRole('spinbutton').nth(2))
      .toHaveAccessibleName('Depth mm');
    await expect(page.getByRole('region', { name: 'Entity Info' }).getByRole('spinbutton').nth(3))
      .toHaveAccessibleName('Skirting height mm');
    await height.fill('125');
    await height.press('Enter');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => saved.state.rooms[0]?.modules[0]?.skirtingSpec)
      .toEqual({ heightMm: 125, material: 'Oak' });
  });

  test('Whole cabinet uses project cores and purpose-filtered laminates', async ({ page }) => {
    const state = walkthroughDesignPayload().state;
    const saved = await mockPersistedDesign(page, WALKTHROUGH_DESIGN_ID, state, '731');
    const inner = { id: 12, name: 'Alimo Internal White', brand: 'Alimo', purpose: 'internal', imageUrl: '/uploads/shared/laminates/internal-white.png' };
    const outer = { id: 34, name: 'Exterior Oak', brand: 'Merino', purpose: 'external', imageUrl: '/uploads/shared/laminates/exterior-oak.png' };
    await page.route('**/projects/731/design-settings', route => route.fulfill({ json: {
      rules: [{ roomCategory: 'kitchen', unitType: 'base', carcassCore: 'BWP Plywood',
        shutterCore: 'HDHMR', inner: null, edgeBandCode: '', hingeSku: '' }],
      bands: [{ code: 'OAK', laminate: outer }, { code: 'E2', laminate: outer }],
    } }));
    await page.route('**/lamnaplus/laminate-catalogue?*', route => {
      const params = new URL(route.request().url()).searchParams;
      const items = params.has('id') ? [inner, outer].filter(item => String(item.id) === params.get('id'))
        : params.get('search') ? [inner, outer] : [];
      return route.fulfill({ json: { data: items, total: items.length } });
    });
    await page.route('**/lamnaplus/laminate-catalogue/*/swatch', route => route.fulfill({
      contentType: 'image/png',
      body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP2sAAAAASUVORK5CYII=', 'base64'),
    }));
    await login(page);
    await openWalkthroughDesign(page);
    const openCabinet = async () => {
      const inspector = page.getByRole('button', { name: 'Inspector', exact: true });
      if (await inspector.getAttribute('aria-expanded') === 'false') await inspector.click();
      const outliner = page.getByTestId('sketchup-tray-outliner');
      if (await outliner.getAttribute('aria-expanded') === 'false') await outliner.click();
      await page.getByTestId('outliner-module-mod-1').click();
      await openCabinetMaterials(page);
    };
    await openCabinet();
    await expect(page.getByRole('combobox', { name: 'Select panel' })).toHaveCount(0);
    await expect(page.getByText('Factory board setup', { exact: false })).toHaveCount(0);
    const carcass = page.getByRole('combobox', { name: 'Carcass core' });
    await carcass.selectOption({ label: 'BWP Plywood · Project setting' });
    await page.getByRole('combobox', { name: 'Shutter core' }).selectOption({ label: 'HDHMR · Project setting' });

    for (const [label, purpose, finish, excluded] of [
      ['Inner laminate', 'internal', inner.name, outer.name],
      ['Outer laminate', 'external', outer.name, inner.name],
    ]) {
      const request = page.waitForRequest(req => {
        const url = new URL(req.url());
        return url.pathname.endsWith('/laminate-catalogue') &&
          url.searchParams.get('purpose') === purpose && url.searchParams.get('search') === finish;
      });
      const input = page.getByRole('combobox', { name: label, exact: true });
      await expect(input).toHaveAttribute('placeholder', 'Search by name or code');
      await input.fill(finish);
      await request;
      await expect(page.getByRole('option', { name: excluded, exact: true })).toHaveCount(0);
      const displayName = purpose === 'external' ? outer.brand + ' · ' + finish : finish;
      const option = page.getByRole('option', { name: displayName, exact: true });
      await expect.poll(() => option.locator('img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      await option.click();
      await expect(input).toHaveValue(displayName);
      await expect.poll(() => page.getByRole('img', { name: finish + ' laminate swatch', exact: true })
        .evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    }
    const editPanel = async () => {
      await expect(page.getByRole('group', { name: 'Edge banding', exact: true })).toHaveCount(0);
      await page.getByRole('button', { name: 'Edit a panel…' }).click();
      await page.getByRole('combobox', { name: 'Select panel', exact: true }).selectOption({ index: 1 });
    };
    await editPanel();
    const thickness = page.getByRole('combobox', { name: 'Edge banding thickness', exact: true });
    await expect(thickness.locator('option:enabled')).toHaveText(['Automatic thickness', '0.8 mm', '1 mm', '1.3 mm', '2 mm']);
    await thickness.selectOption('1');
    await page.getByRole('checkbox', { name: 'left', exact: true }).check();
    const finishRule = page.getByRole('combobox', { name: 'Finish rule', exact: true });
    await page.getByText('Finish rule', { exact: true }).click();
    await expect(finishRule).not.toBeFocused();
    await finishRule.click();
    await expect(finishRule).toBeFocused();
    await finishRule.press('Escape');
    await finishRule.selectOption('contrast');
    const contrast = page.getByRole('combobox', { name: 'Contrast laminate', exact: true });
    await expect(contrast.locator('option')).toHaveText(['Automatic', ...[inner.name, outer.name].sort((a, b) => a.localeCompare(b))]);
    await contrast.selectOption(String(inner.id));
    await page.getByText('Project edge band code', { exact: true }).click();
    await page.getByRole('combobox', { name: 'Edge banding', exact: true }).selectOption('E2');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => Object.values(saved.state.rooms[0]?.modules[0]?.panelMaterials ?? {}))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ core: 'BWP Plywood', inner: { id: inner.id, name: inner.name }, outer: { id: outer.id, name: outer.name } }),
        expect.objectContaining({ core: 'HDHMR', inner: { id: inner.id, name: inner.name }, outer: { id: outer.id, name: outer.name } }),
      ]));
    await page.reload();
    await openCabinet();
    await expect(carcass).toHaveValue('BWP Plywood');
    await expect(page.getByRole('combobox', { name: 'Inner laminate', exact: true })).toHaveValue(inner.name);
    await expect(page.getByRole('combobox', { name: 'Outer laminate', exact: true })).toHaveValue(outer.brand + ' · ' + outer.name);
    await editPanel();
    await expect(thickness).toHaveValue('1');
    await expect(finishRule).toHaveValue('contrast');
    await expect(contrast).toHaveValue(String(inner.id));
    await expect(page.getByRole('checkbox', { name: 'left', exact: true })).toBeChecked();
    await page.getByText('Project edge band code', { exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Edge banding', exact: true })).toHaveValue('E2');
    await expect.poll(() => page.getByRole('img', { name: inner.name + ' laminate swatch', exact: true })
      .evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect.poll(() => page.getByRole('img', { name: outer.name + ' laminate swatch', exact: true })
      .evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  });

  test('Separate panel materials survive save and reopen', async ({ page }) => {
    const state = walkthroughDesignPayload().state;
    const saved = await mockPersistedDesign(page, WALKTHROUGH_DESIGN_ID, state, '731');
    let bands: unknown[] = [];
    await page.route('**/projects/731/design-settings', route => route.fulfill({ json: { rules: [], bands } }));
    await page.route('**/projects/731/design-settings/bands', async route => {
      bands = [route.request().postDataJSON()];
      await route.fulfill({ json: { rules: [], bands } });
    });
    await page.route('**/lamnaplus/laminate-catalogue?*', async route => {
      const purpose = new URL(route.request().url()).searchParams.get('purpose');
      const items = [
        { id: 12, name: 'Internal White', purpose: 'internal' },
        { id: 34, name: 'Merino 14540 SF', purpose: 'external' },
      ].filter(item => item.purpose === purpose);
      await route.fulfill({ json: { data: items, total: items.length } });
    });
    await login(page);
    await openWalkthroughDesign(page);
    const selectPanel = async () => {
      const inspector = page.getByRole('button', { name: 'Inspector', exact: true });
      if (await inspector.getAttribute('aria-expanded') === 'false') await inspector.click();
      const tray = page.getByTestId('sketchup-tray-outliner');
      if (await tray.getAttribute('aria-expanded') === 'false') await tray.click();
      await page.getByTestId('outliner-module-mod-1').click();
      await openCabinetMaterials(page);
      await page.getByRole('button', { name: 'Edit a panel…' }).click();
      const panel = page.getByRole('combobox', { name: 'Select panel', exact: true });
      await panel.selectOption({ index: 1 });
    };
    await selectPanel();
    const entity = page.getByTestId('sketchup-tray-entity');
    if (await entity.getAttribute('aria-expanded') === 'false') await entity.click();
    const entityPanel = entity.locator('..');
    await expect(entityPanel.getByRole('combobox', { name: 'Select panel', exact: true })).toHaveCount(0);
    await expect(entityPanel.getByRole('group', { name: 'Panel materials' })).toHaveCount(0);
    await openCabinetMaterials(page);
    const fields = page.getByRole('group', { name: 'Panel materials' });
    await expect(fields.getByText('Factory board setup', { exact: false })).toHaveCount(0);
    await fields.getByRole('combobox', { name: 'Core material' }).selectOption('BWP Plywood');
    await fields.getByRole('combobox', { name: 'Inner laminate', exact: true }).fill('Internal');
    await page.getByRole('option', { name: 'Internal White', exact: true }).click();
    await fields.getByRole('combobox', { name: 'Outer laminate', exact: true }).fill('14540');
    await page.getByRole('option', { name: 'Merino 14540 SF', exact: true }).click();
    await fields.getByRole('combobox', { name: 'Edge banding thickness', exact: true }).selectOption('2');
    await fields.getByText('Project edge band code', { exact: true }).click();
    await fields.getByText('Link a project edge band', { exact: true }).click();
    await fields.getByRole('textbox', { name: 'New project edge-band code' }).fill('c1');
    await fields.getByRole('button', { name: 'Link code', exact: true }).click();
    await expect(fields.getByRole('combobox', { name: 'Edge banding', exact: true })).toHaveValue('C1');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => JSON.stringify(saved.state.rooms[0]?.modules[0]?.panelMaterials)).toContain('BWP Plywood');
    await page.reload();
    await selectPanel();
    await expect(fields.getByRole('combobox', { name: 'Core material' })).toHaveValue('BWP Plywood');
    await expect(fields.getByRole('combobox', { name: 'Inner laminate', exact: true })).toHaveValue('Internal White');
    await expect(fields.getByRole('combobox', { name: 'Outer laminate', exact: true })).toHaveValue('Merino 14540 SF');
    await expect(fields.getByRole('combobox', { name: 'Edge banding thickness', exact: true })).toHaveValue('2');
    await fields.getByText('Project edge band code', { exact: true }).click();
    await expect(fields.getByRole('combobox', { name: 'Edge banding', exact: true })).toHaveValue('C1');
    expect(bands).toEqual([{ code: 'C1', laminate: { id: 34, name: 'Merino 14540 SF' } }]);
  });

  test('Drawer bank panels can be hidden and individually finished', async ({ page }) => {
    const state = walkthroughDesignPayload().state;
    Object.assign(state.rooms[0]!.modules[0]!, { width: 800, height: 720, drawers: 3 });
    const saved = await mockPersistedDesign(page, WALKTHROUGH_DESIGN_ID, state);
    await login(page);
    await openWalkthroughDesign(page);
    const selectCabinet = async () => {
      const inspector = page.getByRole('button', { name: 'Inspector', exact: true });
      if (await inspector.getAttribute('aria-expanded') === 'false') await inspector.click();
      const tray = page.getByTestId('sketchup-tray-outliner');
      if (await tray.getAttribute('aria-expanded') === 'false') await tray.click();
      await page.getByTestId('outliner-module-mod-1').click();
    };
    await selectCabinet();
    await openCabinetMaterials(page);
    await page.getByRole('button', { name: 'Edit a panel…' }).click();
    const panel = page.getByRole('combobox', { name: 'Select panel', exact: true });
    await expect(panel.locator('option').filter({ hasText: 'Drawer Front 3' })).toHaveCount(1);
    await page.getByRole('checkbox', { name: 'Hide shutters and drawer fronts in 3D' }).check();
    await panel.selectOption({ label: 'Drawer 2 Left Side' });
    await page.getByRole('button', { name: 'Hide panel', exact: true }).click();
    await expect(panel.locator('option:checked')).toHaveText('Drawer 2 Left Side (hidden)');
    await page.getByRole('button', { name: 'Show panel', exact: true }).click();
    await openSwatches(page);
    await page.getByTestId('material-swatch-mat-local-1').click();
    await page.getByRole('button', { name: 'Apply to selection' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => saved.state.rooms[0]?.modules[0]?.panelFinishes).toMatchObject({
      'drawer-2-side-l': { material: 'White Laminate' },
    });
    expect(saved.state.rooms[0]?.modules[0]?.material).toBe(state.rooms[0]?.modules[0]?.material);
    await page.reload();
    await selectCabinet();
    await openCabinetMaterials(page);
    await page.getByRole('button', { name: 'Edit a panel…' }).click();
    await panel.selectOption({ label: 'Drawer 2 Left Side' });
    await expect(page.getByText('Material · White Laminate', { exact: true })).toBeVisible();
  });

  test('Two shutter finishes and their clearances survive a save and reopen', async ({ page }) => {
    const state = walkthroughDesignPayload().state;
    Object.assign(state.rooms[0]!.modules[0]!, {
      width: 1000, material: 'BWR plywood 18', faceFinish: { front: 'Walnut' },
    });
    const saved = await mockPersistedDesign(page, WALKTHROUGH_DESIGN_ID, state);
    await login(page);
    await openWalkthroughDesign(page);
    const selectCabinet = async () => {
      const tray = page.getByTestId('sketchup-tray-outliner');
      if (await tray.getAttribute('aria-expanded') === 'false') await tray.click();
      await page.getByTestId('outliner-module-mod-1').click();
    };
    await selectCabinet();
    await openFinishOverrides(page);
    await page.getByLabel('Finish target').selectOption('shutter-2');
    const gap = page.getByLabel(/Centre shutter gap/);
    await gap.fill('3');
    await gap.press('Tab');
    await openSwatches(page);
    await page.getByTestId('material-swatch-mat-local-1').click();
    await page.getByRole('button', { name: 'Apply to selection' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => saved.state.rooms[0]?.modules[0]?.frontFinishes?.['shutter-2']?.material)
      .toBe('White Laminate');
    expect(saved.state.rooms[0]?.modules[0]?.material).toBe('BWR plywood 18');
    expect(saved.state.rooms[0]?.moduleStyles?.[0]?.shutterGapMm).toBe(3);
    await page.reload();
    await selectCabinet();
    await openFinishOverrides(page);
    await expect(page.getByLabel('Finish target').locator('option[value="shutter-1"]')).toHaveText('Shutter 1 — Walnut');
    await openFinishOverrides(page);
    await page.getByLabel('Finish target').selectOption('shutter-2');
    await page.getByRole('button', { name: 'Use cabinet finish' }).click();
    await expect(page.getByLabel('Finish target').locator('option[value="shutter-2"]')).toHaveText('Shutter 2 — Walnut');
  });

  test('Clicking the three-track wardrobe in an empty room preserves its inside-wall snap on save', async ({ page }) => {
    const state = walkthroughDesignPayload().state;
    state.rooms[0]!.modules = [];
    const saved = await mockPersistedDesign(page, WALKTHROUGH_DESIGN_ID, state);
    await login(page);
    await openWalkthroughDesign(page);
    await page.keyboard.press('Control+k');
    await page.getByPlaceholder('Type a command, tool, or jump…').fill('Catalog panel');
    await page.getByText('Toggle Catalog panel', { exact: true }).click();
    await page.getByPlaceholder('Search…', { exact: true }).fill('Sliding wardrobe');
    await page.getByTitle('Add to room origin').filter({ hasText: '2400 × 2400 × 600 mm · 3-track' }).first().click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => saved.state.rooms[0]?.modules).toMatchObject([{ x: 60, y: 60, width: 2400 }]);
  });

  test('A sliding wardrobe saves its three doors and supplier kit separately from the operating preview', async ({ page }) => {
    const state = walkthroughDesignPayload().state;
    Object.assign(state.rooms[0]!.modules[0]!, { width: 1800, height: 2100, depth: 600, drawers: 2,
      catalogItemId: 'built-in:cab:ws-2t-1800x2100x600-2t' });
    const saved = await mockPersistedDesign(page, WALKTHROUGH_DESIGN_ID, state);
    await login(page);
    await openWalkthroughDesign(page);
    const tray = page.getByTestId('sketchup-tray-outliner');
    if (await tray.getAttribute('aria-expanded') === 'false') await tray.click();
    await page.getByTestId('outliner-module-mod-1').click();
    await page.getByLabel('Sliding door count').selectOption('3');
    await page.getByLabel(/Sliding overlap/).fill('24');
    await page.getByLabel('Sliding system SKU').fill('QA-TRACK-2');
    await page.getByLabel('Back construction', { exact: true }).selectOption('split');
    const backJoint = page.getByLabel(/Back joint from outside left/);
    await backJoint.fill('865');
    await backJoint.press('Tab');
    const hideShutters = page.getByRole('checkbox', { name: 'Hide shutters and drawer fronts in 3D' });
    await openCabinetMaterials(page);
    await hideShutters.check();
    await openFinishOverrides(page);
    await page.getByLabel('Finish target').selectOption('sliding-1');
    await page.getByLabel(/Preview door travel/).fill('400');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => saved.state.rooms[0]?.modules[0]?.slidingFront).toEqual({
      doorCount: 3, overlapMm: 24, systemSku: 'QA-TRACK-2',
    });
    await page.reload();
    if (await tray.getAttribute('aria-expanded') === 'false') await tray.click();
    await page.getByTestId('outliner-module-mod-1').click();
    await expect(backJoint).toHaveValue('865');
    await openCabinetMaterials(page);
    await expect(hideShutters).not.toBeChecked();
    expect(saved.state.rooms[0]?.modules[0]?.backJoint).toEqual({ fromLeftMm: 865 });
    await openFinishOverrides(page);
    await page.getByLabel('Finish target').selectOption('sliding-1');
    await expect(page.getByLabel(/Preview door travel/)).toHaveValue('0');
  });

  test('A linked designer can retry an unavailable catalogue and specify a cuttable board', async ({ page }) => {
    await page.route('**/lamnaplus/designs/*/links', route => route.fulfill({ json: { design: { lamnaPlusProjectId: '732' }, rooms: [], modules: [] } }));
    let unavailable = true;
    await page.route('**/lamnaplus/projects/732/materials', route => unavailable
      ? route.fulfill({ status: 503, json: { error: 'Catalogue temporarily unavailable' } })
      : route.fulfill({ json: { items: [] } }));
    await page.route('**/lamnaplus/materials', route => route.fulfill({ json: { succeeded: true } }));
    await login(page);
    await openWalkthroughDesign(page);
    const tray = page.getByTestId('sketchup-tray-materials');
    if (await tray.getAttribute('aria-expanded') === 'false') await tray.click();
    await expect(page.getByText('Could not load project materials from LamnaPlus.')).toBeVisible({ timeout: 15000 });
    unavailable = false;
    await page.getByRole('button', { name: 'Retry material list' }).click();
    await page.getByTitle('Create a new material in LamnaPlus').click();
    await page.getByLabel('Outer laminate').fill('Satin Olive');
    await page.getByLabel('Core / wood type').selectOption('BWR');
    await page.getByLabel('Sheet width (mm)').fill('1220');
    const create = page.getByRole('button', { name: 'Create', exact: true });
    await expect(create).toBeDisabled();
    await page.getByLabel('Sheet length (mm)').fill('2440');
    await page.getByLabel('Directional grain').uncheck();
    const request = page.waitForRequest(req => req.method() === 'POST' && req.url().endsWith('/lamnaplus/materials'));
    await create.click();
    expect((await request).postDataJSON()).toMatchObject({
      lamnaPlusProjectId: 732, laminateName: 'Satin Olive', woodType: 'BWR', thickness: 18,
      sheetSizeMm: { width: 1220, length: 2440 }, hasGrain: false,
    });
  });

  test('A texture upload keeps the designer on the selected finish', async ({ page }) => {
    const textureUrl = '/uploads/materials/org/mat-local-1-albedo.png';
    const sample = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
    await page.route('**' + textureUrl, route => route.fulfill({ contentType: 'image/png', body: sample }));
    let finishUpload!: () => void;
    const waiting = new Promise<void>(resolve => { finishUpload = resolve; });
    let uploaded = false;
    await page.route('**/api/v1/materials**', async (route) => {
      const method = route.request().method();
      if (method === 'POST') {
        await waiting;
        uploaded = true;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'mat-local-1',
            name: 'White Laminate',
            pbr: { albedo: textureUrl },
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [
            { id: 'mat-local-1', name: 'White Laminate', pbr: uploaded ? { albedo: textureUrl } : undefined },
            { id: 'mat-local-2', name: 'Oak Veneer' },
          ],
        }),
      });
    });
    await login(page);
    await openWalkthroughDesign(page);
    await page.getByTestId('sketchup-tray-materials').click();
    await expect(page.getByTestId('material-swatch-mat-local-1')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('material-swatch-mat-local-1').click();
    const request = page.waitForRequest(req => req.method() === 'POST' && req.url().endsWith('/materials/mat-local-1/albedo'));
    await page.getByTestId('material-albedo-upload').setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: sample });
    await request;
    await page.getByTestId('material-swatch-mat-local-2').click();
    finishUpload();
    await expect(page.getByText('Albedo uploaded', { exact: true })).toBeVisible();
    const editor = page.locator('aside').filter({ has: page.getByTestId('material-albedo-preview') }).last();
    await expect(editor.getByText('Oak Veneer', { exact: true })).toBeVisible();
    await page.getByTestId('material-swatch-mat-local-1').click();
    await expect(page.getByTestId('material-albedo-preview')).toHaveCSS('background-image', /mat-local-1-albedo\.png/);
  });
});
