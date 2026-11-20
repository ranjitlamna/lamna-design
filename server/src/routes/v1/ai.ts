import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody } from '../../middleware/validate.js';
import { Unauthorized, NotFound } from '../../errors.js';
import { requireRole } from '../../middleware/auth.js';
import { env } from '../../config/env.js';
import * as audit from '../../services/audit.service.js';
import * as designs from '../../services/design.service.js';
import { proxyAiAssistToPlus } from '../../services/lamnaplus-ai.service.js';
import { planAutoLayoutKitchen, type DesignAiPatch } from '../../services/estimator-bridge.service.js';
import { generatePropDraft } from '../../services/ai-generate-prop.service.js';
import { resolveSketchToWallPatches } from '../../services/sketch-vision.service.js';

const router = Router();
router.use(requireRole('designer'));

const AssistBody = z.object({
  designId: z.string().min(1).max(128).optional(),
  roomId: z.string().min(1).max(128).optional(),
  action: z.enum(['sketch_to_walls', 'auto_layout_kitchen', 'auto_quote_draft']),
  payload: z.record(z.unknown()).optional(),
});

const GeneratePropBody = z.object({
  prompt: z.string().min(1).max(500),
  imageBase64: z.string().max(8_000_000).optional(),
});

function aiEnabled(): boolean {
  return env.AI_PROVIDER !== 'none' || !!env.LAMNAPLUS_WEBHOOK_SECRET?.trim();
}

function localPatchesForAction(
  action: z.infer<typeof AssistBody>['action'],
  state: Awaited<ReturnType<typeof designs.getDetail>> | null,
  roomId?: string
): DesignAiPatch[] {
  if (!state || action !== 'auto_layout_kitchen') return [];
  const targetRoom =
    roomId ??
    state.state.rooms.find((r) => r.category === 'kitchen')?.id ??
    state.state.rooms[0]?.id;
  if (!targetRoom) return [];
  return planAutoLayoutKitchen(state.state, targetRoom);
}

router.post(
  '/assist',
  validateBody(AssistBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    if (!aiEnabled()) {
      res.status(503).json({
        error:
          'AI disabled — set AI_PROVIDER or configure LAMNAPLUS_WEBHOOK_SECRET for Plus LLM proxy.',
      });
      return;
    }
    const body = AssistBody.parse(req.body);

    let detail: Awaited<ReturnType<typeof designs.getDetail>> | null = null;
    if (body.designId) {
      try {
        detail = await designs.getDetail(user.orgId, body.designId);
      } catch {
        throw NotFound('Design not found');
      }
    }

    const patches = localPatchesForAction(body.action, detail, body.roomId);

    let sketchPatches: DesignAiPatch[] = [];
    let sketchMessage: string | undefined;
    if (body.action === 'sketch_to_walls') {
      const roomId =
        body.roomId ??
        detail?.state.rooms[0]?.id;
      if (!roomId) {
        res.status(400).json({ error: 'Select a room or open a design with at least one room.' });
        return;
      }
      const sketch = await resolveSketchToWallPatches({
        roomId,
        payload: body.payload,
        orgId: user.orgId,
        userId: user.id,
        existingWalls: detail?.state.rooms.find((r) => r.id === roomId)?.walls,
      });
      sketchPatches = sketch.patches;
      sketchMessage = sketch.message;
    }

    const allPatches = [...sketchPatches, ...patches];

    void audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'ai.assist.request',
      subjectType: 'AI',
      subjectId: user.id,
      meta: {
        action: body.action,
        hasDesign: !!body.designId,
        patchCount: allPatches.length,
        sketchSource: body.action === 'sketch_to_walls' ? sketchPatches.length : undefined,
      },
    });

    const proxied = await proxyAiAssistToPlus({
      action: body.action,
      designId: body.designId,
      payload: { ...body.payload, patchCount: allPatches.length },
      orgId: user.orgId,
      userId: user.id,
    });

    if (allPatches.length) {
      res.json({
        ok: true,
        action: body.action,
        message:
          sketchMessage ??
          proxied?.message ??
          `Placed ${allPatches.length} change(s) — apply on canvas (Ctrl+Z to undo).`,
        patches: allPatches,
        data: proxied?.data ?? { source: 'local-sketch' },
      });
      return;
    }

    if (body.action === 'sketch_to_walls' && sketchMessage) {
      res.json({
        ok: true,
        action: body.action,
        message: sketchMessage,
        patches: [],
        data: { source: 'sketch-empty' },
      });
      return;
    }

    if (proxied) {
      res.json({ ...proxied, patches: undefined });
      return;
    }

    if (patches.length) {
      res.json({
        ok: true,
        action: body.action,
        message: `Placed ${patches.length} module(s) — apply patches in canvas (Ctrl+Z to undo).`,
        patches,
        data: { source: 'local-smartPlacement' },
      });
      return;
    }

    if (env.AI_PROVIDER === 'none') {
      res.status(503).json({ error: 'Plus LLM proxy unavailable and no local patches generated.' });
      return;
    }
    res.json({
      ok: true,
      action: body.action,
      message: 'Local AI provider stub — configure Plus proxy or wire provider adapter.',
    });
  })
);

router.get(
  '/status',
  asyncHandler(async (req, res) => {
    if (!req.user) throw Unauthorized();
    res.json({
      provider: env.AI_PROVIDER,
      enabled: aiEnabled(),
      plusProxy: !!env.LAMNAPLUS_WEBHOOK_SECRET?.trim(),
      localActions: ['auto_layout_kitchen', 'sketch_to_walls'],
      generateProp: aiEnabled(),
    });
  })
);

router.post(
  '/generate-prop',
  validateBody(GeneratePropBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    if (!aiEnabled()) {
      res.status(503).json({
        error:
          'AI disabled — set AI_PROVIDER or configure LAMNAPLUS_WEBHOOK_SECRET for Plus proxy.',
      });
      return;
    }
    const body = GeneratePropBody.parse(req.body);
    const result = await generatePropDraft({
      orgId: user.orgId,
      userId: user.id,
      prompt: body.prompt,
      imageBase64: body.imageBase64,
    });
    void audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'ai.generate_prop',
      subjectType: 'CatalogItem',
      subjectId: result.catalogItemId,
      meta: { status: result.status, note: result.note },
    });
    res.status(201).json(result);
  })
);

export default router;
