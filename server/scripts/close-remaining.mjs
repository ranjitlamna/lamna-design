/**
 * Disposable-database runs for catalogue retirement, crash recovery, and the render worker.
 * Never uses crm_db, lamnadesign_db, or lamna_test.
 */
import { createRequire } from 'node:module';
import { execFile, spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const plusRoot = 'D:/App Development/InterioFlow/lamnaplus';
const requirePlus = createRequire(path.join(plusRoot, 'package.json'));
const { Client } = requirePlus('pg');
const reportDir = path.join(root, 'qa', 'reports', 'exploratory');

function redact(text) {
  return String(text).replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, 'postgres://redacted');
}

function parseEnv(file) {
  const out = {};
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 1) continue;
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    out[trimmed.slice(0, eq).trim()] = value;
  }
  return out;
}

function withDatabase(raw, name) {
  const url = new URL(raw);
  url.pathname = '/' + name;
  return url.toString();
}

function redisDatabase(raw) {
  const url = new URL(raw);
  const current = url.pathname.replace(/^\//, '');
  url.pathname = '/' + (current === '1' ? '2' : '1');
  return url.toString();
}

async function admin(adminUrl, sql, params = []) {
  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  try { return await client.query(sql, params); }
  finally { await client.end(); }
}

async function recreate(adminUrl, name) {
  if (!name.startsWith('review4_') || name.includes('lamna')) throw new Error('refusing ' + name);
  await admin(adminUrl, 'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()', [name]);
  await admin(adminUrl, `DROP DATABASE IF EXISTS "${name}"`);
  await admin(adminUrl, `CREATE DATABASE "${name}"`);
}

function pushSchema(databaseUrl, designEnv) {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [path.join(root, 'node_modules', 'prisma', 'build', 'index.js'), 'db', 'push', '--skip-generate', '--accept-data-loss'], {
      cwd: path.join(root, 'server'),
      env: { ...process.env, ...designEnv, DATABASE_URL: databaseUrl, CI: '1' },
      timeout: 180_000,
      windowsHide: true,
    }, (err, stdout, stderr) => {
      if (err) reject(new Error(redact((stdout || '') + '\n' + (stderr || '')).slice(-1500)));
      else resolve();
    });
  });
}

function runChild(script, env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--import', 'tsx', script], {
      cwd: root, env, windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('close', (code) => resolve({ code, stdout, stderr: redact(stderr).slice(-1500) }));
  });
}

function line(stdout, prefix) {
  const found = String(stdout).split(/\n/).reverse().find((item) => item.startsWith(prefix));
  return found ? JSON.parse(found.slice(prefix.length)) : null;
}

async function main() {
  const designEnv = parseEnv(path.join(root, 'server', '.env'));
  const sourceName = new URL(designEnv.DATABASE_URL).pathname.replace(/^\//, '');
  if (sourceName !== 'lamnadesign_db') throw new Error('expected the design admin connection');
  const adminUrl = withDatabase(designEnv.DATABASE_URL, 'postgres');
  mkdirSync(reportDir, { recursive: true });
  const report = {};

  const catalogDb = 'review4_catalog_test';
  const catalogUrl = withDatabase(designEnv.DATABASE_URL, catalogDb);
  try {
    await recreate(adminUrl, catalogDb);
    await pushSchema(catalogUrl, designEnv);
    const ran = await runChild('server/scripts/catalog-retirement-child.ts', {
      ...designEnv, DATABASE_URL: catalogUrl, NODE_ENV: 'test', LOG_LEVEL: 'silent',
    });
    report.catalog = line(ran.stdout, 'CATALOG_RESULT ') ?? { code: ran.code, stderr: ran.stderr };
  } finally {
    await admin(adminUrl, 'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1', [catalogDb]);
    await admin(adminUrl, `DROP DATABASE IF EXISTS "${catalogDb}"`);
  }

  const crashDb = 'review4_crash_test';
  const crashUrl = withDatabase(designEnv.DATABASE_URL, crashDb);
  const updateFile = path.join(reportDir, 'review4-crash-update.json');
  try {
    await recreate(adminUrl, crashDb);
    await pushSchema(crashUrl, designEnv);
    const crashEnv = { ...designEnv, DATABASE_URL: crashUrl, NODE_ENV: 'test', LOG_LEVEL: 'silent', CRASH_UPDATE_FILE: updateFile };
    const interrupted = await runChild('server/scripts/crash-recovery-child.ts', { ...crashEnv, CRASH_PHASE: 'interrupt' });
    const recovered = await runChild('server/scripts/crash-recovery-child.ts', { ...crashEnv, CRASH_PHASE: 'recover' });
    report.crash = {
      interrupt: line(interrupted.stdout, 'CRASH_RESULT '),
      recover: line(recovered.stdout, 'CRASH_RESULT ') ?? { code: recovered.code, stderr: recovered.stderr },
    };
  } finally {
    await admin(adminUrl, 'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1', [crashDb]);
    await admin(adminUrl, `DROP DATABASE IF EXISTS "${crashDb}"`);
  }

  const renderDb = 'review4_render_test';
  const renderUrl = withDatabase(designEnv.DATABASE_URL, renderDb);
  try {
    await recreate(adminUrl, renderDb);
    await pushSchema(renderUrl, designEnv);
    const ran = await runChild('server/scripts/render-worker-child.ts', {
      ...designEnv,
      DATABASE_URL: renderUrl,
      REDIS_URL: redisDatabase(designEnv.REDIS_URL),
      UPLOAD_DIR: path.join(reportDir, 'review4-worker'),
      RENDER_FREE_CREDITS_PER_USER: '0',
      RENDER_AI_ENHANCE: '0',
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
    });
    report.render = line(ran.stdout, 'RENDER_RESULT ') ?? { code: ran.code, stderr: ran.stderr };
  } finally {
    await admin(adminUrl, 'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1', [renderDb]);
    await admin(adminUrl, `DROP DATABASE IF EXISTS "${renderDb}"`);
  }

  writeFileSync(path.join(reportDir, 'review4-software.json'), JSON.stringify(report, null, 2));
  const catalogOk = report.catalog?.designerStatus === 403 && report.catalog?.adminStatus === 200
    && report.catalog?.placeStatus === 400 && report.catalog?.duplicateStatus === 400
    && report.catalog?.arrayStatus === 400 && report.catalog?.reopenStatus === 200
    && report.catalog?.historicalCatalogId;
  const crashOk = report.crash?.recover?.before === 'Original' && report.crash?.recover?.landed === 'Interrupted'
    && report.crash?.recover?.thirdName === 'Interrupted';
  const renderOk = Array.isArray(report.render?.stills)
    && report.render.stills.every((still) => still.status === 'done' && still.workerBuildId && still.bytes > 1000)
    && report.render.replacements === 1 && report.render.balance === 9;
  if (!catalogOk || !crashOk || !renderOk) process.exitCode = 1;
}

main().catch((err) => {
  console.error(redact(err instanceof Error ? err.message : 'failed').slice(0, 1500));
  process.exit(1);
});
