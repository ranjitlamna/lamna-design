/**
 * BI-X3 — AI assist entry points (feature-flagged; `AI_PROVIDER=none` returns 503).
 */
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody } from '../../middleware/validate.js';
import { Unauthorized } from '../../errors.js';
import { requireRole } from '../../middleware/auth.js';
import { env } from '../../config/env.js';
import * as audit from '../../services/audit.service.js';

const router = Router();
router.use(requireRole('designer'));

const AssistBody = z.object({
  designId: z.string().min(1).max(128).optional(),
  action: z.enum(['sketch_to_walls', 'auto_layout_kitchen', 'auto_quote_draft']),
  payload: z.record(z.unknown()).optional(),
});

function aiEnabled(): boolean {
  return env.AI_PROVIDER !== 'none';
}

router.post(
  '/assist',
  validateBody(AssistBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    if (!aiEnabled()) {
      res
        .status(503)
        .json({ error: 'AI_PROVIDER is none — set to openai|anthropic|ollama and wire adapters.' });
      return;
    }
    const body = AssistBody.parse(req.body);
    void audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'ai.assist.request',
      subjectType: 'AI',
      subjectId: user.id,
      meta: { action: body.action, hasDesign: !!body.designId },
    });
    res.json({
      ok: true,
      action: body.action,
      message: 'Stub — wire provider in server; undo via client zundo.',
    });
  })
);

router.get(
  '/status',
  asyncHandler(async (req, res) => {
    if (!req.user) throw Unauthorized();
    res.json({ provider: env.AI_PROVIDER, enabled: aiEnabled() });
  })
);

export default router;
