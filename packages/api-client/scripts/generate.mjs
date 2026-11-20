/**
 * Generate `src/generated.ts` from Design OpenAPI paths (X2).
 * Run after `npm -w server run openapi:generate`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const specPath = path.join(repoRoot, 'server/src/openapi/openapi.generated.json');
const dest = path.join(here, '../src/generated.ts');

let paths = {};
if (fs.existsSync(specPath)) {
  const raw = JSON.parse(fs.readFileSync(specPath, 'utf8'));
  paths = raw.paths ?? {};
}

const pathKeys = Object.keys(paths).sort();
const lit = pathKeys.map((p) => `  ${JSON.stringify(p)},`).join('\n');

const out = `/* eslint-disable */
/** Generated from server/src/openapi/openapi.generated.json — do not edit. */
export const GENERATED_OPENAPI_PATHS = [
${lit}
] as const;

export type GeneratedOpenApiPath = (typeof GENERATED_OPENAPI_PATHS)[number];

export interface GeneratedClientOptions {
  baseUrl: string;
  getToken: () => string;
}

function fillPath(p: string, params?: Record<string, string>): string {
  if (!params) return p;
  let outPath = p;
  for (const [k, v] of Object.entries(params)) {
    outPath = outPath.replace(\`{\${k}}\`, encodeURIComponent(v));
  }
  return outPath;
}

export function createGeneratedClient(opts: GeneratedClientOptions) {
  const base = opts.baseUrl.replace(/\\/$/, '');
  return {
    async request(
      method: string,
      path: GeneratedOpenApiPath | string,
      init?: {
        pathParams?: Record<string, string>;
        query?: Record<string, string | number | undefined>;
        body?: unknown;
      }
    ): Promise<unknown> {
      const rel = fillPath(path, init?.pathParams);
      const url = new URL(base + (rel.startsWith('/') ? rel : \`/\${rel}\`));
      for (const [k, v] of Object.entries(init?.query ?? {})) {
        if (v === undefined) continue;
        url.searchParams.set(k, String(v));
      }
      const headers: Record<string, string> = {
        Authorization: \`Bearer \${opts.getToken()}\`,
        Accept: 'application/json',
      };
      const hasBody = init?.body !== undefined && method.toUpperCase() !== 'GET';
      if (hasBody) headers['Content-Type'] = 'application/json';
      const res = await fetch(url.toString(), {
        method: method.toUpperCase(),
        headers,
        body: hasBody ? JSON.stringify(init?.body) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(\`HTTP \${res.status} \${method} \${rel}\`);
      }
      return json;
    },
  };
}

export type GeneratedClient = ReturnType<typeof createGeneratedClient>;
`;

fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, out, 'utf8');
console.log(`Wrote ${path.relative(repoRoot, dest)} (${pathKeys.length} paths)`);
