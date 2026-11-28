import { z } from 'zod';
const mm = z.number().finite().min(0).max(3000);
const positive = mm.positive();

export const MetalDrawerProfileSchema = z.object({
  brand: z.string().trim().min(1).max(60),
  sku: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(120),
  clearWidth: positive,
  depth: positive,
  clearHeight: positive,
  bottomDeduction: mm,
  backDeduction: mm,
  bottomLength: positive,
  backHeight: positive,
  rearPanelOnBottom: z.boolean().optional(),
  thickness: positive.max(30),
  source: z.string().trim().url().max(1000).refine(url => url.startsWith('https://'), 'Use an HTTPS manufacturer sheet link'),
  mounting: z.string().trim().min(1).max(4000),
  mountingSource: z.string().trim().url().max(1000).refine(url => url.startsWith('https://'), 'Use an HTTPS manufacturer sheet link').optional(),
  holes: z.array(z.object({
    panel: z.enum(['left cabinet side', 'right cabinet side', 'drawer front', 'drawer back', 'drawer bottom']),
    face: z.enum(['inside', 'outside']),
    datum: z.string().trim().min(1).max(120),
    x: mm, y: mm, diameter: positive.max(60), depth: positive.max(60),
  })).max(80).optional(),
  modelSource: z.string().trim().url().max(1000).refine(url => url.startsWith('https://'), 'Use an HTTPS manufacturer CAD link').optional(),
}).refine(profile => profile.clearWidth > Math.max(profile.bottomDeduction, profile.backDeduction),
  { path: ['clearWidth'], message: 'Minimum clear width must leave positive bottom and back widths.' })
  .refine(profile => profile.bottomLength + (profile.rearPanelOnBottom ? 0 : profile.thickness) <= profile.depth && profile.backHeight <= profile.clearHeight,
    { path: ['depth'], message: 'The bottom and rear panel must fit inside the specified clear space.' });

export type MetalDrawerProfile = z.infer<typeof MetalDrawerProfileSchema>;
