import { defineConfig, devices } from '@playwright/test';

const qaInspector = process.env.VITE_QA_INSPECTOR === '1' || process.env.QA_E2E === '1';
const e2ePort = Number(process.env.QA_E2E_PORT) || (qaInspector ? 5174 : 5173);
const e2eBaseUrl = `http://localhost:${e2ePort}`;
const nightly = process.env.PLAYWRIGHT_NIGHTLY === '1';
const live = process.env.PLAYWRIGHT_LIVE === '1';
const quarantine = process.env.QA_QUARANTINE === '1';
const crossBrowser = process.env.PLAYWRIGHT_CROSS_BROWSER === '1';

export default defineConfig({
  testDir: '.',
  testMatch: [
    'e2e/**/*.spec.ts',
    'tests/e2e/**/*.spec.ts',
    'tests/visual/**/*.spec.ts',
    'tests/perf/**/*.spec.ts',
  ],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  timeout: 60_000,
  grep: nightly && live ? /@nightly|@live/ : nightly ? /@nightly/ : live ? /@live/ : undefined,
  grepInvert: nightly || live ? /@quarantine/ : quarantine ? undefined : /@live|@nightly|@quarantine/,
  snapshotPathTemplate: '{testDir}/{testFilePath}-snapshots/{arg}-{projectName}{ext}',
  reporter: process.env.CI
    ? [
        ['github'],
        ['html', { open: 'never', outputFolder: 'qa/reports/playwright' }],
        ['junit', { outputFile: 'qa/reports/junit-e2e.xml' }],
        ['list'],
      ]
    : [
        ['html', { open: 'never', outputFolder: 'qa/reports/playwright' }],
        ['list'],
      ],
  use: {
    baseURL: e2eBaseUrl,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    ...(crossBrowser
      ? [
          { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
          { name: 'webkit', use: { ...devices['Desktop Safari'] } },
        ]
      : []),
  ],
  webServer: {
    command: qaInspector
      ? `cross-env VITE_QA_INSPECTOR=1 npm -w web run dev -- --port ${e2ePort}`
      : `npm -w web run dev -- --port ${e2ePort}`,
    url: e2eBaseUrl,
    reuseExistingServer: !process.env.CI && !qaInspector,
    timeout: 120_000,
    env: qaInspector ? { VITE_QA_INSPECTOR: '1' } : {},
  },
});
