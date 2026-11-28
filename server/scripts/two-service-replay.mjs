/**
 * Design release API against a disposable Plus process.
 * Drops the first successful offcut-commit reply, restarts the Design caller, then issues B.
 * Refuses crm_db, lamnadesign_db, and lamna_test.
 */
import { createRequire } from 'node:module';
import { execFile, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { reconcileFactoryJobs } from './reconcile-factory-jobs.mjs';
import { deliveryReplay } from './factory-delivery-replay.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const designDir = path.join(root, 'server');
const plusRoot = path.resolve(root,'../lamnaplus');
const plusDir = path.join(plusRoot,'backend');
const requirePlus = createRequire(path.join(plusRoot, 'package.json'));
const { Client } = requirePlus('pg');
const DESIGN_DB = 'review4_design_test';
const PLUS_DB = 'review4_plus_test';
const PLUS_PORT = Number(process.env.REPLAY_PLUS_PORT || 5271);
const PROXY_PORT = Number(process.env.REPLAY_PROXY_PORT || 5272);
const reportDir = process.env.REPLAY_REPORT_DIR || path.join(root, 'qa', 'reports', 'exploratory');

function redact(text) {
  return String(text)
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, 'postgres://redacted')
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer redacted')
    .replace(/eyJ[A-Za-z0-9._\-]+/g, 'jwt-redacted');
}

function databaseName(raw) {
  return decodeURIComponent(new URL(raw).pathname.replace(/^\//, ''));
}

function withDatabase(raw, name) {
  const url = new URL(raw);
  url.pathname = '/' + name;
  return url.toString();
}

function assertDisposable(raw, expected) {
  const name = databaseName(raw);
  if (name !== expected || ['crm_db', 'lamnadesign_db', 'lamna_test'].includes(name)) {
    throw new Error('refusing database ' + name);
  }
}

function run(bin, args, cwd, env, timeout) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { cwd, env, timeout, windowsHide: true }, (err, stdout, stderr) => {
      const output = redact((stdout || '') + '\n' + (stderr || '')).slice(-2500);
      if (err) reject(new Error(output || err.message));
      else resolve(output);
    });
  });
}

async function adminQuery(adminUrl, sql, params = []) {
  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  try {
    return await client.query(sql, params);
  } finally {
    await client.end();
  }
}

async function recreate(adminUrl, name) {
  await adminQuery(adminUrl, 'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()', [name]);
  await adminQuery(adminUrl, `DROP DATABASE IF EXISTS "${name}"`);
  await adminQuery(adminUrl, `CREATE DATABASE "${name}"`);
}

function startProxy() {
  let drops = 0;
  const lostReplies=new Set();
  const notes = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      const headers = { ...req.headers, host: `127.0.0.1:${PLUS_PORT}` };
      delete headers['transfer-encoding'];
      delete headers['content-length'];
      if (body.length) headers['content-length'] = String(body.length);
      const upstream = http.request({
        hostname: '127.0.0.1',
        port: PLUS_PORT,
        path: req.url,
        method: req.method,
        headers,
      }, (upstreamRes) => {
        const received = [];
        upstreamRes.on('data', (chunk) => received.push(chunk));
        upstreamRes.on('end', () => {
          const payload = Buffer.concat(received);
          const kind=(req.url??'').match(/factory-releases\/project\/\d+\/(stage|accept)$/)?.[1];
          if (kind && req.method==='POST' && !lostReplies.has(kind) && (upstreamRes.statusCode??500)<300) {
            lostReplies.add(kind);
            res.socket?.destroy();
            return;
          }
          const commit = req.method === 'POST' && (req.url || '').includes('/cutlists/offcuts/commit');
          if (commit && drops === 0 && (upstreamRes.statusCode ?? 500) < 300) {
            drops += 1;
            res.socket?.destroy();
            return;
          }
          if ((upstreamRes.statusCode ?? 500) >= 400 && /offcuts/.test(req.url || '')) {
            notes.push(`${req.method} ${req.url} ${upstreamRes.statusCode} ${payload.toString('utf8').slice(0, 240)}`);
          }
          res.writeHead(upstreamRes.statusCode || 502, upstreamRes.headers);
          res.end(payload);
        });
      });
      upstream.on('error', (err) => {
        notes.push(`${req.method} ${req.url} upstream ${err.message}`);
        if (!res.headersSent) res.writeHead(502);
        res.end();
      });
      upstream.end(body);
    });
  });
  return new Promise((resolve) => {
    server.listen(PROXY_PORT, '127.0.0.1', () => resolve({ server, drops: () => drops, notes: () => notes.slice(-8) }));
  });
}

