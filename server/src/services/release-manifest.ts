import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function sha12(bytes: Buffer | string) {
  return createHash('sha256').update(bytes).digest('hex').slice(0, 12);
}

function readPackage(relativePath: string) {
  const text = readFileSync(path.join(root, relativePath), 'utf8');
  const version = (JSON.parse(text) as { version?: string }).version ?? '0';
  return { version, hash: sha12(text) };
}

export function contentHash(entries: Array<{ name: string; bytes: Buffer | string }>): string {
  const hash = createHash('sha256');
  for (const entry of [...entries].sort((a, b) => a.name.localeCompare(b.name))) {
    hash.update(entry.name);
    hash.update('\0');
    hash.update(entry.bytes);
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 12);
}

function hashTree(relativeDir: string) {
  const abs = path.join(root, relativeDir);
  const entries: Array<{ name: string; bytes: Buffer }> = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else entries.push({ name: path.relative(abs, full).split('\\').join('/'), bytes: readFileSync(full) });
    }
  };
  walk(abs);
  return contentHash(entries);
}

function hashJsDirectory(abs: string): string {
  if (!existsSync(abs) || !statSync(abs).isDirectory()) return 'unbuilt';
  const entries: Array<{ name: string; bytes: Buffer }> = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name.endsWith('.js')) entries.push({ name: path.relative(abs, full).split('\\').join('/'), bytes: readFileSync(full) });
    }
  };
  walk(abs);
  if (entries.length === 0) return 'unbuilt';
  return contentHash(entries);
}

/** Every runtime JavaScript file under a built package. A sibling change moves the hash when index.js does not. */
export function hashRuntimeTree(absDir: string): string {
  return hashJsDirectory(absDir);
}

function hashBundle(relativeDir: string) {
  return hashJsDirectory(path.join(root, relativeDir));
}

export interface ReleaseIdentityParts {
  designPackageHash: string;
  parametricPackageHash: string;
  cutlistPackageHash: string;
  lockfileHash: string;
  renderScriptHash: string;
  migrationHash: string;
  parametricBundleHash: string;
  cutlistBundleHash: string;
}

/** Same inputs always reproduce this identity. A worker-script edit changes it. */
export function releaseIdentityFromParts(parts: ReleaseIdentityParts): string {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16);
}

/** Versions and content hashes for the candidate a second engineer can reproduce. */
export function buildReleaseManifest() {
  const design = readPackage('package.json');
  const parametric = readPackage('packages/parametric/package.json');
  const cutlist = readPackage('packages/cutlist-engine/package.json');
  const lockfileHash = sha12(readFileSync(path.join(root, 'package-lock.json')));
  const renderScriptHash = sha12(readFileSync(path.join(root, 'server/scripts/blender-render.py')));
  const migrationHash = hashTree('server/prisma/migrations');
  const parametricBundleHash = hashBundle('packages/parametric/dist');
  const cutlistBundleHash = hashBundle('packages/cutlist-engine/dist');
  const identity = releaseIdentityFromParts({
    designPackageHash: design.hash,
    parametricPackageHash: parametric.hash,
    cutlistPackageHash: cutlist.hash,
    lockfileHash,
    renderScriptHash,
    migrationHash,
    parametricBundleHash,
    cutlistBundleHash,
  });
  return {
    schema: 'lamna.release.v1' as const,
    designVersion: design.version,
    designPackageHash: design.hash,
    parametricVersion: parametric.version,
    parametricPackageHash: parametric.hash,
    cutlistEngineVersion: cutlist.version,
    cutlistPackageHash: cutlist.hash,
    lockfileHash,
    renderScriptHash,
    migrationHash,
    parametricBundleHash,
    cutlistBundleHash,
    releaseIdentity: identity,
    git: process.env.LAMNA_RELEASE_GIT ?? 'unpinned',
    renderScript: 'server/scripts/blender-render.py',
    still4k: '3840x2160',
    printFixture: '1:50 prints 1000 mm as 20 mm',
    hardware: 'Purchased hinges and runners stay unresolved until the signed sheet binds a digest, revision, datum, part, face, and handedness.',
  };
}

export function currentReleaseIdentity(): string {
  return buildReleaseManifest().releaseIdentity;
}

/** A production issue cannot ship an engine that was never built. */
export function productionEngineProblem(
  nodeEnv: string,
  parts: Pick<ReleaseIdentityParts, 'parametricBundleHash' | 'cutlistBundleHash'>,
): string | undefined {
  if (nodeEnv !== 'production') return undefined;
  if (parts.parametricBundleHash === 'unbuilt' || parts.cutlistBundleHash === 'unbuilt') {
    return 'Production release needs a built parametric engine and a built cutlist engine.';
  }
  return undefined;
}

/** The finished render job keeps the worker identity beside the release identity. */
export function renderDonePayload(
  stored: unknown,
  extra: Record<string, unknown> | undefined,
  workerBuildId: string,
  releaseIdentity = currentReleaseIdentity(),
): Record<string, unknown> {
  const base = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored as Record<string, unknown> : {};
  return { ...base, ...(extra ?? {}), workerBuildId, releaseIdentity };
}
