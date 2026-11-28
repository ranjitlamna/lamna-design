import { z } from 'zod';

export const ModuleTypeSchema = z.enum(['base', 'wall', 'corner', 'open', 'custom', 'massing']);
export type ModuleType = z.infer<typeof ModuleTypeSchema>;
