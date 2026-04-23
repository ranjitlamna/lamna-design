/* eslint-disable no-console */
import { PrismaClient } from '@prisma/client';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs/promises';

/**
 * Backfill script for the LamnaPlus inversion refactor.
 *
 * Walks every legacy `Project` / `Material` row in the local DB and:
 *
 *   1. Mirrors the `Project` into LamnaPlus (POST /projects) so existing
 *      designs gain a stable `lamnaPlusProjectId`. Already-linked projects
 *      are skipped.
 *   2. Pushes each `Material` into LamnaPlus (POST /materials) under its
 *      project, then upserts a `LamnaPlusMaterialMap` row so the legacy
 *      cutlist push keeps resolving.
 *   3. Backfills `Design.lamnaPlusProjectId` so the live-sync engine starts
 *      writing into the right LP project on the next save.
 *
 * The script is idempotent — re-running it is safe and will only push new
 * rows. By default it runs DRY: prints what it would do without hitting LP.
 * Pass `--apply` to actually call LamnaPlus and write to the local DB.
 *
 * Configuration (env):
 *   - LAMNAPLUS_API_URL   Base URL of the LamnaPlus REST surface
 *   - LAMNAPLUS_TOKEN     A JWT with permission to create projects/materials
 *                         in every org touched by this script
 *   - REPORT_PATH         Optional: file to write a JSON migration report to
 *
 * Usage:
 *   node prisma/migration-scripts/backfill-lamnaplus-links.mjs           # dry run
 *   node prisma/migration-scripts/backfill-lamnaplus-links.mjs --apply
 */

const APPLY = process.argv.includes('--apply');
const LP_URL = (process.env.LAMNAPLUS_API_URL ?? '').replace(/\/$/, '');
const LP_TOKEN = process.env.LAMNAPLUS_TOKEN ?? '';
const REPORT_PATH = process.env.REPORT_PATH;
const ORG_FILTER = process.env.ORG_ID || null; // optional: restrict to one org for staged rollouts
const RATE_DELAY_MS = Number(process.env.RATE_DELAY_MS ?? 50); // gentle pacing between LP calls

if (APPLY && (!LP_URL || !LP_TOKEN)) {
  console.error('Refusing to apply: set LAMNAPLUS_API_URL and LAMNAPLUS_TOKEN.');
  process.exit(2);
}

