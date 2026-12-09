import { expect, test, type Page } from '@playwright/test';
import type { RenderCreditsResponse, RenderJob, RenderJobPayload } from '../web/src/hooks/useRender';
import { WALKTHROUGH_DESIGN_ID, walkthroughDesignPayload } from './fixtures/walkthrough-design';
import { blockOnboardingTour, login, openWalkthroughDesign, setupAuthMocks, setupDesignApiFallback } from './helpers/mock-api';

type StillRequest = RenderJobPayload & {
  designId: string;
  useSourceRevision?: boolean;
  finalizeLightingProof?: boolean;
};

const designPath = '/api/v1/designs/' + WALKTHROUGH_DESIGN_ID;
const renderPath = '/api/v1/render';
const enginePrices = { eevee: 0, 'cycles-cpu': 1, 'cycles-gpu': 2 };
const credits: RenderCreditsResponse = {
  balance: 100,
  pricing: {
    still: enginePrices,
    stillHdByEngine: enginePrices,
    stillFhdByEngine: enginePrices,
    pano: { '4k': enginePrices, '6k': enginePrices, '8k': enginePrices },
    aiViewport: 2,
  },
};

async function setupWorkflowMocks(page: Page) {
  let design = walkthroughDesignPayload();
  const saves: Array<typeof design & { ifMatch: string }> = [];
  const submissions: StillRequest[] = [];
  const jobs: RenderJob[] = [];

  await blockOnboardingTour(page);
  await setupAuthMocks(page);
  await setupDesignApiFallback(page);
  let lightNumber = 0;
  await page.route(url => url.pathname === designPath + '/light-marks', route =>
    route.fulfill({ json: { drawingNumber: ++lightNumber, register: {} } }));
  await page.route(url => url.pathname === designPath, async route => {
    const request = route.request();
    if (request.method() === 'GET') {
      await route.fulfill({ json: design });
      return;
    }
    if (request.method() !== 'PUT') {
      await route.fulfill({ status: 405 });
      return;
    }
    const ifMatch = request.headers()['if-match'];
    if (ifMatch !== `W/"${design.currentRevision}"`) {
      await route.fulfill({ status: 412, json: { error: 'Mock revision conflict' } });
      return;
    }
    design = { ...design, state: request.postDataJSON().state, currentRevision: design.currentRevision + 1 };
    saves.push({ ...design, ifMatch });
    await route.fulfill({ json: design });
  });
  await page.route(url => url.pathname === renderPath + '/worker-health', route => route.fulfill({
    json: { mode: 'bullmq', photorealReady: true, workerListening: true, cyclesDevice: 'cpu' },
  }));
  await page.route(url => url.pathname === renderPath + '/credits', route => route.fulfill({ json: credits }));
  await page.route(url => url.pathname === renderPath, async route => {
    const request = route.request();
    if (request.method() === 'GET') {
      await route.fulfill({ json: { items: jobs } });
      return;
    }
    if (request.method() !== 'POST') {
      await route.fulfill({ status: 405 });
      return;
    }
    const input: StillRequest = request.postDataJSON();
    submissions.push(input);
    const job: RenderJob = {
      id: 'mock-still-' + submissions.length,
      designId: input.designId,
      kind: 'still_hd',
      status: 'queued',
      creditCost: 1,
      createdAt: new Date().toISOString(),
    };
    if (!input.finalizeLightingProof) {
      // Mimic completed proof history. The worker diagnostics are fixture values.
      jobs.unshift({
        ...job,
        status: 'done',
        outputUrl: '/uploads/renders/mock-lighting-proof.png',
        payload: {
          ...input,
          designVersionId: 'mock-version-' + input.designRevision,
          meteredExposure: 2.73,
          softboxMeter: { watts: .24, mode: 'metered' },
        },
      });
    }
    await route.fulfill({ status: 202, json: job });
  });

  return { saves, submissions };
}

async function openRenderPanel(page: Page) {
  const panel = page.getByTestId('render-panel');
  if (!await panel.isVisible()) {
    await page.getByTestId('render-tray-tab').click();
  }
  await expect(panel.getByLabel('Still quality')).toBeVisible();
  await expect(panel.getByLabel('Room light output')).toHaveCount(0);
  await expect(panel.getByLabel('Render environment')).toHaveCount(0);
  for (const title of ['Camera & focus', 'Saved room settings']) {
    await panel.locator('summary').filter({ hasText: title }).click();
  }
  return panel;
}

async function openLighting(page: Page) {
  await page.getByTestId('lighting-tray-tab').click();
  const lighting = page.getByTestId('lighting-panel');
  await expect(lighting.getByLabel('Room light output')).toBeVisible();
  await expect(lighting.getByLabel('Sky light strength')).toBeVisible();
  await expect(lighting.locator('details[open]')).toHaveCount(0);
  for (const title of ['Environment & backdrop', 'Exposure & white balance', 'Soft fill & softbox']) {
    await lighting.locator('summary').filter({ hasText: title }).click();
  }
  return lighting;
}

