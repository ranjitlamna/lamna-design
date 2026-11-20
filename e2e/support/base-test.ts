import { test as base, expect } from '@playwright/test';
import { attachMonitorReport, attachPageMonitor, assertMonitorClean, type MonitorLog } from './monitor';

type MonitorFixtures = {
  monitorLog: MonitorLog;
};

export const test = base.extend<MonitorFixtures>({
  monitorLog: [
    async ({ page }, use, testInfo) => {
      const log = attachPageMonitor(page);
      await use(log);
      try {
        assertMonitorClean(log);
      } catch (err) {
        await attachMonitorReport(testInfo, log);
        throw err;
      }
      if (log.consoleWarnings.length) {
        await testInfo.attach('console-warnings', {
          body: log.consoleWarnings.join('\n'),
          contentType: 'text/plain',
        });
      }
    },
    { auto: true },
  ],
});

export { expect };
