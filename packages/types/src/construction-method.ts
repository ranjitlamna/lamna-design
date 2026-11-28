import { z } from 'zod';
import { ModuleTypeSchema } from './module-type.js';

export const EdgeRoleSpecSchema = z.object({
  front: z.string().max(64).optional(),
  back: z.string().max(64).optional(),
  left: z.string().max(64).optional(),
  right: z.string().max(64).optional(),
});
export type EdgeRoleSpec = z.infer<typeof EdgeRoleSpecSchema>;

export const EdgebandSpecSchema = z.object({
  carcass: EdgeRoleSpecSchema.optional(),
  back: EdgeRoleSpecSchema.optional(),
  shelf: EdgeRoleSpecSchema.optional(),
  drawerFront: EdgeRoleSpecSchema.optional(),
  doorFront: EdgeRoleSpecSchema.optional(),
  other: EdgeRoleSpecSchema.optional(),
});
export type EdgebandSpec = z.infer<typeof EdgebandSpecSchema>;

export const ConstructionHardwarePartTypeSchema = z.enum([
  'carcass',
  'carcass-ex-back',
  'back',
  'shelf',
  'drawer-front',
  'door-front',
  'other',
]);
export type ConstructionHardwarePartType = z.infer<typeof ConstructionHardwarePartTypeSchema>;

export const ConstructionHardwareItemSchema = z.object({
  sku: z.string().min(1).max(120),
  qty: z.number().int().min(1).max(10_000),
  partType: ConstructionHardwarePartTypeSchema.optional(),
  /** Plus Hardware Master category id (`hinge`, `handle`, …). Match is `(category, name)`. */
  category: z.string().min(1).max(64).optional(),
});
export type ConstructionHardwareItem = z.infer<typeof ConstructionHardwareItemSchema>;

export const MachiningDefaultsSchema = z.record(z.string().max(64), z.unknown()).default({});
export type MachiningDefaults = z.infer<typeof MachiningDefaultsSchema>;

export const ConstructionMethodSchema = z.object({
  id: z.string(),
  orgId: z.string(),
  name: z.string().min(1).max(120),
  carcassMaterial: z.string().min(1).max(120),
  backMaterial: z.string().min(1).max(120),
  edgebandSpec: EdgebandSpecSchema,
  hardware: z.array(ConstructionHardwareItemSchema).max(200),
  machiningDefaults: MachiningDefaultsSchema,
  isOrgDefault: z.boolean(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});
export type ConstructionMethod = z.infer<typeof ConstructionMethodSchema>;

export const CreateConstructionMethodRequestSchema = z.object({
  name: z.string().min(1).max(120),
  carcassMaterial: z.string().min(1).max(120),
  backMaterial: z.string().min(1).max(120),
  edgebandSpec: EdgebandSpecSchema.default({}),
  hardware: z.array(ConstructionHardwareItemSchema).max(200).default([]),
  machiningDefaults: MachiningDefaultsSchema.optional(),
  isOrgDefault: z.boolean().optional(),
});
export type CreateConstructionMethodRequest = z.infer<typeof CreateConstructionMethodRequestSchema>;

export const UpdateConstructionMethodRequestSchema = CreateConstructionMethodRequestSchema.partial();
export type UpdateConstructionMethodRequest = z.infer<typeof UpdateConstructionMethodRequestSchema>;

export const ConstructionMethodTypeDefaultSchema = z.object({
  moduleType: ModuleTypeSchema,
  constructionMethodId: z.string().min(1).max(128),
});
export type ConstructionMethodTypeDefault = z.infer<typeof ConstructionMethodTypeDefaultSchema>;

export const SetConstructionMethodTypeDefaultRequestSchema = ConstructionMethodTypeDefaultSchema;
export type SetConstructionMethodTypeDefaultRequest = z.infer<
  typeof SetConstructionMethodTypeDefaultRequestSchema
>;

export const HardwarePickListItemSchema = z.object({
  sku: z.string().min(1).max(120),
  qty: z.number().int().min(1),
  partType: ConstructionHardwarePartTypeSchema.optional(),
  panel: z.string().max(120).optional(),
  category: z.string().min(1).max(64).optional(),
  /** Design module that required this hardware. */
  moduleId: z.string().min(1).max(128).optional(),
  /** Construction method that produced this line. */
  methodId: z.string().min(1).max(128).optional(),
  /** `updatedAt`, else `createdAt`, else the method id. */
  methodVersion: z.string().min(1).max(80).optional(),
});
export type HardwarePickListItem = z.infer<typeof HardwarePickListItemSchema>;