async function waitForPlus() {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${PLUS_PORT}/api/materials`);
      if (res.status === 401 || res.status === 403 || res.status === 200) return;
    } catch {
      /* process still booting */
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error('Plus did not accept connections');
}

function resultLine(stdout) {
  const line = String(stdout).split(/\n/).reverse().find((item) => item.startsWith('REPLAY_RESULT '));
  if (!line) return null;
  return JSON.parse(line.slice('REPLAY_RESULT '.length));
}

function releaseChild(env, mode, designId) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--import', 'tsx', 'server/scripts/two-service-release-child.ts'], {
      cwd: root,
      env: { ...env, REPLAY_MODE: mode, ...(designId ? { REPLAY_DESIGN_ID: designId } : {}) },
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('close', (code) => {
      const log = redact(stdout)
        .split(/\n/)
        .filter((line) => /layout orchestration|unplaced|board size|Optimizer|saw sequence|Missing edge|offcut/i.test(line))
        .slice(-6)
        .join('\n')
        .slice(-2000);
      resolve({ code, parsed: resultLine(stdout), stderr: redact(stderr).slice(-1800), log });
    });
  });
}

async function main() {
  const db = process.env.REPLAY_DATABASE_URL;
  if (!db || !['127.0.0.1','localhost','[::1]'].includes(new URL(db).hostname))
    throw new Error('Set REPLAY_DATABASE_URL to a dedicated local PostgreSQL instance');
  const designEnv = {DATABASE_URL:db,JWT_SECRET:'disposable-release-test-key-for-local-fixtures'};
  const delivery = await deliveryReplay(plusDir);
  const plusEnv = {...designEnv,...delivery.env};
  const designUrl = withDatabase(designEnv.DATABASE_URL, DESIGN_DB);
  const plusUrl = withDatabase(plusEnv.DATABASE_URL, PLUS_DB);
  assertDisposable(designUrl, DESIGN_DB);
  assertDisposable(plusUrl, PLUS_DB);
  const adminUrl = withDatabase(plusEnv.DATABASE_URL, 'postgres');
  if (databaseName(adminUrl) !== 'postgres') throw new Error('admin connection must use the postgres database');
  mkdirSync(reportDir, { recursive: true });

  let plusProcess = null;
  let proxy = null;
  let plusPrisma = null;
  let plusLog = '';
  const report = { database: DESIGN_DB, plusDatabase: PLUS_DB };
  try {
    await recreate(adminUrl, DESIGN_DB);
    await recreate(adminUrl, PLUS_DB);
    const designPrisma = path.join(root, 'node_modules', 'prisma', 'build', 'index.js');
    const plusPrismaBin = path.join(plusRoot, 'node_modules', 'prisma', 'build', 'index.js');
    await run(process.execPath, [designPrisma, 'db', 'push', '--skip-generate', '--accept-data-loss'], designDir, {
      ...process.env, ...designEnv, DATABASE_URL: designUrl, CI: '1',
    }, 180_000);
    await run(process.execPath, [plusPrismaBin, 'db', 'push', '--skip-generate', '--accept-data-loss'], plusDir, {
      ...process.env, DATABASE_URL: plusUrl, CI: '1', LAMNA_PRESERVE_DATABASE_URL: '1',
    }, 180_000);

    const { PrismaClient } = requirePlus('@prisma/client');
    process.env.DATABASE_URL = plusUrl;
    plusPrisma = new PrismaClient();
    const org = await plusPrisma.organization.create({ data: { name: 'Replay org', slug: 'replay-review4' } });
    const role = await plusPrisma.role.create({ data: { organizationId: org.id, name: 'super_admin' } });
    const user = await plusPrisma.user.create({
      data: {
        organizationId: org.id,
        email: 'replay-review4@lamna.test',
        phone: '9100000001',
        password: 'replay-not-a-login',
        firstName: 'Replay',
        lastName: 'Admin',
        isActive: true,
        lastActivityAt: new Date(),
      },
    });
    await plusPrisma.userRole.create({ data: { userId: user.id, roleId: role.id } });
    const project = await plusPrisma.project.create({
      data: { organizationId: org.id, code: 'REPLAY', name: 'Replay project', createdById: user.id },
    });
    const laminate = await plusPrisma.laminateMaster.create({
      data: { name: 'White Laminate', organizationId: org.id },
    });
    const edge = await plusPrisma.edgeBandingMaster.create({ data: { notation: 'C1' } });
    await plusPrisma.edgeBandingMaster.create({ data: { notation: 'C2' } });
    await plusPrisma.material.create({
      data: {
        laminate_id: laminate.id,
        project_id: project.id,
        coreThicknessMm: 18,
        boardSize: '80x80',
        hasGrain: 'no',
        laminateDisplayOverride: 'White Laminate',
        edge_banding_master_id: edge.id,
        entity_type: 'project',
      },
    });
    await plusPrisma.material.create({
      data: {
        laminate_id: laminate.id,
        project_id: project.id,
        coreThicknessMm: 8,
        boardSize: '1220x2440',
        hasGrain: 'no',
        laminateDisplayOverride: 'White Laminate',
        edge_banding_master_id: edge.id,
        entity_type: 'project',
      },
    });
    const space = await plusPrisma.space.create({ data: { name: 'Kitchen', project_id: project.id } });
    await plusPrisma.cutlistOffcut.create({
      data: {
        organizationId: org.id,
        createdById: user.id,
        barcode: 'REPLAY-OFF-1',
        materialName: 'White Laminate',
        thickness: 18,
        widthMm: 1220,
        lengthMm: 2440,
        status: 'available',
      },
    });

    plusLog = '';
    plusProcess = spawn(process.execPath, ['-e',"import('./src/app.js').then(({createApp})=>createApp().app.listen(Number(process.env.PORT),'127.0.0.1'))"], {
      cwd: plusDir,
      env: {
        ...plusEnv,
        DATABASE_URL: plusUrl,
        LAMNA_PRESERVE_DATABASE_URL: '1',
        PORT: String(PLUS_PORT),
        NODE_ENV: 'test',
        LOG_LEVEL: 'error',
      },
      windowsHide: true,
    });
    plusProcess.stdout?.on('data', (chunk) => { plusLog = (plusLog + chunk).slice(-8000); });
    plusProcess.stderr?.on('data', (chunk) => { plusLog = (plusLog + chunk).slice(-8000); });
    try {
      await waitForPlus();
    } catch (err) {
      throw new Error(redact(plusLog).slice(-1500) || (err instanceof Error ? err.message : 'Plus did not boot'));
    }
    proxy = await startProxy();

    const childEnv = {
      ...designEnv,
      DATABASE_URL: designUrl,
      JWT_SECRET: plusEnv.JWT_SECRET,
      LAMNAPLUS_API_URL: `http://127.0.0.1:${PROXY_PORT}/api`,
      NODE_ENV: 'test',
      LOG_LEVEL: 'warn',
      REPLAY_USER_ID: String(user.id),
      REPLAY_ORG_ID: String(org.id),
      REPLAY_PROJECT_ID: String(project.id),
      REPLAY_SPACE_ID: String(space.id),
    };
    const lostStage = await releaseChild(childEnv,'drop');
    if(lostStage.parsed?.ok || !lostStage.parsed?.designId) throw new Error('Stage acknowledgement was not interrupted');
    const dropped = await releaseChild(childEnv, 'retry',lostStage.parsed.designId);
    report.dropped = { code: dropped.code, result: dropped.parsed, drops: proxy.drops(), log: dropped.log || undefined, proxy: proxy.notes().map(redact), stderr: dropped.parsed ? undefined : dropped.stderr };
    if (!dropped.parsed?.designId) throw new Error('first release did not return a design');
    if (proxy.drops() !== 1) throw new Error('offcut commit was not dropped');
    if (dropped.parsed.ok) throw new Error('dropped release was accepted');

    const jwt = requirePlus('jsonwebtoken').sign({userId:user.id,orgId:String(org.id),email:user.email,roles:['admin']},plusEnv.JWT_SECRET,{expiresIn:'5m'});
    const base='http://127.0.0.1:'+PLUS_PORT+'/api/cutlists/';
    const headers={Authorization:'Bearer '+jwt,'Content-Type':'application/json','X-Requested-With':'XMLHttpRequest'};
    const pending=await plusPrisma.factoryRelease.findFirstOrThrow({where:{projectId:project.id}});
    if(pending.state!=='staged') throw new Error('Interrupted job became active');
    const stagedUrl=base+'machining/export-zip/project/'+project.id+'?format=cix&releaseKey='+encodeURIComponent(pending.releaseKey);
    if((await fetch(stagedUrl,{headers})).status!==409) throw new Error('Interrupted job leaked CNC');
    const command=(action,body)=>fetch(base+'factory-releases/project/'+project.id+'/'+action,{method:'POST',headers,body:JSON.stringify(body)});
    const identity={releaseKey:pending.releaseKey,revision:pending.revision,scope:pending.scope,designId:pending.designId};
    for (const [action,extra,expected] of [['accept',{contentHash:'wrong'},409],['stage',{ids:[1,1],count:2,contentHash:'abc'},400],
       ['stage',{ids:pending.rows.map(r=>r.id),count:pending.rows.length,contentHash:'different'},409]]) {
      const response=await command(action,{...identity,...extra});
      if(response.status!==expected) throw new Error(action+' invalid manifest returned '+response.status);
    }
    const lostAccept=await releaseChild(childEnv,'retry',dropped.parsed.designId);
    if(lostAccept.parsed?.ok || await plusPrisma.factoryRelease.count({where:{state:'accepted'}})!==1) throw new Error('Expected lost acceptance reply after Plus committed: '+JSON.stringify(lostAccept.parsed));
    report.interruptedReplies=['stage','offcut commit','accept'];
    const retried = await releaseChild(childEnv, 'retry', dropped.parsed.designId);
    report.retried = { code: retried.code, result: retried.parsed, stderr: retried.parsed?.ok ? undefined : retried.stderr };
    if (!retried.parsed?.ok) throw new Error('retry was not accepted');

    await plusPrisma.material.updateMany({ where: { project_id: project.id }, data: { boardSize: '1220x2440' } });
    const revised = await releaseChild(childEnv, 'revise', dropped.parsed.designId);
    report.revised = { code: revised.code, result: revised.parsed, stderr: revised.parsed?.ok ? undefined : revised.stderr };
    if (!revised.parsed?.ok) throw new Error('revision B was not accepted');

    const layouts = await plusPrisma.cutlistLayoutRun.findMany({
      where: { projectId: project.id },
      select: { id: true, totalBoards: true, configJson: true },
    });
    const offcuts = await plusPrisma.cutlistOffcut.findMany({
      select: { id: true, status: true, usedRunId: true },
    });
    report.plus = {
      layouts: layouts.map((row) => ({
        id: row.id,
        boards: row.totalBoards,
        issueKey: row.configJson?.issueKey ?? null,
      })),
      offcuts,
    };
    report.orders = revised.parsed.orders;
    const receipts = (revised.parsed.orders ?? []).map((row) => row.receipt);
    report.accepted = receipts.filter((item) => item === 'accepted').length;
    report.superseded = receipts.filter((item) => item === 'superseded').length;
    if (layouts.length !== 2) throw new Error('expected two layout runs, saw ' + layouts.length);
    if (report.superseded !== 1 || report.accepted !== 1) throw new Error('expected one superseded A and one accepted B');
    if (offcuts.length !== 1 || offcuts[0].status !== 'used') throw new Error('remnant was not a single used row');
    const releases = await plusPrisma.factoryRelease.findMany({where:{projectId:project.id},orderBy:{revision:'asc'}});
    if (releases.map(r=>r.state).join(',')!=='superseded,accepted') throw new Error('Plus release state mismatch');
    const auth = requirePlus('jsonwebtoken').sign({userId:user.id,orgId:String(org.id),email:user.email,roles:['admin']},plusEnv.JWT_SECRET,{expiresIn:'5m'});
    const check = async (suffix, expected, zip=false) => {
      const response = await fetch('http://127.0.0.1:'+PLUS_PORT+'/api/cutlists/'+suffix,{headers:{Authorization:'Bearer '+auth}});
      const bytes = Buffer.from(await response.arrayBuffer());
      if(response.status!==expected || (zip && bytes.readUInt32LE(0)!==0x04034b50))
        throw new Error(suffix+' returned '+response.status+' expected '+expected+' '+bytes.toString('utf8',0,140));
      return bytes;
    };
    for (const kind of ['machining','edgeband']) {
      const endpoint = kind+'/export-zip/project/'+project.id+'?format='+(kind==='machining'?'cix':'neutral')+'&releaseKey=';
      await check(endpoint+encodeURIComponent(releases[0].releaseKey),409);
      await check(endpoint+'unknown',409);
      await check(endpoint+encodeURIComponent(releases[1].releaseKey),200,true);
    }
    for(const format of ['dxf','mpr','ban','tcn','xxl','gcode','pgmx','felder','csv']){
      await check('machining/export-zip/project/'+project.id+'?format='+format+'&releaseKey='+encodeURIComponent(releases[1].releaseKey),200,true);
    }
    await check('layout-runs/'+retried.parsed.layoutRunId+'/mes-queue/status',409);
    await check('layout-runs/'+revised.parsed.layoutRunId+'/mes-queue/status',200);
    const repeat={...identity,revision:2,releaseKey:releases[1].releaseKey,contentHash:layouts.find(r=>r.id===revised.parsed.layoutRunId).configJson.issueKey.slice(releases[1].releaseKey.length+1)};
    const repeated=await Promise.all(Array.from({length:4},()=>command('accept',repeat)));
    if(repeated.some(r=>r.status!==200) || await plusPrisma.factoryRelease.count()!==2) throw new Error('Concurrent retries diverged');
    if((await command('accept',identity)).status!==409) throw new Error('Superseded release reactivated');
    await check('layout-runs/'+retried.parsed.layoutRunId+'/export/nested-sheet-cnc',409);
    await check('machining/export-zip/project/'+project.id+'?format=invalid',400);
    report.releaseChecks={interruptedDownload:409,invalidManifests:3,parallelAcceptRetries:4,panelFormats:10};
    // A hand-entered row belongs to the same project but is outside both Design releases.
    const sample = releases[1].rows.find(row=>row.machining_json?.ops?.length);
    if(!sample) throw new Error('Released machining fixture has no operations');
    await plusPrisma.cutlist.create({data:{panel_id:sample.panel_id,space_item_id:sample.space_item_id,num_of_copies:1,
      machining_json:{...sample.machining_json,panel:'StandaloneFixture'}}});
    const mixed = await check('machining/export-zip/project/'+project.id+'?format=cix',200,true);
    if(!mixed.includes(Buffer.from('StandaloneFixture'))) throw new Error('Standalone part missing from mixed export');
    const scoped = await check('machining/export-zip/project/'+project.id+'?format=cix&releaseKey='+encodeURIComponent(releases[1].releaseKey),200,true);
    if(scoped.includes(Buffer.from('StandaloneFixture'))) throw new Error('Standalone row leaked into release');
    // Run a Plus-only project with its own stock and spool a physical 10 mm bore.
    const standalone=await plusPrisma.project.create({data:{organizationId:org.id,code:'SOLO',name:'Standalone',createdById:user.id}});
    const material=await plusPrisma.material.create({data:{project_id:standalone.id,entity_type:'project',laminate_id:laminate.id,boardSize:'1220x2440',coreThicknessMm:18,hasGrain:'no'}});
    const panel=await plusPrisma.panel.create({data:{material_id:material.id,length:200,width:100,thickness:18,uom:'mm'}});
    const geom={panel:'Solo',width:100,length:200,thickness:18,ops:[{type:'hole',dia:10,depth:7,x:20,y:40}]};
    const row=await plusPrisma.cutlist.create({data:{panel_id:panel.id,panel_type:'Solo',num_of_copies:1,machining_json:geom}});
    const soloInput={deliveryRequestId:'replay-standalone-001',type:'project',projectId:standalone.id,
      source:'internal',totalParts:1,totalBoards:1,boards:[{boardCode:'S1',metadataJson:{guillotineCuts:[{axis:'X',positionMm:200,startMm:0,lengthMm:600,releasesPanelIds:['1']}]},boardWidth:600,boardLength:900,thickness:18,
      placements:[{cutlistId:row.id,component:'Solo',partNumber:1,posX:30,posY:70,finalCutLength:200,finalCutWidth:100,banding:'0-0-0-0'}]}]};
    const postLayout=body=>fetch(base+'layout-runs',{method:'POST',headers,body:JSON.stringify(body)});
    // Abort after the run/labels exist inside the issuing transaction. Nothing from that issue may commit.
    await plusPrisma.$executeRawUnsafe("CREATE FUNCTION fail_delivery_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test outbox unavailable'; END; $$");
    await plusPrisma.$executeRawUnsafe('CREATE TRIGGER fail_delivery_test BEFORE INSERT ON factory_deliveries FOR EACH ROW EXECUTE FUNCTION fail_delivery_test()');
    try {
      if ((await postLayout(soloInput)).status!==500) throw new Error('Expected failed atomic enqueue');
      if (await plusPrisma.cutlistLayoutRun.count({where:{projectId:standalone.id}})) throw new Error('Run survived failed enqueue');
    } finally { await plusPrisma.$executeRawUnsafe('DROP TRIGGER fail_delivery_test ON factory_deliveries'); }
    const [save,retry]=await Promise.all([postLayout(soloInput),postLayout(soloInput)]);
    const saved=await save.json();
    if(save.status!==201) throw new Error('Standalone layout save '+save.status+' '+JSON.stringify(saved));
    if(retry.status!==201 || (await retry.json()).data.id!==saved.data.id) throw new Error('Standalone retry created a second job');
    if((await postLayout({...soloInput,totalParts:5})).status!==409) throw new Error('Changed payload reused a request key');
    const soloPath='layout-runs/'+saved.data.id+'/export/nested-sheet-cnc?format=gcode';
    const nc=await check(soloPath,200);
    if(!nc.includes(Buffer.from('G21')) || !nc.includes(Buffer.from('G0 X110.000 Y50.000')) || !nc.includes(Buffer.from('G1 Z-7.000')))
      throw new Error('Standalone NC differs from dimensional fixture');
    await plusPrisma.cutlist.update({where:{id:row.id},data:{machining_json:{...geom,ops:[]}}});
    if(!nc.equals(await check(soloPath,200))) throw new Error('Saved layout changed after workspace edit');
    await check('machining/export-zip/project/'+standalone.id+'?format=gcode',200,true);
    const labels=await plusPrisma.labelRecord.findFirstOrThrow({where:{projectId:project.id}});
    for(const rev of [1,2]){
      const sample=releases[rev-1].rows.find(row=>row.machining_json?.ops?.length);
      const label=labels.panelData.find(p=>p.clientRevision===rev && p.module===sample.importIntent.moduleId && p.panel===sample.panel_type);
      const result=await fetch(base+'machining/resolve',{method:'POST',headers,body:JSON.stringify({type:'project',project_id:project.id,code:label.qrPayload})});
      if(result.status!==(rev===1?409:200)) throw new Error('Scanned revision '+rev+' returned '+result.status);
    }
    report.standalone={savedGeometryStable:true,units:'G21',expectedHoleMm:[110,50,7]};
    report.delivery=await delivery.verify(plusPrisma,plusUrl,[saved.data.id,revised.parsed.layoutRunId],retried.parsed.layoutRunId);
    const {rows:[issued]}=await adminQuery(designUrl,'SELECT "orgId","designId" FROM "WorkOrder" LIMIT 1');
    await adminQuery(designUrl,'INSERT INTO "WorkOrder" (id,"orgId","designId",state,"updatedAt") VALUES ($1,$2,$3,$4,now())',
      ['legacy-without-key',issued.orgId,issued.designId,'cutting']);
    report.reconciliation=await reconcileFactoryJobs(designUrl,plusUrl,issued.orgId,org.id);
    const statuses=report.reconciliation.map(o=>o.disposition);
    if (!['matched-existing-release','retired-verify-floor-copies','hold-missing-identity'].every(s=>statuses.includes(s)))
      throw new Error('Unexpected reconciliation results '+JSON.stringify(report.reconciliation));
    const suggested=await postLayout({...soloInput,source:'suggested',deliveryRequestId:'suggested-test-001'});
    const preview=await suggested.json();
    if(suggested.status!==201 || preview.factoryDeliveriesQueued!==0) throw new Error('Suggested layout entered shop delivery');
    report.standalone.enqueueRollbackVerified=true;
    report.standalone.concurrentSaveRetryVerified=true;
    report.standalone.suggestedLayoutQueued=0;
    report.ok = true;
  } catch (err) {
    report.ok = false;
    report.error = redact(err instanceof Error ? err.message : 'replay failed').slice(0, 2000);
    report.plusLog = redact(plusLog)
      .split(/\n/)
      .filter((line) => /\[reserve|\[commit|\[release|Prisma|Invalid|error/i.test(line))
      .slice(-12)
      .join('\n')
      .slice(-2500);
    throw err;
  } finally {
    await delivery.close();
    if (proxy) await new Promise((resolve) => proxy.server.close(() => resolve()));
    if (plusProcess) plusProcess.kill();
    if (plusPrisma) await plusPrisma.$disconnect();
    try {
      await recreate(adminUrl, DESIGN_DB);
      await recreate(adminUrl, PLUS_DB);
      await adminQuery(adminUrl, 'DROP DATABASE IF EXISTS "review4_design_test"');
      await adminQuery(adminUrl, 'DROP DATABASE IF EXISTS "review4_plus_test"');
      report.disposed = true;
    } catch (err) {
      report.disposed = false;
      report.disposeError = redact(err instanceof Error ? err.message : 'drop failed').slice(0, 400);
    }
    writeFileSync(path.join(reportDir, 'review4-replay.json'), JSON.stringify(report, null, 2));
  }
}

main().catch((err) => {
  console.error(redact(err instanceof Error ? err.message : 'replay failed').slice(0, 2000));
  process.exit(1);
});
