import { z } from 'zod';
import {
  CustomCarcassDefaultsSchema, CustomModuleParameterSchema,
  CustomModuleSchema,
  DesignStateSchema,
  MaterialSchema,
  PanelDefinitionSchema,
  SpaceSchema,
  type DesignState,
} from './design.js';

// Generic envelopes
export const ErrorBodySchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
    requestId: z.string().optional(),
  }),
});
export type ErrorBody = z.infer<typeof ErrorBodySchema>;

export const PaginationSchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type Pagination = z.infer<typeof PaginationSchema>;

// Projects
export const ProjectSchema = z.object({
  id: z.string(),
  orgId: z.string(),
  name: z.string().min(1).max(200),
  salesChannelId: z.string().nullable().optional(),
  businessUnitId: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string().optional(),
});
export type Project = z.infer<typeof ProjectSchema>;

export const CreateProjectRequestSchema = z.object({
  name: z.string().min(1).max(200),
});
export type CreateProjectRequest = z.infer<typeof CreateProjectRequestSchema>;

export const ListProjectsResponseSchema = z.object({
  items: z.array(ProjectSchema),
  nextCursor: z.string().optional(),
});

// Designs
// Keep the recursive design shape named when emitting API schema declarations.
const designState: z.ZodType<DesignState, z.ZodTypeDef, z.input<typeof DesignStateSchema>> = DesignStateSchema;

export const PipelineStageSchema = z.enum(['concept', 'design', 'review', 'production', 'completed']);
export type PipelineStage = z.infer<typeof PipelineStageSchema>;

export const DesignSummarySchema = z.object({
  id: z.string(),
  projectId: z.string().optional(),
  orgId: z.string(),
  name: z.string(),
  currentRevision: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
  pipelineStage: PipelineStageSchema.optional(),
  /** BI-C3 — design-level sales channel (optional). */
  salesChannelId: z.string().optional(),
  /** BI-C3 — project default when design has none. */
  projectSalesChannelId: z.string().optional(),
});
export type DesignSummary = z.infer<typeof DesignSummarySchema>;

export const DesignDetailSchema = DesignSummarySchema.extend({
  state: designState,
});
export type DesignDetail = z.infer<typeof DesignDetailSchema>;

export const CreateDesignRequestSchema = z.object({
  name: z.string().min(1).max(200),
  projectId: z.string().optional(),
  // Optional friendly name for the upstream LamnaPlus project; lets the server
  // mirror it as a shadow Project row without an extra round-trip.
  projectName: z.string().min(1).max(200).optional(),
  state: designState.optional(),
});
export type CreateDesignRequest = z.infer<typeof CreateDesignRequestSchema>;

export const UpdateDesignRequestSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  state: designState,
  /** Optional note stored on the new revision (T-W8a). */
  message: z.string().max(2000).optional(),
  /** Named version label shown in history (T-W8a). */
  versionLabel: z.string().min(1).max(120).optional(),
});
export type UpdateDesignRequest = z.infer<typeof UpdateDesignRequestSchema>;

export const PatchDesignPipelineStageSchema = z.object({
  pipelineStage: PipelineStageSchema,
});
export type PatchDesignPipelineStage = z.infer<typeof PatchDesignPipelineStageSchema>;

export const DesignWipItemSchema = z.object({
  designId: z.string(),
  name: z.string(),
  pipelineStage: PipelineStageSchema,
  editCount: z.number().int().nonnegative(),
  lastEditedAt: z.string(),
  /** One bucket per day (oldest → newest) for the requested window. */
  activityHeatmap: z.array(z.number().int().nonnegative()),
  /** Set on admin org-wide WIP (P6). */
  actorId: z.string().optional(),
  actorName: z.string().optional(),
});
export type DesignWipItem = z.infer<typeof DesignWipItemSchema>;

export const DesignVersionSummarySchema = z.object({
  id: z.string(),
  revision: z.number().int().nonnegative(),
  authorId: z.string(),
  createdAt: z.string(),
  versionLabel: z.string().optional(),
  message: z.string().optional(),
});

export const DesignVersionDiffResponseSchema = z.object({
  modulesAdded: z.array(z.string()),
  modulesRemoved: z.array(z.string()),
  modulesChanged: z.array(z.string()),
  cutlistRowsAdded: z.number().int(),
  cutlistRowsRemoved: z.number().int(),
  quoteTotalA: z.number(),
  quoteTotalB: z.number(),
  quoteTotalDelta: z.number(),
  summary: z.string().max(2000),
});
export type DesignVersionDiffResponse = z.infer<typeof DesignVersionDiffResponseSchema>;

export const ListDesignVersionsResponseSchema = z.object({
  items: z.array(DesignVersionSummarySchema),
});

// Custom modules
export const CreateCustomModuleRequestSchema = z.object({
  name: z.string().min(1).max(200),
  panels: z.array(PanelDefinitionSchema).min(1).max(500),
  defaultWidth: z.number().positive().max(100_000),
  defaultHeight: z.number().positive().max(100_000),
  defaultDepth: z.number().positive().max(100_000),
  carcassDefaults: CustomCarcassDefaultsSchema.optional(),
  parameters: z.array(CustomModuleParameterSchema).max(40).optional(),
});
export type CreateCustomModuleRequest = z.infer<typeof CreateCustomModuleRequestSchema>;

export const ListCustomModulesResponseSchema = z.object({
  items: z.array(CustomModuleSchema),
});

// Materials
export const ListMaterialsResponseSchema = z.object({
  items: z.array(MaterialSchema),
});

// Re-export commonly used child schemas (so server validators can reach them)
export { SpaceSchema };

/** BI-INF-X1 — integrator API keys (plaintext only on create). */
export const ApiKeyPublicSchema = z.object({
  id: z.string(),
  name: z.string(),
  prefix: z.string(),
  scopes: z.array(z.string()),
  lastUsedAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
  createdAt: z.string(),
  createdById: z.string(),
  key: z.string().optional(),
});
export type ApiKeyPublic = z.infer<typeof ApiKeyPublicSchema>;

export const ListApiKeysResponseSchema = z.object({
  items: z.array(ApiKeyPublicSchema),
});
export type ListApiKeysResponse = z.infer<typeof ListApiKeysResponseSchema>;

