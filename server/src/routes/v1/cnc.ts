import { Router } from 'express';
import { z } from 'zod';
import JSZip from 'jszip';
import { prisma } from '../../db.js';
import { factoryFormats,fetchFactoryZip } from '../../services/lamnaplus-cutlist.service.js';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody } from '../../middleware/validate.js';
import { BadRequest, Conflict, Forbidden, Unauthorized } from '../../errors.js';
import { requireRole } from '../../middleware/auth.js';
import {
  parseCncExportFormats,
} from '../../services/cnc/cnc-bundle.service.js';

import { parseArtifactArray,readIssueEnvelope } from '@lamna/parametric';

const router = Router();

const BundleBodySchema = z.object({

  /** Subset of enabled formats; omit to use server default from `CNC_EXPORT_FORMATS`. */
  formats: z.array(z.string()).max(12).optional(),
  project: z.string().max(200).optional(),
  author: z.string().max(120).optional(),
  designId: z.string().min(1).max(128),
  designRevision: z.coerce.number().int().positive(),
  designVersionId: z.string().max(128).optional(),
});

router.get(
  '/formats',
  asyncHandler(async (req, res) => {
    if (!req.user) throw Unauthorized();
    if(!req.user.token) throw Unauthorized();
    const {machining}=await factoryFormats(req.user.token);
    const enabled = parseCncExportFormats(machining);
    res.json({
      enabled,
      all: machining,
      labels: Object.fromEntries(
        machining.map((id) => [id, id === 'csv' ? 'Machine CAM CSV' : id.toUpperCase()])
      ),
    });
  })
);

router.post(
  '/bundle',
  requireRole('production'),
  validateBody(BundleBodySchema),
  asyncHandler(async (req, res) => {
    if (!req.user) throw Unauthorized();
    const body = BundleBodySchema.parse(req.body);
    if(!req.user.token) throw Unauthorized();
    const {machining}=await factoryFormats(req.user.token);
    const allowed = parseCncExportFormats(machining);
    if (!allowed.length) {
      throw Forbidden(
        'CNC bundle export is disabled. Set CNC_EXPORT_FORMATS in the server environment (e.g. mpr,cix,pgmx,csv or *).'
      );
    }

    if(body.formats?.some(format=>!allowed.includes(format))) throw BadRequest('Unsupported or disabled factory format.');
    const formats = [...new Set(body.formats?.length ? body.formats : allowed)];
    if (!formats.length) {
      throw BadRequest(
        'No valid formats after applying server policy. Choose formats from GET /cnc/formats → enabled.'
      );
    }
    const user=req.user;
    if (!user.token) throw Unauthorized();
    const orders=await prisma.workOrder.findMany({where:{orgId:user.orgId,designId:body.designId,pinnedDesignRevision:body.designRevision,releaseKey:{not:null}},
      select:{releaseKey:true, artifacts:true,design:{select:{lamnaPlusProjectId:true,project:{select:{lamnaPlusProjectId:true}}}}}});
    if(orders.length!==1) throw Conflict('Choose the released work order for this revision and scope.');
    const order=orders[0]!;
    const issue=readIssueEnvelope(parseArtifactArray(order.artifacts));
    const projectId=Number(issue?.projectId??order.design.lamnaPlusProjectId??order.design.project?.lamnaPlusProjectId);
    if(!projectId || !order.releaseKey) throw Conflict('This revision has no factory release.');
    const parts=['--- LAMNA-META ---','designId='+body.designId+' clientRevision='+body.designRevision,''];
    for(const format of formats){
      const file=await fetchFactoryZip(user.token,projectId,'machining',format,order.releaseKey);
      const archive=await JSZip.loadAsync(file.bytes,{checkCRC32:true});
      for(const entry of Object.values(archive.files)){
        if(!entry.dir) parts.push('--- FILE: '+format+'/'+entry.name+' ---',await entry.async('string'),'');
      }
    }
    res.set('Cache-Control','private, no-store').json({bundle:parts.join('\n'), formatsUsed:formats});
  })
);
export default router;
