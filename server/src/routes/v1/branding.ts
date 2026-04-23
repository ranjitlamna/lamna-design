import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody } from '../../middleware/validate.js';
import { requireRole } from '../../middleware/auth.js';
import { Unauthorized } from '../../errors.js';
import * as branding from '../../services/branding.service.js';
import * as audit from '../../services/audit.service.js';

const router = Router();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const b = await branding.getBranding(user.orgId);
    res.json({ branding: b });
  })
);

const HEX = z.string().regex(/^#[0-9a-fA-F]{6}$/);

const SetBody = z.object({
  displayName: z.string().min(1).max(80).optional(),
  logoUrl: z.string().url().max(1024).optional(),
  primaryColor: HEX.optional(),
  accentColor: HEX.optional(),
  expiryNotice: z.string().max(240).optional(),
  supportEmail: z.string().email().max(120).optional(),
  tagline: z.string().max(200).optional(),
});

router.put(
  '/',
  requireRole('admin'),
  validateBody(SetBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = SetBody.parse(req.body);
    const b = await branding.setBranding(user.orgId, body);
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'org.branding_update',
      subjectType: 'Org',
      subjectId: user.orgId,
      meta: b as Record<string, unknown>,
    });
    res.json({ branding: b });
  })
);

export default router;
