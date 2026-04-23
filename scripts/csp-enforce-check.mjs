#!/usr/bin/env node
/**
 * WS-X-35 — CSP / Trusted Types enforcement check.
 *
 * Greps the running server's helmet config to make sure:
 *   - `contentSecurityPolicy` is enabled (not `false`)
 *   - `script-src` does NOT contain `'unsafe-inline'` or `'unsafe-eval'`
 *   - a `require-trusted-types-for 'script'` directive is present
 *   - `Strict-Transport-Security` is enabled
 *
 * Pure static check — runs in <1s on CI so PRs that loosen CSP fail
 * fast. Pair with the runtime DevTools "issues" panel locally for
 * dynamic violations.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const APP_PATH = path.resolve('server/src/app.ts');

async function main() {
  const src = await readFile(APP_PATH, 'utf8');
  const failures = [];

  if (/contentSecurityPolicy\s*:\s*false/i.test(src)) {
    failures.push("contentSecurityPolicy is set to false in server/src/app.ts — CSP must be enforced.");
  }
  if (/['\"]unsafe-inline['\"]/i.test(src) && /script-src/i.test(src)) {
    if (/script-src[^]*?['\"]unsafe-inline['\"]/i.test(src)) {
      failures.push("script-src contains 'unsafe-inline' — strip it or use a nonce.");
    }
  }
  if (/script-src[^]*?['\"]unsafe-eval['\"]/i.test(src)) {
    failures.push("script-src contains 'unsafe-eval' — Trusted Types cannot be enforced with eval allowed.");
  }
  if (!/require-trusted-types-for/i.test(src) && !/requireTrustedTypesFor/.test(src)) {
    failures.push("Missing `require-trusted-types-for 'script'` (or helmet's requireTrustedTypesFor) in app.ts.");
  }
  if (!/strictTransportSecurity|Strict-Transport-Security|hsts/i.test(src)) {
    failures.push("Missing HSTS / Strict-Transport-Security in helmet config.");
  }

  if (failures.length) {
    console.error('csp-enforce-check: FAIL');
    for (const f of failures) console.error('  - ' + f);
    process.exit(1);
  }
  console.log('csp-enforce-check: OK');
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
