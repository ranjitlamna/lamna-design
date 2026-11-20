import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody } from '../../middleware/validate.js';
import { requireRole } from '../../middleware/auth.js';
import { Unauthorized } from '../../errors.js';
import { runMfgRuleScript } from '../../services/mfg-script-eval.service.js';
import type { MfgRuleContext } from '@lamna/parametric';

const router = Router();

const SandboxBody = z.object({
  script: z.string().min(1).max(4000),
  ctx: z
    .object({
      componentType: z.enum(['cabinet', 'wardrobe', 'tv-unit', 'vanity', 'open', 'custom']),
      subUnit: z.enum([
        'carcass',
        'carcass-ex-back',
        'back',
        'shelf',
        'drawer-front',
        'door-front',
        'other',
      ]),
      materialTags: z.array(z.string()).max(20),
      width: z.number(),
      height: z.number(),
      depth: z.number(),
      thickness: z.number(),
      shelves: z.number(),
      drawers: z.number(),
      edgeFront: z.string(),
      edgeBack: z.string(),
      edgeLeft: z.string(),
      edgeRight: z.string(),
      placementWarnings: z.array(z.string()).max(20),
    })
    .strict(),
});

router.post(
  '/sandbox',
  requireRole('designer'),
  validateBody(SandboxBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = SandboxBody.parse(req.body);
    const patch = runMfgRuleScript(body.script, body.ctx as MfgRuleContext);
    res.json({ patch });
  })
);

export default router;
