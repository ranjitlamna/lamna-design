import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, readFile, unlink, access, writeFile } from 'node:fs/promises';
import { reviewFactoryDelivery } from '../../../lamnaplus/backend/scripts/review-factory-delivery.mjs';
import { spawn } from 'node:child_process';

export async function deliveryReplay(plusDir) {
  const dir = await mkdtemp(path.join(os.tmpdir(),'lamna-delivery-test-'));
  const receipts = new Map(), requests = new Map();
  const failOnce = new Set();
  const server = http.createServer(async(req,res)=>{
    const key=req.headers['idempotency-key'];
    let body='';
    for await(const chunk of req) body+=chunk;
    if (failOnce.delete(key)) { res.writeHead(503).end(); return; }
    if (!key || (receipts.has(key) && receipts.get(key)!==body)) { res.writeHead(409).end(); return; }
    receipts.set(key,body);
    requests.set(key,(requests.get(key)||0)+1);
    res.writeHead(200).end();
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const env={ CUTLIST_OEM_EXPORT_DIR:dir,CUTLIST_OEM_EXPORT_FORMATS:'mes',
    CUTLIST_MES_WEBHOOK_URL:'http://127.0.0.1:'+server.address().port,CUTLIST_MES_IDEMPOTENT:'true' };
  async function verify(db,url,active,withdrawn) {
    const outcomes=[];
    async function worker(id,point,expected=0,overrides={}){
      const script=`import db from './src/config/prisma.js';
        import {drainFactoryDeliveries} from './src/services/cutlist/factoryDelivery.js';
        await drainFactoryDeliveries(db,{onlyId:process.env.ROW,checkpoint:async p=>{
          if(p===process.env.CRASH) process.exit(79);
        }});
        await db.$disconnect();`;
      const child=spawn(process.execPath,['--input-type=module','-e',script],{cwd:plusDir,windowsHide:true,
        env:{...process.env,...env,...overrides,DATABASE_URL:url,LAMNA_PRESERVE_DATABASE_URL:'1',NODE_ENV:'test',ROW:id,CRASH:point}});
      let error=''; child.stderr.on('data',part=>error+=part); child.stdout.resume();
      const code=await new Promise((resolve,reject)=>{child.on('error',reject);child.on('exit',resolve);});
      assert.equal(code,expected,error);
    }
    const all=await db.$queryRaw`SELECT * FROM factory_deliveries ORDER BY "runId",kind`;
    for(const runId of active){
      const rows=all.filter(r=>r.runId===runId);
      assert.equal(rows.length,2,'Expected one file and one MES intent for run '+runId);
      for(const row of rows){
        if(row.kind==='file'){
          await writeFile(row.destination,'existing operator file');
          await worker(row.id,'');
          assert.equal(await readFile(row.destination,'utf8'),'existing operator file');
          await unlink(row.destination);
          await reviewFactoryDelivery(url,row.organizationId,row.id,'not-received','Replay operator checked pickup log and cleared collision');
        }
        await worker(row.id,'afterCommit',79);
        if(row.kind==='mes'){
          failOnce.add(row.id);
          await worker(row.id,'');
          const [failed]=await db.$queryRaw`SELECT state,detail FROM factory_deliveries WHERE id=${row.id}`;
          assert.equal(failed.state,'prepared');
          assert.match(failed.detail,/503/);
          await db.$executeRaw`UPDATE factory_deliveries SET "nextAttempt"=now() WHERE id=${row.id}`;
        }
        await worker(row.id,'afterEffect',79);
        if(row.kind==='file'){
          assert.equal(await readFile(row.destination,'utf8'),row.body);
          await unlink(row.destination); // Watcher picks it up before DB acknowledges publication.
        }
        await Promise.all([worker(row.id,''),worker(row.id,'')]);
        const [result]=await db.$queryRaw`SELECT state FROM factory_deliveries WHERE id=${row.id}`;
        assert.equal(result.state,'delivered');
        if(row.kind==='file') await assert.rejects(access(row.destination),{code:'ENOENT'});
        else {assert.equal(receipts.get(row.id),row.body);assert.equal(requests.get(row.id),2);}
        outcomes.push({runId,kind:row.kind,crashes:2,concurrentRetries:2,logicalDeliveries:1});
      }
    }
    for(const row of all.filter(r=>r.runId===withdrawn)){
      await worker(row.id,'');
      const [result]=await db.$queryRaw`SELECT state FROM factory_deliveries WHERE id=${row.id}`;
      assert.equal(result.state,'cancelled');
      assert.ok(!receipts.has(row.id));
      if(row.kind==='file') await assert.rejects(access(row.destination),{code:'ENOENT'});
    }
    assert.equal(all.filter(r=>r.runId===withdrawn).length,2);
    const sample=all.find(r=>r.runId===active[0] && r.kind==='mes');
    for(const [index,point] of ['afterCommit','afterEffect'].entries()){
      const id='legacy-receiver-'+index;
      const destination=env.CUTLIST_MES_WEBHOOK_URL+'/legacy/'+index;
      const overrides={CUTLIST_MES_WEBHOOK_URL:destination};
      await db.$executeRaw`INSERT INTO factory_deliveries (id,"organizationId","runId",kind,destination,body,format,label,"replaySafe")
        VALUES (${id},${sample.organizationId},${sample.runId},'mes',${destination},${sample.body},'json','legacy',false)`;
      await worker(id,point,79,overrides);
      await db.$executeRaw`UPDATE factory_deliveries SET "nextAttempt"=now() WHERE id=${id}`;
      await worker(id,'',0,overrides);
      const received=receipts.has(id);
      assert.equal(received,index===1);
      await reviewFactoryDelivery(url,sample.organizationId,id,received?'received':'not-received','Replay operator checked MES receipt log');
      await worker(id,'',0,overrides);
      assert.equal(requests.get(id),1);
    }
    return {outcomes,legacyReceiverCrashCases:2,withdrawnTargetsCancelled:2,collisionChecks:2,mesUnavailableChecks:2};
  }
  return {env,verify,close:()=>new Promise(resolve=>server.close(resolve))};
}
