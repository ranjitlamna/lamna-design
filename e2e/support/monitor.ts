import type { Page, TestInfo } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

function loadAllowlist(name: 'console' | 'network'): string[] {
  try {
    return JSON.parse(
      readFileSync(path.join(process.cwd(), 'e2e/support/allowlists', `${name}.json`), 'utf8')
    ) as string[];
  } catch {
    return [];
  }
}

export type MonitorLog = {
  consoleErrors: string[];
  consoleWarnings: string[];
  pageErrors: string[];
  badResponses: { url: string; status: number; method: string }[];
  /** Per-test substrings allowed on top of the shared allowlists (see `allowInTest`). */
  testAllow: { console: string[]; network: string[] };
};

/** Narrow, per-test allowance for errors a spec triggers on purpose. */
export function allowInTest(log: MonitorLog, allow: { console?: string[]; network?: string[] }): void {
  log.testAllow.console.push(...(allow.console ?? []));
  log.testAllow.network.push(...(allow.network ?? []));
}

export function attachPageMonitor(page: Page): MonitorLog {
  const log: MonitorLog = {
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    badResponses: [],
    testAllow: { console: [], network: [] },
  };
  const consoleAllow = loadAllowlist('console');
  const networkAllow = loadAllowlist('network');

  page.on('pageerror', (err) => {
    log.pageErrors.push(String(err));
  });

  page.on('console', (msg) => {
    const text = msg.text();
    if (msg.type() === 'error') {
      if (!consoleAllow.some((a) => text.includes(a))) log.consoleErrors.push(text);
    }
    if (msg.type() === 'warning') {
      if (!consoleAllow.some((a) => text.includes(a))) log.consoleWarnings.push(text);
    }
  });

  page.on('response', (res) => {
    const status = res.status();
    const url = res.url();
    if (status < 400) return;
    if (status === 412) return;
    if (networkAllow.some((a) => url.includes(a))) return;
    log.badResponses.push({ url, status, method: res.request().method() });
  });

  return log;
}

export function assertMonitorClean(log: MonitorLog): void {
  const consoleAllowed = (t: string) => log.testAllow.console.some((a) => t.includes(a));
  const pageErrors = log.pageErrors.filter((e) => !consoleAllowed(e));
  const consoleErrors = log.consoleErrors.filter((e) => !consoleAllowed(e));
  const badResponses = log.badResponses.filter(
    (r) => !log.testAllow.network.some((a) => r.url.includes(a))
  );
  if (pageErrors.length) {
    throw new Error(`pageerror: ${pageErrors.join('\n')}`);
  }
  if (consoleErrors.length) {
    throw new Error(`console.error: ${consoleErrors.join('\n')}`);
  }
  if (badResponses.length) {
    const lines = badResponses.map((r) => `${r.status} ${r.method} ${r.url}`);
    throw new Error(`unexpected HTTP responses:\n${lines.join('\n')}`);
  }
}

export async function attachMonitorReport(testInfo: TestInfo, log: MonitorLog): Promise<void> {
  const text = [
    `consoleErrors: ${log.consoleErrors.length}`,
    `consoleWarnings: ${log.consoleWarnings.length}`,
    `pageErrors: ${log.pageErrors.length}`,
    `badResponses: ${log.badResponses.length}`,
    '',
    ...log.consoleErrors.map((e) => `console.error: ${e}`),
    ...log.pageErrors.map((e) => `pageerror: ${e}`),
    ...log.badResponses.map((r) => `http: ${r.status} ${r.url}`),
  ].join('\n');
  await testInfo.attach('browser-monitor', { body: text, contentType: 'text/plain' });
}
