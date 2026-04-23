/**
 * Scans `src/routes/v1/index.ts` + mounted router files and emits
 * `src/openapi/openapi.generated.json` (OpenAPI 3.1 paths) for /api/v1.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const V1_DIR = path.join(ROOT, 'src', 'routes', 'v1');
const INDEX = fs.readFileSync(path.join(V1_DIR, 'index.ts'), 'utf8');

function routerVarToBasename(varName) {
  const m = varName.match(/^(\w+)Router$/);
  if (!m) return null;
  const base = m[1];
  const kebab = base.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
  return kebab;
}

function joinPaths(mount, routePath) {
  const m = mount === '/' ? '' : mount.replace(/\/$/, '');
  const r = routePath === '/' ? '' : routePath.startsWith('/') ? routePath : `/${routePath}`;
  const full = `${m}${r}` || '/';
  return full.replace(/\/+/g, '/');
}

function expressToOpenapi(p) {
  return p.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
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

const mounts = extractMounts(INDEX);
const direct = extractDirectGets(INDEX);
const paths = {};

function addPath(method, openApiPath, summary) {
  if (!paths[openApiPath]) paths[openApiPath] = {};
  paths[openApiPath][method.toLowerCase()] = {
    summary: summary || `${method} ${openApiPath}`,
    responses: {
      '200': { description: 'OK' },
      default: { description: 'Error' },
    },
  };
}

for (const d of direct) {
  const op = expressToOpenapi(d.path);
  addPath(d.method, op, `Anonymous / auth-adjacent: ${d.method} ${d.path}`);
}

for (const { mount, varName } of mounts) {
  const base = routerVarToBasename(varName);
  if (!base) continue;
  const filePath = path.join(V1_DIR, `${base}.ts`);
  if (!fs.existsSync(filePath)) continue;
  const body = fs.readFileSync(filePath, 'utf8');
  const routes = extractRouterRoutes(body);
  for (const r of routes) {
    const full = joinPaths(mount, r.path);
    const op = expressToOpenapi(full);
    addPath(r.method, op, `${base}: ${r.method} ${full}`);
  }
}

const out = {
  openapi: '3.1.0',
  info: { title: 'Lamna Design API (generated paths)', version: '0.0.0' },
  paths,
};

const dest = path.join(ROOT, 'src', 'openapi', 'openapi.generated.json');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, JSON.stringify(out, null, 2), 'utf8');
// eslint-disable-next-line no-console
console.log(`Wrote ${path.relative(ROOT, dest)} (${Object.keys(paths).length} paths)`);