test.use({ serviceWorkers: 'block', locale: 'en-US' });

test('saved room settings reopen as a lighting proof and High Detail uses the source revision', async ({ context, page, baseURL }) => {
  const appOrigin = new URL(baseURL!).origin;
  // Page mocks resolve first. Block unhandled backend traffic at the context level.
  await context.route(
    url => url.origin !== appOrigin || /^\/(api|lamna-auth|uploads|ws)(\/|$)/.test(url.pathname),
    route => route.abort(),
  );
  await context.routeWebSocket(/.*/, socket => socket.close());
  const { saves, submissions } = await setupWorkflowMocks(page);
  await login(page);
  await openWalkthroughDesign(page);
  const lights = await openLighting(page);

  const add = lights.getByRole('button', { name: 'Add light', exact: true });
  const fixture = lights.getByLabel('Room fixture', { exact: true });
  const output = lights.getByLabel('Fixture luminous output');
  await lights.getByLabel('Fixture type').selectOption('spot');
  await add.click();
  await expect(fixture).toBeVisible();
  const spot = await fixture.inputValue();
  await output.fill('950');
  await output.press('Tab');
  await lights.getByLabel('Fixture on', { exact: true }).uncheck();
  await lights.getByLabel('Fixture type').selectOption('rectangular-area');
  await add.click();
  await expect(output).toHaveValue('1200');
  await openRenderPanel(page);
  await openLighting(page);
  await expect(output).toHaveValue('1200');
  await fixture.selectOption(spot);
  await expect(output).toHaveValue('950');
  await expect(lights.getByLabel('Fixture on', { exact: true })).not.toBeChecked();
  await expect(lights.getByLabel('IES preset')).toBeHidden();
  await lights.getByText('Position & advanced fixture settings', { exact: true }).click();
  await expect(lights.getByLabel('IES preset')).toBeVisible();

  let panel = await openRenderPanel(page);
  await panel.getByLabel('Still quality').selectOption('proof');
  await panel.getByLabel('Still camera').selectOption('photo');
  await panel.getByLabel('Still format').selectOption('portrait');
  await page.getByRole('button', { name: 'Inspector', exact: true }).click();
  await expect(panel).toBeHidden();
  await page.getByTestId('render-tray-tab').click();
  await expect(panel.getByLabel('Still format')).toHaveValue('portrait');
  await panel.getByLabel('Camera aperture').selectOption('4');
  await panel.getByLabel('Focus distance (m)').fill('1.2');
  await openLighting(page);
  await lights.getByLabel('Render environment').selectOption('courtyard.hdr');
  await lights.getByLabel('Render contrast').selectOption('soft');
  await lights.getByLabel('Auto exposure for stills').check();
  await lights.getByLabel('Add soft fill for presentation renders').check();
  await lights.getByLabel('Custom rectangular softbox').check();
  await lights.getByLabel('Meter fill against existing room light').check();
  await lights.getByRole('button', { name: 'Daylight only', exact: true }).click();
  await openRenderPanel(page);

  const saveSettings = page.getByRole('button', { name: 'Save room render settings' });
  await saveSettings.click();
  await expect(page.getByText('Room render settings saved', { exact: true })).toBeVisible();

  const lighting = {
    cyclesProof: true,
    autoExposure: true,
    hdri: 'courtyard.hdr',
    tone: 'soft',
    fixtureOutputPercent: 0,
    presentationFill: true,
    softbox: { ambientPercent: 12 },
  };
  const stillFocus = { apertureFStop: 4, distanceM: 1.2 };
  const savedProof = saves[0];
  expect(savedProof).toMatchObject({ currentRevision: 2, ifMatch: 'W/"1"' });
  expect(savedProof.state.rooms.find(room => room.id === 'room-kitchen')?.renderSetup).toMatchObject({
    engine: 'cycles-cpu',
    lighting,
    stillFocus,
    stillFraming: { camera: 'photo', format: 'portrait', keepVerticals: true },
  });
  expect(savedProof.state.rooms.find(room => room.id === 'room-2')?.renderSetup).toBeUndefined();

  const reopenedDesign = page.waitForResponse(response =>
    new URL(response.url()).pathname === designPath && response.request().method() === 'GET' && response.ok());
  await page.reload();
  expect(await (await reopenedDesign).json()).toMatchObject({ currentRevision: 2 });
  await page.getByRole('button', { name: /^Save$/ }).waitFor();
  await openLighting(page);
  await expect(output).toHaveValue('950');
  await expect(lights.getByLabel('Fixture on', { exact: true })).not.toBeChecked();
  await expect(lights.getByLabel('Render environment')).toHaveValue('courtyard.hdr');
  await expect(lights.getByLabel('Render contrast')).toHaveValue('soft');
  await expect(lights.getByLabel('Auto exposure for stills')).toBeChecked();
  await expect(lights.getByLabel('Meter fill against existing room light')).toBeChecked();
  await expect(lights.getByRole('button', { name: 'Daylight only', exact: true })).toHaveAttribute('aria-pressed', 'true');
  panel = await openRenderPanel(page);
  await expect(panel.getByLabel('Still quality')).toHaveValue('proof');
  await expect(panel.getByLabel('Still camera')).toHaveValue('photo');
  await expect(panel.getByLabel('Still format')).toHaveValue('portrait');
  await expect(panel.getByLabel('Keep verticals straight in stills')).toBeChecked();
  await expect(panel.getByLabel('Camera aperture')).toHaveValue('4');
  await expect(panel.getByLabel('Focus distance (m)')).toHaveValue('1.2');

  await panel.getByTestId('render-hd-still-btn').click();
  await panel.locator('summary').filter({ hasText: 'Recent jobs' }).click();
  const proofRow = panel.getByRole('listitem').filter({ hasText: 'Lighting proof' });
  const promote = proofRow.getByRole('button', { name: /Render High Detail/ });
  await expect(promote).toBeEnabled();
  expect(submissions).toHaveLength(1);
  expect(submissions[0]).toMatchObject({
    designId: WALKTHROUGH_DESIGN_ID,
    designRevision: savedProof.currentRevision,
    kind: 'still_hd',
    roomId: 'room-kitchen',
    engine: 'cycles-cpu',
    lighting,
    stillFormat: 'portrait',
    stillFocus,
    camera: { keepVerticals: true, pos: expect.any(Array), target: expect.any(Array), fovDeg: expect.any(Number) },
  });
  expect(submissions[0].lighting).not.toHaveProperty('cyclesDetail');
  await expect(proofRow.getByTestId('render-metered-exposure')).toContainText('2.73 EV');
  await expect(proofRow.getByTestId('render-metered-softbox')).toContainText('0.24 W');

  // Save a later lighting choice before promoting the earlier proof.
  await openLighting(page);
  await lights.getByLabel('Render contrast').selectOption('balanced');
  await openRenderPanel(page);
  await saveSettings.click();
  await expect.poll(() => saves.at(-1)?.currentRevision).toBe(3);
  expect(saves.at(-1)?.state.rooms[0].renderSetup?.lighting.tone).toBe('balanced');
  await expect(saveSettings).toBeEnabled();
  await panel.locator('summary').filter({ hasText: 'Recent jobs' }).click();
  await promote.click();
  await expect(page.getByText('High Detail queued from the original proof', { exact: true })).toBeVisible();
  expect(submissions).toHaveLength(2);
  expect(submissions[1]).toEqual({
    designId: WALKTHROUGH_DESIGN_ID,
    kind: 'still_hd',
    sourceStillId: 'mock-still-1',
    finalizeLightingProof: true,
    useSourceRevision: true,
  });
  expect(saves).toHaveLength(2);
});

