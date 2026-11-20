import { z } from 'zod';

// LamnaPlus issues these JWTs. See docs/AUTH.md.
/**
 * Hierarchical roles. `production` sits between `member` and `designer` —
 * it can read every design + work order in the org and progress work-order
 * states (cutting → edging → drilling → assembly → qc → dispatch → shipped) but cannot author designs
 * or publish new work orders.
 */
export const RoleSchema = z.enum(['member', 'production', 'designer', 'admin', 'owner']);
export type Role = z.infer<typeof RoleSchema>;

// LamnaPlus tokens carry userId (number), phone, email - no orgId/roles.
// We coerce userId to string and synthesize orgId/roles defensively so this
// app stays multi-tenant-ready even if upstream evolves.
export const JwtPayloadSchema = z
  .object({
    userId: z.union([z.string(), z.number()]).transform((v) => String(v)),
    orgId: z.union([z.string(), z.number()]).transform((v) => String(v)).optional(),
    email: z.string().email().optional(),
    phone: z.string().optional(),
    roles: z.array(RoleSchema).optional(),
    iat: z.number().optional(),
    exp: z.number().optional(),
  })
  .passthrough();
export type JwtPayload = z.infer<typeof JwtPayloadSchema>;

export const AuthUserSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform((v) => String(v)),
    orgId: z.union([z.string(), z.number()]).transform((v) => String(v)).optional(),
    email: z.string().email().optional().nullable(),
    phone: z.string().optional().nullable(),
    fullName: z.string().optional().nullable(),
    roles: z.array(RoleSchema).optional(),
  })
  .passthrough();
export type AuthUser = z.infer<typeof AuthUserSchema>;

// LamnaPlus expects either { email, password } or { phone, password }.
export const LoginRequestSchema = z
  .object({
    email: z.string().email().optional(),
    phone: z.string().optional(),
    password: z.string().min(1).max(200),
  })
  .refine((v) => v.email || v.phone, { message: 'email or phone required' });
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

// LamnaPlus returns the user object; auth_token + refresh_token are
// delivered as HttpOnly cookies. `token` is optional in case a deployment
// chooses to also echo it in the body.
export const LoginResponseSchema = z
  .object({
    token: z.string().optional(),
    user: AuthUserSchema.optional(),
    data: z.unknown().optional(),
  })
  .passthrough();
export type LoginResponse = z.infer<typeof LoginResponseSchema>;