const prisma = new PrismaClient();
const report = {
  startedAt: new Date().toISOString(),
  apply: APPLY,
  projects: { total: 0, alreadyLinked: 0, pushed: 0, failed: 0 },
  materials: { total: 0, mapped: 0, pushed: 0, failed: 0 },
  designs: { total: 0, backfilled: 0, alreadyLinked: 0 },
  errors: /** @type {Array<{ kind: string; id?: string; message: string }>} */ ([]),
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function lpRequest(method, path, body) {
  const url = `${LP_URL}${path.startsWith('/') ? path : '/' + path}`;
  const headers = {
    Authorization: `Bearer ${LP_TOKEN}`,
    Cookie: `auth_token=${LP_TOKEN}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    let res;
    try {
      res = await fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (err) {
      lastErr = err;
      await sleep(500 * attempt);
      continue;
    }
    const text = await res.text();
    let parsed;
    try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
    if (res.ok) {
      if (RATE_DELAY_MS > 0) await sleep(RATE_DELAY_MS);
      return parsed;
    }
    // Retry on 429 + 5xx, fail fast on 4xx.
    if (res.status === 429 || res.status >= 500) {
      lastErr = new Error(`LP ${method} ${path} -> ${res.status} ${typeof parsed === 'string' ? parsed : JSON.stringify(parsed)}`);
      await sleep(800 * attempt);
      continue;
    }
    throw new Error(`LP ${method} ${path} -> ${res.status} ${typeof parsed === 'string' ? parsed : JSON.stringify(parsed)}`);
  }
  throw lastErr ?? new Error(`LP ${method} ${path}: exhausted retries`);
}

function unwrapId(raw) {
  if (raw && typeof raw === 'object') {
    if (typeof raw.id === 'number') return raw.id;
    if (raw.data && typeof raw.data === 'object' && typeof raw.data.id === 'number') return raw.data.id;
  }
  return null;
}

async function backfillProject(p) {
  report.projects.total++;
  if (p.lamnaPlusProjectId) {
    report.projects.alreadyLinked++;
    return Number(p.lamnaPlusProjectId);
  }
  if (!APPLY) {
    console.log(`[dry] would push project "${p.name}" (orgId=${p.orgId})`);
    return null;
  }
  try {
    const created = await lpRequest('POST', '/projects', { name: p.name });
    const lpId = unwrapId(created);
    if (!lpId) throw new Error('LP did not return a project id');
    await prisma.project.update({
      where: { id: p.id },
      data: { lamnaPlusProjectId: String(lpId) },
    });
    report.projects.pushed++;
    return lpId;
  } catch (err) {
    report.projects.failed++;
    report.errors.push({ kind: 'project', id: p.id, message: String(err?.message ?? err) });
    return null;
  }
}

async function backfillMaterial(orgId, lpProjectId, m) {
  report.materials.total++;
  if (!lpProjectId) return;
  // Skip if a mapping already exists.
  const existing = await prisma.lamnaPlusMaterialMap
    .findUnique({
      where: {
        orgId_lamnaPlusProjectId_lamnaMaterialName: {
          orgId,
          lamnaPlusProjectId: String(lpProjectId),
          lamnaMaterialName: m.name,
        },
      },
    })
    .catch(() => null);
  if (existing) {
    report.materials.mapped++;
    return;
  }
  if (!APPLY) {
    console.log(`[dry] would push material "${m.name}" into LP project ${lpProjectId}`);
    return;
  }
  try {
    const created = await lpRequest('POST', '/materials', {
      project_id: lpProjectId,
      name: m.name,
      thickness: undefined,
    });
    const lpMatId = unwrapId(created);
    if (!lpMatId) throw new Error('LP did not return a material id');
    await prisma.lamnaPlusMaterialMap.upsert({
      where: {
        orgId_lamnaPlusProjectId_lamnaMaterialName: {
          orgId,
          lamnaPlusProjectId: String(lpProjectId),
          lamnaMaterialName: m.name,
        },
      },
      update: { lpMaterialId: lpMatId },
      create: {
        orgId,
        lamnaPlusProjectId: String(lpProjectId),
        lamnaMaterialName: m.name,
        lpMaterialId: lpMatId,
      },
    });
    report.materials.pushed++;
  } catch (err) {
    report.materials.failed++;
    report.errors.push({ kind: 'material', id: m.id, message: String(err?.message ?? err) });
  }
}

async function backfillDesigns(localProjectId, lpProjectId) {
  if (!lpProjectId) return;
  const designs = await prisma.design.findMany({
    where: { projectId: localProjectId },
    select: { id: true, lamnaPlusProjectId: true },
  });
  for (const d of designs) {
    report.designs.total++;
    if (d.lamnaPlusProjectId) {
      report.designs.alreadyLinked++;
      continue;
    }
    if (!APPLY) {
      console.log(`[dry] would set Design ${d.id}.lamnaPlusProjectId = ${lpProjectId}`);
      continue;
    }
    await prisma.design.update({
      where: { id: d.id },
      data: { lamnaPlusProjectId: String(lpProjectId) },
    });
    report.designs.backfilled++;
  }
}

async function main() {
  console.log(`Backfill ${APPLY ? 'APPLY' : 'DRY-RUN'} starting…${ORG_FILTER ? ` (org=${ORG_FILTER})` : ''}`);
  const projects = await prisma.project.findMany({
    where: ORG_FILTER ? { orgId: ORG_FILTER } : undefined,
    select: { id: true, orgId: true, name: true, lamnaPlusProjectId: true },
  });
  for (const p of projects) {
    const lpId = await backfillProject(p);
    const mats = await prisma.material.findMany({
      where: { orgId: p.orgId },
      select: { id: true, name: true },
    });
    for (const m of mats) {
      await backfillMaterial(p.orgId, lpId, m);
    }
    await backfillDesigns(p.id, lpId);
  }

  report.finishedAt = new Date().toISOString();
  console.log('--- Report ---');
  console.log(JSON.stringify(report, null, 2));
  if (REPORT_PATH) {
    const abs = path.resolve(REPORT_PATH);
    await fs.writeFile(abs, JSON.stringify(report, null, 2), 'utf-8');
    console.log(`report written to ${abs}`);
  }
}

main()
  .catch((err) => {
    console.error('fatal:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

// Make sure the file resolves under direct `node ...mjs` and won't be tree-shaken.
fileURLToPath(import.meta.url);
