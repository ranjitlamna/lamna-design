import { test, expect } from '@playwright/test';

const mockLoginResponse = {
  token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' + btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })),
  user: {
    id: 1,
    email: 'test@lamna.com',
    phone: '9999999999',
    firstName: 'Test',
    lastName: 'User',
    roles: ['user'],
    permissions: [],
  },
};

async function setupAuthMock(page: import('@playwright/test').Page) {
  await page.route('**/auth/login', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockLoginResponse) })
  );
  await page.route('**/auth/logout', (route) => route.fulfill({ status: 200 }));
  await page.route('**/auth/profile', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: mockLoginResponse.user }) })
  );
  await page.route('**/auth/refresh', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ token: mockLoginResponse.token }) })
  );
  await page.route('**/projects', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) })
  );
  await page.route('**/stock-modules/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [] }) })
  );
  await page.route('**/laminate-master', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) })
  );
}

async function loginAndGoToDesign(page: import('@playwright/test').Page) {
  await page.goto('/login');
  await page.locator('input[name="identifier"]').fill('9999999999');
  await page.locator('input[name="password"]').fill('000000');
  await page.getByRole('button', { name: /Sign in/i }).click();
  await page.waitForURL(/.*projects/, { timeout: 15000 });
  await page.getByRole('button', { name: 'New Design', exact: true }).click();
  await page.waitForURL(/.*design/, { timeout: 15000 });
}

test.describe('Lamna Design E2E', () => {
  test.beforeEach(async ({ page }) => {
    await setupAuthMock(page);
  });

  test('should show login screen and sign in with default credentials', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/.*login/);
    await expect(page.getByRole('heading', { name: /Lamna Design/i })).toBeVisible();

    const identifier = page.locator('input[name="identifier"]');
    const password = page.locator('input[name="password"]');
    await expect(identifier).toHaveValue('9999999999');
    await expect(password).toHaveValue('000000');

    await page.getByRole('button', { name: /Sign in/i }).click();
    await page.waitForURL(/.*projects/, { timeout: 15000 });
  });

  test('should show projects list after login', async ({ page }) => {
    await page.goto('/login');
    await page.locator('input[name="identifier"]').fill('9999999999');
    await page.locator('input[name="password"]').fill('000000');
    await page.getByRole('button', { name: /Sign in/i }).click();
    await page.waitForURL(/.*projects/, { timeout: 15000 });

    await expect(page.getByText('My Projects')).toBeVisible();
    await expect(page.getByRole('button', { name: 'New Design', exact: true })).toBeVisible();
  });

  test('should show design workspace after New Design', async ({ page }) => {
    await loginAndGoToDesign(page);
    await expect(page.getByRole('button', { name: /^Save/ })).toBeVisible();
  });

  test('should have Catalog and Build Module tabs', async ({ page }) => {
    await loginAndGoToDesign(page);

    const panel = page.getByTestId('catalog-panel');
    await expect(panel.getByRole('button', { name: 'Catalog' })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Build Module' })).toBeVisible();
  });

  test('should switch to Build Module tab', async ({ page }) => {
    await loginAndGoToDesign(page);

    await page.getByRole('button', { name: 'Build Module' }).click();
    await expect(page.getByRole('button', { name: 'Add Panel' })).toBeVisible();
  });

  test('should have view selector buttons', async ({ page }) => {
    await loginAndGoToDesign(page);

    await expect(page.getByText('View:', { exact: true })).toBeVisible();
    await expect(page.getByLabel('top view')).toBeVisible();
    await expect(page.getByLabel('front view')).toBeVisible();
  });

  test('should have draw tools (Door, Window, Column, Beam)', async ({ page }) => {
    await loginAndGoToDesign(page);

    await expect(page.getByRole('button', { name: 'Door' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Window' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Column' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Beam' })).toBeVisible();
  });

  test('should switch to front view', async ({ page }) => {
    await loginAndGoToDesign(page);

    await page.getByLabel('front view').click();
    await expect(page.getByLabel('front view')).toBeVisible();
  });

  test('should have Fit button', async ({ page }) => {
    await loginAndGoToDesign(page);

    await expect(page.getByRole('button', { name: 'Fit' })).toBeVisible();
  });

  test('should edit design name', async ({ page }) => {
    await loginAndGoToDesign(page);

    const nameInput = page.locator('input[placeholder="Design name"]');
    await expect(nameInput).toBeVisible();
    await nameInput.fill('My Kitchen');
    await expect(nameInput).toHaveValue('My Kitchen');
  });

  test('should have Export and Grid buttons', async ({ page }) => {
    await loginAndGoToDesign(page);

    await expect(page.getByRole('button', { name: 'Export Plan' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Grid' })).toBeVisible();
  });

  test('should toggle grid', async ({ page }) => {
    await loginAndGoToDesign(page);

    const gridBtn = page.getByRole('button', { name: 'Grid' });
    await gridBtn.click();
  });

  test('should show room dimensions when walls exist', async ({ page }) => {
    await loginAndGoToDesign(page);

    await expect(page.getByText(/×.*mm/).first()).toBeVisible({ timeout: 5000 });
  });

  test('should click Fit button', async ({ page }) => {
    await loginAndGoToDesign(page);
    await page.getByRole('button', { name: 'Fit' }).click();
  });

  test('should have zoom in and zoom out buttons', async ({ page }) => {
    await loginAndGoToDesign(page);

    await expect(page.getByLabel('Zoom out')).toBeVisible();
    await expect(page.getByLabel('Zoom in')).toBeVisible();
    await page.getByLabel('Zoom in').click();
    await page.getByLabel('Zoom out').click();
  });

  test('should create room from dimensions', async ({ page }) => {
    await loginAndGoToDesign(page);

    await page.getByRole('button', { name: 'Create Room' }).click();
    await expect(page.getByRole('heading', { name: 'Create Room' })).toBeVisible();
    await page.getByLabel('Width (mm)').fill('5000');
    await page.getByLabel('Length (mm)').fill('4000');
    await page.getByLabel('Height (mm)').fill('2800');
    await page.getByRole('button', { name: 'Create', exact: true }).click();

    await expect(page.getByText('5000×4000 mm').first()).toBeVisible({ timeout: 5000 });
  });

  test('should show Draw Walls button', async ({ page }) => {
    await loginAndGoToDesign(page);
    await expect(page.getByRole('button', { name: 'Draw Walls' })).toBeVisible();
  });

  test('should toggle Beam draw mode', async ({ page }) => {
    await loginAndGoToDesign(page);

    await page.getByRole('button', { name: 'Beam' }).click();
    await expect(page.getByText(/Click to set beam start/i)).toBeVisible();
  });
});
