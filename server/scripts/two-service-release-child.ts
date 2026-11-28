/**
 * One Design release process against the disposable databases.
 * The parent process sets DATABASE_URL and LAMNAPLUS_API_URL before start.
 */
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { parseArtifactArray, readIssueEnvelope } from '@lamna/parametric';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { env } from '../src/config/env.js';

const app = createApp();
const mode = process.env.REPLAY_MODE ?? '';
const userId = process.env.REPLAY_USER_ID ?? '';
const orgId = process.env.REPLAY_ORG_ID ?? '';
const projectId = process.env.REPLAY_PROJECT_ID ?? '';
const spaceId = process.env.REPLAY_SPACE_ID ?? '';

function kitchen(width: number, second: boolean) {
  const modules = [
    {
      id: 'mod-1', type: 'base', x: 0, y: 0, width, height: 720, depth: 580, thick: 18,
      shelves: 1, drawers: 0, material: 'White Laminate',
    },
  ];
  if (second) {
    modules.push({
      id: 'mod-2', type: 'base', x: width, y: 0, width, height: 720, depth: 580, thick: 18,
      shelves: 1, drawers: 0, material: 'White Laminate',
    });
  }
  return {
    designName: 'Replay kitchen',
    rooms: [{ id: 'room-1', name: 'Kitchen', walls: [], modules }],
  };
}

function token(): string {
  return jwt.sign(
    { userId: Number(userId), email: 'replay-review4@lamna.test', roles: ['admin'], orgId },
    env.JWT_SECRET,
    { algorithm: env.JWT_ALGORITHM, expiresIn: '2h' },
  );
}

async function orders(designId: string) {
  const rows = await prisma.workOrder.findMany({
    where: { designId },
    select: { id: true, pinnedDesignRevision: true, factoryJobId: true, artifacts: true, state: true },
    orderBy: { createdAt: 'asc' },
  });
  return rows.map((row) => ({
    id: row.id,
    revision: row.pinnedDesignRevision,
    state: row.state,
    factoryJobId: row.factoryJobId,
    receipt: readIssueEnvelope(parseArtifactArray(row.artifacts))?.receipt ?? null,
  }));
}

async function link(designId: string) {
  await prisma.design.update({
    where: { id: designId },
    data: { lamnaPlusSpaceId: spaceId },
  });
  await prisma.lamnaPlusSpaceLink.upsert({
    where: { designId_roomId_floorId: { designId, roomId: 'room-1', floorId: 'ground' } },
    update: { lpSpaceId: spaceId, lamnaPlusProjectId: projectId, nameKey: 'Kitchen' },
    create: {
      orgId, designId, roomId: 'room-1', floorId: 'ground',
      lpSpaceId: spaceId, lamnaPlusProjectId: projectId, nameKey: 'Kitchen',
    },
  });
}

