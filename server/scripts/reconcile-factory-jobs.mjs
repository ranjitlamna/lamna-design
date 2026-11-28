import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { parseArtifactArray, readIssueEnvelope, ISSUE_ENVELOPE_KIND } from '@lamna/parametric';

const {Client} = createRequire(new URL('../../../lamnaplus/backend/package.json',import.meta.url))('pg');

export async function reconcileFactoryJobs(designUrl,plusUrl,designOrg,plusOrg) {
  if (!designOrg || !Number.isSafeInteger(plusOrg) || plusOrg<=0) throw Error('Supply the verified Design and Plus organization mapping.');
  const clients=[designUrl,plusUrl].map(connectionString=>{
    if (!connectionString || !['localhost','127.0.0.1','[::1]'].includes(new URL(connectionString).hostname))
      throw Error('Use local restored copies of both databases.');
    return new Client({connectionString});
  });
  const [design,plus]=clients;
  try {
    for (const client of clients) {
      await client.connect();
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    }
    const {rows:orders}=await design.query(`SELECT w.id,w."releaseKey",w."designId",w."pinnedDesignRevision",w.state,w.artifacts,
      coalesce(d."lamnaPlusProjectId",p."lamnaPlusProjectId") AS project,
      EXISTS(SELECT 1 FROM "MachineQueue" q WHERE q."workOrderId"=w.id AND q.status IN ('claimed','in_progress','done')) AS touched
      FROM "WorkOrder" w JOIN "Design" d ON d.id=w."designId" AND d."orgId"=w."orgId"
      LEFT JOIN "Project" p ON p.id=d."projectId" AND p."orgId"=w."orgId"
      WHERE w."orgId"=$1 ORDER BY w.id`,[designOrg]);
    const report=[];
    for (const w of orders) {
      const artifacts = parseArtifactArray(w.artifacts);
      const envelopes = artifacts.filter(a=>a && typeof a==='object' && a.kind===ISSUE_ENVELOPE_KIND);
      const issue = envelopes.length===1 && readIssueEnvelope(artifacts);
      let disposition='hold-missing-identity';
      if (issue && w.releaseKey && issue.releaseKey===w.releaseKey && issue.tenantId===designOrg &&
          issue.designId===w.designId && issue.revision===w.pinnedDesignRevision &&
          (!w.project || w.project===issue.projectId)) {
        const {rows:[r]}=await plus.query(`SELECT f.*, l."configJson"->>'issueKey' AS issue, l.source
           FROM "FactoryRelease" f LEFT JOIN cutlist_layout_runs l ON l.id=f."layoutRunId" AND l."projectId"=f."projectId"
           WHERE f."organizationId"=$1 AND f."releaseKey"=$2`,[plusOrg,w.releaseKey]);
        const manifest=r && Array.isArray(r.rows) && r.rows.length>0 && r.rows.every(row=>Number.isInteger(row?.id)) && createHash('sha256').update(JSON.stringify([
          issue.contentHash,r.rows.map(row=>row.id).sort((a,b)=>a-b)
        ])).digest('hex');
        if (!r) disposition='hold-no-plus-release';
        else if (r.designId!==issue.designId || String(r.projectId)!==issue.projectId || r.revision!==issue.revision ||
                 r.scope!==issue.scopeId || r.digest!==manifest) disposition='hold-identity-conflict';
        else if (r.state==='superseded') disposition='retired-verify-floor-copies';
        else if (r.state==='accepted' && issue.receipt==='accepted' && r.source==='lamna-design-release' &&
                 r.issue===w.releaseKey+':'+issue.contentHash) disposition='matched-existing-release';
        else disposition='hold-incomplete-release';
      }
      report.push({order:w.id,design:w.designId,revision:w.pinnedDesignRevision,state:w.state,disposition,
        shopEvidenceRequired:w.touched || w.state!=='draft' || disposition!=='matched-existing-release'});
    }
    return report;
  } finally {await Promise.allSettled(clients.map(c=>c.end()));}
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const results=await reconcileFactoryJobs(process.env.DESIGN_SNAPSHOT_URL,process.env.PLUS_SNAPSHOT_URL,
    process.argv[2],Number(process.argv[3]));
  console.log(JSON.stringify(results,null,2));
}