test('saving lighting keeps the camera draft and leaves saved framing unchanged', async ({ page }) => {
  const { saves } = await setupWorkflowMocks(page);
  await login(page);
  await openWalkthroughDesign(page);
  const panel = await openRenderPanel(page);
  await panel.getByLabel('Still format').selectOption('portrait');
  await panel.getByRole('button', { name: 'Save room render settings' }).click();
  await expect.poll(() => saves.length).toBe(1);
  await panel.getByLabel('Still format').selectOption('square');
  const lights = await openLighting(page);
  await lights.getByText('Cabinet LED strips', { exact: true }).click();
  await lights.getByTestId('add-shelf-led-strip').click();
  await lights.locator('summary').filter({ hasText: 'LED strip 1' }).click();
  await lights.getByLabel('Output (lm/m)').fill('450');
  await lights.getByLabel('Output (lm/m)').press('Tab');
  await lights.getByRole('button', { name: 'Dusk' }).click();
  await lights.getByLabel('Sky light strength').fill('1.25');
  await lights.getByLabel('Sky light strength').press('Tab');
  await lights.getByRole('button', { name: 'Save lighting' }).click();
  await expect.poll(() => saves.length).toBe(2);
  expect(saves[1].state.rooms[0].wardrobeInternals).toMatchObject([{ kind: 'led-strip', ledLumensPerM: 450 }]);
  expect(saves[1].state.rooms[0].renderSetup).toMatchObject({
    stillFraming: { format: 'portrait' }, lighting: { timeOfDay: 'dusk', hdriStrength: 1.25 },
  });
  await openRenderPanel(page);
  await expect(panel.getByLabel('Still format')).toHaveValue('square');
});