async function main() {
  const auth = token();
  let designId = process.env.REPLAY_DESIGN_ID ?? '';
  if (mode === 'drop') {
    const created = await request(app)
      .post('/api/v1/designs')
      .set('Authorization', `Bearer ${auth}`)
      .send({ name: 'Replay kitchen', projectId, projectName: 'Replay project', state: kitchen(600, false) });
    if (created.status !== 201) {
      throw new Error('create ' + created.status + ' ' + JSON.stringify(created.body).slice(0, 500));
    }
    designId = created.body.id as string;
    await link(designId);
  }
  if (!designId) throw new Error('missing design');
  const listed = await fetch(`${env.LAMNAPLUS_API_URL}/materials?project_id=${projectId}`, {
    headers: {
      Authorization: `Bearer ${auth}`,
      Cookie: `auth_token=${auth}`,
      'X-Requested-With': 'XMLHttpRequest',
      Accept: 'application/json',
    },
  });
  const listedText = await listed.text();
  let materialSummary: unknown = listed.status;
  try {
    const parsed = JSON.parse(listedText) as unknown;
    const rows = Array.isArray(parsed) ? parsed : [];
    materialSummary = rows.slice(0, 3).map((row) => {
      const item = row as { name?: unknown; thickness?: unknown; coreThicknessMm?: unknown; boardSize?: unknown; edge_banding_master_id?: unknown };
      return {
        name: item.name ?? null,
        thickness: item.thickness ?? null,
        core: item.coreThicknessMm ?? null,
        board: item.boardSize ?? null,
        edge: item.edge_banding_master_id ?? null,
      };
    });
  } catch {
    materialSummary = listedText.slice(0, 180);
  }
  if (mode === 'revise') {
    const current = await request(app).get(`/api/v1/designs/${designId}`).set('Authorization', `Bearer ${auth}`);
    if (current.status !== 200) throw new Error('read ' + current.status);
    const saved = await request(app)
      .put(`/api/v1/designs/${designId}`)
      .set('Authorization', `Bearer ${auth}`)
      .set('If-Match', `W/"${current.body.currentRevision}"`)
      .send({ state: kitchen(680, true), message: 'Revision B' });
    if (saved.status !== 200) {
      throw new Error('revise ' + saved.status + ' ' + JSON.stringify(saved.body).slice(0, 500));
    }
  }
  const released = await request(app)
    .post(`/api/v1/designs/${designId}/release-to-factory`)
    .set('Authorization', `Bearer ${auth}`)
    .send(mode === 'revise' ? { reapproveManufacturing: true } : {});
  if (mode==='revise' && released.status<300) {
    const issued=await orders(designId);
    for(const order of issued){
      for(const [kind,fmt] of [['edgeband','neutral'],['machining','cix']] as const){
        const path='/api/v1/work-orders/'+order.id+'/factory-artifact/'+kind+'/'+fmt;
        const attachPath='/api/v1/work-orders/'+order.id+'/'+(kind==='machining'?'cnc-bundle':'edgeband-bundle');
        for(let attempt=0; attempt<2; attempt++){
          const attached=await request(app).post(attachPath).set('Host','design.local')
            .set('Authorization','Bearer '+auth).send(kind==='machining'?{formats:[fmt]}:{format:fmt});
          if(attached.status!==(order.receipt==='accepted'?201:409))
            throw new Error(attachPath+' returned '+attached.status+' '+JSON.stringify(attached.body.error));
          if(attached.status===201){
            const artifacts=JSON.parse(attached.body.artifacts) as Array<{url:string}>;
            if(artifacts.filter(a=>a.url==='http://design.local'+path).length!==1)
              throw new Error('Work order attachment retry did not preserve exactly one link');
          }
        }
        const file=await request(app).get(path).set('Authorization','Bearer '+auth);
        if(file.status!==(order.receipt==='accepted'?200:409))
          throw new Error(path+' returned '+file.status+': '+JSON.stringify(file.body).slice(0,180));
      }
    }
    const queue=await request(app).get('/api/v1/stations/cnc/queue').set('Authorization','Bearer '+auth);
    if(queue.status!==200 || queue.body.items.length!==1 || queue.body.items[0].workOrder.pinnedDesignRevision!==2)
      throw new Error('Superseded CNC work remained in the station queue');
    const claimed=await request(app).post('/api/v1/stations/cnc/queue/'+queue.body.items[0].id+'/claim').set('Authorization','Bearer '+auth);
    if(claimed.status!==200) throw new Error('Active CNC station claim returned '+claimed.status);
    const bundle=await request(app).post('/api/v1/cnc/bundle').set('Authorization','Bearer '+auth)
      .send({designId,designRevision:2,formats:['pgmx','csv','cix']});
    if(bundle.status!==200 || !bundle.body.bundle?.includes('<PGMX') || !bundle.body.bundle.includes('machine-cam.csv'))
      throw new Error('Design bundle failed: '+bundle.status+' '+JSON.stringify(bundle.body.error));
  }
  const body = released.body as { error?: string; message?: string; layoutRun?: { layoutRunId?: number } };
  console.log('REPLAY_RESULT ' + JSON.stringify({
    ok: released.status === 200 || released.status === 201,
    status: released.status,
    error: body?.message ?? body?.error ?? null,
    designId,
    materials: materialSummary,
    layoutRunId: body?.layoutRun?.layoutRunId ?? null,
    orders: await orders(designId),
  }));
}

main()
  .catch((err: unknown) => {
    const message = err instanceof Error ? err.message : 'release failed';
    console.log('REPLAY_RESULT ' + JSON.stringify({ ok: false, error: message.slice(0, 800) }));
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
