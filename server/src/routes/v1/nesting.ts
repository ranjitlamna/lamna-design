import { Router } from 'express';
import { z } from 'zod';
import { CutlistRowSchema } from '@lamna/types';
import { nestPanels } from '@lamna/parametric';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody } from '../../middleware/validate.js';
import { Unauthorized } from '../../errors.js';

const router = Router();

const BoardSchema = z.object({
  material: z.string().min(1).max(120),
  thick: z.number().positive().max(1000),
  width: z.number().positive().max(100_000),
  length: z.number().positive().max(100_000),
  kerf: z.number().nonnegative().max(50).optional(),
});

const NestRequestSchema = z.object({
  rows: z.array(CutlistRowSchema).min(1).max(5000),
  boards: z.array(BoardSchema).min(1).max(50),
});

router.post(
  '/',
  validateBody(NestRequestSchema),
  asyncHandler(async (req, res) => {
    if (!req.user) throw Unauthorized();
    const { rows, boards } = NestRequestSchema.parse(req.body);
    const result = nestPanels(rows, boards);
    res.json(result);
  })
);

export default router;
