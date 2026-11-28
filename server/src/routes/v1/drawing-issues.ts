import { createHash } from 'node:crypto';
import { raw, Router } from 'express';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { z } from 'zod';
import { prisma } from '../../db.js';
import { BadRequest, Conflict, NotFound, Unauthorized } from '../../errors.js';
import { requireRole } from '../../middleware/auth.js';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateParams, validateQuery } from '../../middleware/validate.js';

const router = Router();
const design = z.object({ id: z.string().min(1).max(128) });
const issue = design.extend({ issueId: z.string().uuid() });
const revisionQuery = z.object({ revision: z.coerce.number().int().positive() });

router.get('/:id/drawing-issues', validateParams(design), asyncHandler(async (req, res) => {
  if (!req.user) throw Unauthorized();
  const issues = await prisma.drawingIssue.findMany({
    where: { version: { design: { id: req.params.id, orgId: req.user.orgId } } },
    select: { id: true, issuedAt: true, pageCount: true, version: { select: { revision: true } } },
    orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
  });
  res.json(issues.map(({ version, ...row }) => ({ ...row, revision: version.revision })));
}));

router.get('/:id/drawing-issues/:issueId', validateParams(issue), asyncHandler(async (req, res) => {
  if (!req.user) throw Unauthorized();
  const row = await prisma.drawingIssue.findFirst({
    where: { id: req.params.issueId, version: { design: { id: req.params.id, orgId: req.user.orgId } } },
    select: { pdf: true },
  });
  if (!row) throw NotFound('The original PDF is unavailable for this issue.');
  res.set('Cache-Control', 'private, no-store').type('application/pdf').send(Buffer.from(row.pdf));
}));

router.put('/:id/drawing-issues/:issueId', requireRole('designer'), validateParams(issue),
  validateQuery(revisionQuery), raw({ type: 'application/pdf', limit: '20mb' }), asyncHandler(async (req, res) => {
    if (!req.user) throw Unauthorized();
    const designId = req.params.id!, issueId = req.params.issueId!;
    const { revision } = revisionQuery.parse(req.query);
    const version = await prisma.designVersion.findFirst({
      where: { revision, design: { id: designId, orgId: req.user.orgId } }, select: { id: true },
    });
    if (!version) throw NotFound('Saved design revision unavailable.');
    const bytes: Buffer = req.body;
    if (!Buffer.isBuffer(bytes) || bytes.subarray(0, 5).toString() !== '%PDF-') throw BadRequest('Expected an issued PDF.');
    const doc = await PDFDocument.load(bytes).catch(() => { throw BadRequest('Unreadable drawing PDF.'); });
    if (doc.getSubject() !== `Lamna drawing issue ${issueId} | ${designId} | r${revision}` ||
        !doc.getPages().some(p => p.node.get(PDFName.of('LamnaSheet')) instanceof PDFString)) {
      throw BadRequest('The drawing identity does not match the saved issue.');
    }
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const added = await prisma.drawingIssue.createMany({ data: [{
      id: issueId, versionId: version.id, issuedBy: req.user.id, sha256, pageCount: doc.getPageCount(), pdf: new Uint8Array(bytes),
    }], skipDuplicates: true });
    if (!added.count) {
      const prior = await prisma.drawingIssue.findFirst({ where: { id: issueId, versionId: version.id, sha256 }, select: { id: true } });
      if (!prior) throw Conflict('This issue ID already identifies a different file.');
    }
    res.status(added.count ? 201 : 200).json({ id: issueId, revision, sha256 });
  }));
export default router;
