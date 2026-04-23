/**
 * WS-X-31 — compares Express v1 route count vs OpenAPI generated paths (rough parity gate).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const V1_DIR = path.join(ROOT, 'src', 'routes', 'v1');
const INDEX = fs.readFileSync(path.join(V1_DIR, 'index.ts'), 'utf8');
const OPENAPI = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'src', 'openapi', 'openapi.generated.json'), 'utf8')
);

function routerVarToBasename(varName) {
  const m = varName.match(/^(\w+)Router$/);
  if (!m) return null;
  return m[1].replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
}

function joinPaths(mount, routePath) {
  const m = mount === '/' ? '' : mount.replace(/\/$/, '');
  const r = routePath === '/' ? '' : routePath.startsWith('/') ? routePath : `/${routePath}`;
  const full = `${m}${r}` || '/';
  return full.replace(/\/+/g, '/');
}

function extractMounts(src) {
  const mounts = [];
  const re = /v1\.use\(\s*'([^']*)'\s*,\s*(\w+)\s*\)/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    mounts.push({ mount: m[1] === '/' ? '' : m[1], varName: m[2] });
  }
  return mounts;
}

function extractDirectGets(src) {
  const out = [];
  const re = /v1\.(get|post|put|patch|delete)\(\s*'([^']+)'/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    out.push({ method: m[1].toUpperCase(), path: m[2] });
  }
  return out;
}

function extractRouterRoutes(fileSrc) {
  const routes = [];
  const patterns = [
    /router\.(get|post|put|patch|delete)\(\s*'([^']+)'/g,
    /router\.(get|post|put|patch|delete)\(\s*\r?\n\s*'([^']+)'/g,
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(fileSrc)) !== null) {
      const p = m[2];
      if (p.startsWith('/')) routes.push({ method: m[1].toUpperCase(), path: p });
    }
  }
  return routes;
}

const routeKeys = new Set();
for (const d of extractDirectGets(INDEX)) {
  routeKeys.add(`${d.method} ${joinPaths('', d.path)}`);
}
const mounts = extractMounts(INDEX);
for (const { mount, varName } of mounts) {
  const base = routerVarToBasename(varName);
  if (!base) continue;
  const filePath = path.join(V1_DIR, `${base}.ts`);
  if (!fs.existsSync(filePath)) continue;
  const body = fs.readFileSync(filePath, 'utf8');
  const routes = extractRouterRoutes(body);
  for (const r of routes) {
    const full = joinPaths(mount, r.path);
    routeKeys.add(`${r.method} ${full}`);
  }
}
const routeCount = routeKeys.size;

let openapiOps = 0;
for (const spec of Object.values(OPENAPI.paths ?? {})) {
  for (const m of Object.keys(spec)) {
    if (['get', 'post', 'put', 'patch', 'delete'].includes(m)) openapiOps += 1;
  }
}
// eslint-disable-next-line no-console
console.log(JSON.stringify({ expressV1RouteHandlers: routeCount, openapiOperations: openapiOps }, null, 2));
const diff = Math.abs(routeCount - openapiOps);
if (diff > 40) {
  // eslint-disable-next-line no-console
  console.error('OpenAPI operation count diverges from Express scan — run `npm -w server run openapi:generate`');
  process.exit(1);
}
