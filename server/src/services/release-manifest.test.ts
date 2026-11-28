import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildReleaseManifest,
  contentHash,
  hashRuntimeTree,
  productionEngineProblem,
  releaseIdentityFromParts,
  renderDonePayload,
} from './release-manifest.js';

const parts = {
  designPackageHash: 'aaa',
  parametricPackageHash: 'bbb',
  cutlistPackageHash: 'ccc',
  lockfileHash: 'ddd',
  renderScriptHash: 'eee',
  migrationHash: 'fff',
  parametricBundleHash: 'ggg',
  cutlistBundleHash: 'hhh',
};

describe('release identity', () => {
  it('reproduces one identity and changes when the worker script changes', () => {
    expect(releaseIdentityFromParts(parts)).toBe(releaseIdentityFromParts(parts));
    expect(releaseIdentityFromParts({ ...parts, renderScriptHash: 'camera' })).not.toBe(releaseIdentityFromParts(parts));
  });

  it('hashes the lockfile, render script, and migrations from this tree', () => {
    const first = buildReleaseManifest();
    const second = buildReleaseManifest();
    expect(first.releaseIdentity).toBe(second.releaseIdentity);
    expect(first.lockfileHash).toMatch(/^[a-f0-9]{12}$/);
    expect(first.renderScriptHash).toMatch(/^[a-f0-9]{12}$/);
    expect(first.migrationHash).toMatch(/^[a-f0-9]{12}$/);
    expect(first.git).toBe('unpinned');
    expect(first.parametricBundleHash).toMatch(/^[a-f0-9]{12}$/);
    expect(first.cutlistBundleHash).toMatch(/^[a-f0-9]{12}$/);
    expect(renderDonePayload({ camera: [1, 0, 0] }, { still: '720' }, first.releaseIdentity)).toMatchObject({
      camera: [1, 0, 0], still: '720', workerBuildId: first.releaseIdentity, releaseIdentity: first.releaseIdentity,
    });
    const drifted = renderDonePayload({ camera: [1, 0, 0] }, undefined, 'other-worker', first.releaseIdentity);
    expect(drifted.workerBuildId).not.toBe(drifted.releaseIdentity);
    expect(productionEngineProblem('production', { parametricBundleHash: 'unbuilt', cutlistBundleHash: 'abc' }))
      .toMatch(/built parametric/);
    expect(productionEngineProblem('test', { parametricBundleHash: 'unbuilt', cutlistBundleHash: 'unbuilt' })).toBeUndefined();
  });

  it('changes the migration identity when SQL bytes change and the path does not', () => {
    const before = contentHash([{ name: '20261121/migration.sql', bytes: 'alter table work_order add column release_key text;' }]);
    const after = contentHash([{ name: '20261121/migration.sql', bytes: 'alter table work_order add column release_key text; -- edited' }]);
    expect(after).not.toBe(before);
    expect(contentHash([{ name: '20261121/migration.sql', bytes: 'alter table work_order add column release_key text;' }])).toBe(before);
  });

  it('changes when a sibling module changes and index.js does not', () => {
    const dirs: string[] = [];
    const root = mkdtempSync(path.join(tmpdir(), 'lamna-runtime-'));
    dirs.push(root);
    try {
      const index = 'export * from "./carcass.js";\n';
      writeFileSync(path.join(root, 'index.js'), index);
      writeFileSync(path.join(root, 'carcass.js'), 'export const leg = 580;\n');
      const before = hashRuntimeTree(root);
      writeFileSync(path.join(root, 'carcass.js'), 'export const leg = 581;\n');
      const after = hashRuntimeTree(root);
      expect(after).not.toBe(before);
      expect(after).toMatch(/^[a-f0-9]{12}$/);
      mkdirSync(path.join(root, 'empty-child'));
      expect(hashRuntimeTree(path.join(root, 'missing'))).toBe('unbuilt');
    } finally {
      for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
    }
  });
});
