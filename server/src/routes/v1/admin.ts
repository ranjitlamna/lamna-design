import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { prisma } from '../../db.js';
import { NotFound, Unauthorized } from '../../errors.js';
import { requireRole } from '../../middleware/auth.js';
import * as audit from '../../services/audit.service.js';
import { mergeOrgSettings, OrgSettingsSchema, parseOrgSettings } from '../../services/org-settings.service.js';
import { WEBHOOK_EVENT_IDS, generateWebhookSecret } from '../../services/webhook.service.js';
import { syncVendorPacksForOrg } from '../../services/vendor-pack-sync.service.js';
import {
  getVendorRegistryAdminStatus,
  pullVendorRegistryPackToOrg,
  syncVendorRegistryCaches,
} from '../../services/vendor-registry-sync.service.js';
import {
  processWebhookDelivery,
  scheduleWebhookDeliveries,
} from '../../services/webhook-delivery.service.js';
import * as apiKeys from '../../services/api-key.service.js';
import * as designs from '../../services/design.service.js';
import * as businessUnits from '../../services/business-unit.service.js';
import * as oemPartners from '../../services/oem-partner.service.js';
import { orgRenderSla } from '../../services/render-queue.service.js';
import { LamnaPlusError, listEstimatorTemplates } from '../../services/lamnaplus-cutlist.service.js';
import { buildReleaseManifest } from '../../services/release-manifest.js';

const router = Router();

router.use(requireRole('admin'));

router.get(
  '/overview',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const [
      users,
      projects,
      designs,
      customModules,
      renderJobs,
      workOrders,
      renderCredits,
      renderJobsByStatus,
      workOrdersByStatus,
    ] = await Promise.all([
      prisma.user.count({ where: { orgId: user.orgId } }),
      prisma.project.count({ where: { orgId: user.orgId } }),
      prisma.design.count({ where: { orgId: user.orgId } }),
      prisma.customModule.count({ where: { orgId: user.orgId } }),
      prisma.renderJob.count({ where: { orgId: user.orgId } }),
      prisma.workOrder.count({ where: { orgId: user.orgId } }),
      prisma.renderCredits.findUnique({ where: { orgId: user.orgId } }),
      prisma.renderJob.groupBy({
        by: ['status'],
        where: { orgId: user.orgId },
        _count: { _all: true },
      }),
      prisma.workOrder.groupBy({
        by: ['state'],
        where: { orgId: user.orgId },
        _count: { _all: true },
      }),
    ]);

    // Panels processed = number of work-orders past the cutting stage. Acts as
    // a coarse "throughput" indicator until per-order nesting payloads land.
    const panelsProcessed = await prisma.workOrder.count({
      where: { orgId: user.orgId, state: { in: ['edging', 'drilling', 'assembly', 'qc', 'dispatch', 'shipped'] } },
    });

    res.json({
      orgId: user.orgId,
      counts: { users, projects, designs, customModules, renderJobs, workOrders },
      renderCredits: renderCredits?.balance ?? 0,
      panelsProcessed,
      renderJobsByStatus: Object.fromEntries(
        renderJobsByStatus.map((g) => [g.status, g._count?._all ?? 0])
      ),
      workOrdersByStatus: Object.fromEntries(
        workOrdersByStatus.map((g) => [g.state, g._count?._all ?? 0])
      ),
    });
  })
);

const CreateApiKeyBody = z.object({
  name: z.string().min(1).max(80),
  scopes: z.array(z.enum(['*', 'read', 'write'])).max(8).optional(),
});

router.get(
  '/api-keys',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const items = await apiKeys.listApiKeys(user.orgId);
    res.json({ items });
  })
);

router.post(
  '/api-keys',
  validateBody(CreateApiKeyBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = CreateApiKeyBody.parse(req.body);
    const created = await apiKeys.createApiKey({
      orgId: user.orgId,
      createdById: user.id,
      name: body.name,
      scopes: body.scopes,
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'api_key.create',
      subjectType: 'ApiKey',
      subjectId: created.id,
      meta: { name: created.name, prefix: created.prefix },
    });
    res.status(201).json(created);
  })
);

router.post(
  '/api-keys/:id/revoke',
  validateParams(z.object({ id: z.string().min(1).max(128) })),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const { id } = req.params as { id: string };
    const row = await apiKeys.revokeApiKey(user.orgId, id);
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'api_key.revoke',
      subjectType: 'ApiKey',
      subjectId: row.id,
    });
    res.json(row);
  })
);

const AuditQuery = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  action: z.string().optional(),
  subjectType: z.string().optional(),
});

router.get(
  '/audit',
  validateQuery(AuditQuery),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const q = AuditQuery.parse(req.query);
    const items = await prisma.auditLog.findMany({
      where: {
        orgId: user.orgId,
        ...(q.action ? { action: q.action } : {}),
        ...(q.subjectType ? { subjectType: q.subjectType } : {}),
      },
      take: q.limit + 1,
      cursor: q.cursor ? { id: q.cursor } : undefined,
      skip: q.cursor ? 1 : 0,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const hasMore = items.length > q.limit;
    const trimmed = hasMore ? items.slice(0, q.limit) : items;
    res.json({
      items: trimmed.map((a) => ({
        id: a.id,
        action: a.action,
        subjectType: a.subjectType,
        subjectId: a.subjectId,
        actorId: a.actorId,
        meta: a.meta ? JSON.parse(a.meta) : undefined,
        createdAt: a.createdAt.toISOString(),
      })),
      nextCursor: hasMore ? trimmed[trimmed.length - 1]?.id : undefined,
    });
  })
);

const MesUsageQuery = z.object({
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(2000).default(500),
});

/**
 * BI-Mf2 — MES usage ledger (per-WO, per-panel, render, etc.) for invoicing exports.
 */
router.get(
  '/mes-usage',
  validateQuery(MesUsageQuery),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const q = MesUsageQuery.parse(req.query);
    const from = q.month
      ? new Date(`${q.month}-01T00:00:00.000Z`)
      : new Date(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1);
    const to = q.month
      ? new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1))
      : new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1));
    const rows = await prisma.mesUsageRecord.findMany({
      where: { orgId: user.orgId, recordedAt: { gte: from, lt: to } },
      orderBy: { recordedAt: 'desc' },
      take: q.limit,
    });
    res.json({
      from: from.toISOString(),
      to: to.toISOString(),
      items: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        subjectId: r.subjectId,
        quantity: r.quantity,
        unitCost: r.unitCost,
        meta: r.meta,
        recordedAt: r.recordedAt.toISOString(),
      })),
    });
  })
);

router.get(
  '/release-manifest',
  asyncHandler(async (_req, res) => {
    res.json(buildReleaseManifest());
  }),
);

router.get(
  '/estimator-templates',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    try {
      const items = await listEstimatorTemplates(user.token);
      res.json({ items });
    } catch (err) {
      if (err instanceof LamnaPlusError) {
        res.status(err.status === 502 ? 502 : err.status).json({ error: err.message, items: [] });
        return;
      }
      throw err;
    }
  }),
);

router.get(
  '/users',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const users = await prisma.user.findMany({
      where: { orgId: user.orgId },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    res.json({ items: users });
  })
);

const GrantBody = z.object({
  amount: z.number().int().min(1).max(100_000),
  note: z.string().max(500).optional(),
});

router.post(
  '/render-credits/grant',
  validateBody(GrantBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = GrantBody.parse(req.body);
    const updated = await prisma.renderCredits.upsert({
      where: { orgId: user.orgId },
      create: { orgId: user.orgId, balance: body.amount },
      update: { balance: { increment: body.amount } },
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'render_credits.grant',
      subjectType: 'RenderCredits',
      subjectId: user.orgId,
      meta: { amount: body.amount, note: body.note ?? null, balance: updated.balance },
    });
    res.json({ balance: updated.balance });
  })
);

/**
 * LamnaPlus sync inspector. Surfaces outbox health per kind so admins can
 * tell whether the live-sync engine is keeping up. `kind` matches the
 * `LamnaPlusOutbox.kind` discriminator (project / space / module / cutlist /
 * material).
 */
router.get(
  '/lamnaplus-sync',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    // The LamnaPlusOutbox model is added in the inversion-refactor schema;
    // until prisma generate is re-run on Windows it lives behind a cast.
    const grouped = await (prisma as unknown as {
      lamnaPlusOutbox: {
        groupBy: (args: object) => Promise<Array<{ kind: string; status: string; _count: { _all: number } }>>;
        findMany: (args: object) => Promise<Array<{ id: string; kind: string; status: string; lastError: string | null; attempts: number; nextAttemptAt: Date; createdAt: Date }>>;
      };
    }).lamnaPlusOutbox
      .groupBy({
        by: ['kind', 'status'],
        where: { orgId: user.orgId },
        _count: { _all: true },
      })
      .catch(() => []);

    const recent = await (prisma as unknown as {
      lamnaPlusOutbox: {
        findMany: (args: object) => Promise<Array<{ id: string; kind: string; status: string; lastError: string | null; attempts: number; nextAttemptAt: Date; createdAt: Date }>>;
      };
    }).lamnaPlusOutbox
      .findMany({
        where: { orgId: user.orgId, status: 'failed' },
        take: 25,
        orderBy: { createdAt: 'desc' },
      })
      .catch(() => []);

    const counts: Record<string, Record<string, number>> = {};
    for (const g of grouped) {
      const bucket = counts[g.kind] ?? (counts[g.kind] = {});
      bucket[g.status] = g._count?._all ?? 0;
    }
    res.json({
      counts,
      recentFailed: recent.map((r) => ({
        id: r.id,
        kind: r.kind,
        status: r.status,
        attempts: r.attempts,
        lastError: r.lastError,
        createdAt: r.createdAt.toISOString(),
        nextAttemptAt: r.nextAttemptAt.toISOString(),
      })),
    });
  })
);

// ---------------------------------------------------------------------------
// Phase C — org catalog / vendor defaults + signed outbound webhooks
// ---------------------------------------------------------------------------

router.get(
  '/sso/status',
  asyncHandler(async (_req, res) => {
    res.json({
      mode: 'stub',
      message: 'Enterprise OIDC/SAML SSO is not enabled in this build (Phase C placeholder).',
    });
  })
);

const OrgSettingsPatchBody = OrgSettingsSchema.partial();

router.get(
  '/org-settings',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const org = await prisma.org.findUnique({
      where: { id: user.orgId },
      select: { orgSettings: true },
    });
    res.json({ orgSettings: parseOrgSettings(org?.orgSettings) });
  })
);

router.patch(
  '/org-settings',
  validateBody(OrgSettingsPatchBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = OrgSettingsPatchBody.parse(req.body);
    const org = await prisma.org.findUnique({
      where: { id: user.orgId },
      select: { orgSettings: true },
    });
    const merged = mergeOrgSettings(org?.orgSettings ?? null, body);
    await prisma.org.update({ where: { id: user.orgId }, data: { orgSettings: merged } });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'org.settings_update',
      subjectType: 'Org',
      subjectId: user.orgId,
      meta: body,
    });
    res.json({ orgSettings: JSON.parse(merged) as unknown });
  })
);

const WebhookEventEnum = z.enum(WEBHOOK_EVENT_IDS);

const WebhookCreateBody = z.object({
  url: z
    .string()
    .url()
    .max(2000)
    .refine((u) => /^https:\/\//i.test(u), 'Webhook URL must use https'),
  events: z.array(WebhookEventEnum).min(1).max(8),
});

router.get(
  '/webhooks',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const rows = await prisma.webhookSubscription.findMany({
      where: { orgId: user.orgId },
      orderBy: { createdAt: 'desc' },
    });
    res.json({
      items: rows.map((w) => ({
        id: w.id,
        url: w.url,
        events: w.events.split(',').map((e) => e.trim()).filter(Boolean),
        enabled: w.enabled,
        createdAt: w.createdAt.toISOString(),
        updatedAt: w.updatedAt.toISOString(),
      })),
    });
  })
);

router.post(
  '/webhooks',
  validateBody(WebhookCreateBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = WebhookCreateBody.parse(req.body);
    const secret = generateWebhookSecret();
    const created = await prisma.webhookSubscription.create({
      data: {
        orgId: user.orgId,
        url: body.url,
        secret,
        events: body.events.join(','),
      },
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'webhook.create',
      subjectType: 'WebhookSubscription',
      subjectId: created.id,
      meta: { events: body.events },
    });
    res.status(201).json({
      id: created.id,
      url: created.url,
      events: body.events,
      secret,
      hint: 'Store the secret now; it is not shown again.',
    });
  })
);

const WebhookIdParam = z.object({ id: z.string().min(1).max(128) });

const WebhookPatchBody = z.object({
  url: z
    .string()
    .url()
    .max(2000)
    .refine((u) => /^https:\/\//i.test(u), 'Webhook URL must use https')
    .optional(),
  enabled: z.boolean().optional(),
  events: z.array(WebhookEventEnum).min(1).max(8).optional(),
});

router.patch(
  '/webhooks/:id',
  validateParams(WebhookIdParam),
  validateBody(WebhookPatchBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = WebhookPatchBody.parse(req.body);
    const existing = await prisma.webhookSubscription.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
    });
    if (!existing) {
      res.status(404).json({ error: 'Webhook not found' });
      return;
    }
    const updated = await prisma.webhookSubscription.update({
      where: { id: existing.id },
      data: {
        ...(body.url !== undefined ? { url: body.url } : {}),
        ...(body.enabled !== undefined ? { enabled: body.enabled } : {}),
        ...(body.events !== undefined ? { events: body.events.join(',') } : {}),
      },
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'webhook.update',
      subjectType: 'WebhookSubscription',
      subjectId: updated.id,
      meta: body,
    });
    res.json({
      id: updated.id,
      url: updated.url,
      events: updated.events.split(',').map((e) => e.trim()),
      enabled: updated.enabled,
    });
  })
);

router.delete(
  '/webhooks/:id',
  validateParams(WebhookIdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const existing = await prisma.webhookSubscription.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
    });
    if (!existing) {
      res.status(404).json({ error: 'Webhook not found' });
      return;
    }
    await prisma.webhookSubscription.delete({ where: { id: existing.id } });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'webhook.delete',
      subjectType: 'WebhookSubscription',
      subjectId: existing.id,
    });
    res.status(204).end();
  })
);

router.post(
  '/webhooks/:id/test',
  validateParams(WebhookIdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const existing = await prisma.webhookSubscription.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
    });
    if (!existing) {
      res.status(404).json({ error: 'Webhook not found' });
      return;
    }
    if (!existing.events.split(',').map((e) => e.trim()).includes('design.updated')) {
      res.status(400).json({ error: 'Subscribe to design.updated to use the test ping' });
      return;
    }
    await scheduleWebhookDeliveries(user.orgId, 'design.updated', {
      kind: 'ping',
      webhookId: existing.id,
    });
    res.json({ ok: true });
  })
);

const WebhookDeliveryQuery = z.object({
  subscriptionId: z.string().optional(),
  status: z.string().max(32).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(50),
});

router.get(
  '/webhook-deliveries',
  validateQuery(WebhookDeliveryQuery),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const q = WebhookDeliveryQuery.parse(req.query);
    const rows = await prisma.webhookDelivery.findMany({
      where: {
        orgId: user.orgId,
        ...(q.subscriptionId ? { subscriptionId: q.subscriptionId } : {}),
        ...(q.status ? { status: q.status } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: q.limit,
      include: { subscription: { select: { id: true, url: true } } },
    });
    res.json({
      items: rows.map((r) => ({
        id: r.id,
        subscriptionId: r.subscriptionId,
        webhookUrl: r.subscription.url,
        event: r.event,
        status: r.status,
        attempts: r.attempts,
        maxAttempts: r.maxAttempts,
        httpStatus: r.httpStatus,
        lastError: r.lastError,
        responseSnippet:
          r.responseSnippet && r.responseSnippet.length > 240
            ? `${r.responseSnippet.slice(0, 240)}…`
            : r.responseSnippet,
        nextRetryAt: r.nextRetryAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
    });
  })
);

const WebhookDeliveryIdParam = z.object({ id: z.string().min(1).max(128) });

router.post(
  '/webhook-deliveries/:id/retry',
  validateParams(WebhookDeliveryIdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const row = await prisma.webhookDelivery.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
    });
    if (!row) {
      res.status(404).json({ error: 'Delivery not found' });
      return;
    }
    if (row.status !== 'dead') {
      res.status(400).json({ error: 'Only dead-letter rows can be re-queued from admin' });
      return;
    }
    await prisma.webhookDelivery.update({
      where: { id: row.id },
      data: {
        status: 'pending',
        attempts: 0,
        nextRetryAt: null,
        lastError: null,
        httpStatus: null,
        responseSnippet: null,
      },
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'webhook.delivery_retry',
      subjectType: 'WebhookDelivery',
      subjectId: row.id,
    });
    void processWebhookDelivery(row.id);
    res.json({ ok: true });
  })
);

router.get(
  '/catalog-items',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const rows = await prisma.catalogItem.findMany({
      orderBy: { name: 'asc' },
    });
    res.json({
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        type: r.type,
        listPrice: r.listPrice ?? null,
        catalogChannels: safeJsonArray(r.catalogChannels),
        catalogRegions: safeJsonArray(r.catalogRegions),
        channelPriceMatrix: safeJsonMatrix(r.catalogPriceMatrix),
        defaultWidth: r.defaultWidth,
        defaultHeight: r.defaultHeight,
        defaultDepth: r.defaultDepth,
        defaultThick: r.defaultThick,
        updatedAt: r.updatedAt.toISOString(),
      })),
    });
  })
);

/**
 * WS-P2-12 — admin project hub.
 *
 * Filterable, cursor-paged list of org projects. Filters:
 *  - `q`           — case-insensitive substring on `name` or `lamnaPlusProjectId`
 *  - `linked=lp`   — only projects with a non-null LamnaPlus project link
 *  - `linked=none` — only projects without an LP link
 *  - `cursor`      — opaque (`updatedAt|id`) returned by the previous page
 *  - `limit`       — 1..100 (default 25)
 */
const ProjectHubQuery = z.object({
  q: z.string().max(120).optional(),
  linked: z.enum(['lp', 'none']).optional(),
  cursor: z.string().max(160).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

router.get(
  '/project-hub',
  validateQuery(ProjectHubQuery),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const q = ProjectHubQuery.parse(req.query);

    let cursorId: string | undefined;
    if (q.cursor) {
      const parts = q.cursor.split('|');
      if (parts.length === 2 && parts[1]) cursorId = parts[1];
    }

    const where = {
      orgId: user.orgId,
      ...(q.q
        ? {
            OR: [
              { name: { contains: q.q, mode: 'insensitive' as const } },
              { lamnaPlusProjectId: { contains: q.q, mode: 'insensitive' as const } },
            ],
          }
        : {}),
      ...(q.linked === 'lp' ? { lamnaPlusProjectId: { not: null } } : {}),
      ...(q.linked === 'none' ? { lamnaPlusProjectId: null } : {}),
    };

    const projects = await prisma.project.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: q.limit + 1,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
      select: {
        id: true,
        name: true,
        lamnaPlusProjectId: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { designs: true } },
      },
    });

    const hasMore = projects.length > q.limit;
    const trimmed = hasMore ? projects.slice(0, q.limit) : projects;
    const last = trimmed[trimmed.length - 1];
    const nextCursor = hasMore && last ? `${last.updatedAt.toISOString()}|${last.id}` : undefined;

    res.json({
      items: trimmed.map((p) => ({
        id: p.id,
        name: p.name,
        lamnaPlusProjectId: p.lamnaPlusProjectId,
        designCount: p._count.designs,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      })),
      nextCursor,
      pageSize: q.limit,
    });
  })
);

const ProjectHubWipQuery = z.object({
  days: z.coerce.number().int().min(1).max(30).default(14),
});

router.get(
  '/project-hub/wip',
  validateQuery(ProjectHubWipQuery),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const q = ProjectHubWipQuery.parse(req.query);
    const result = await designs.listWipForOrg(user.orgId, q.days);
    res.json(result);
  })
);

/** WS-P2-13 — list synced vendor pack versions (most recent first). */
router.get(
  '/vendor-packs',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const rows = await prisma.vendorPackVersion.findMany({
      where: { orgId: user.orgId },
      orderBy: [{ vendor: 'asc' }, { syncedAt: 'desc' }],
      take: 200,
      select: {
        id: true,
        vendor: true,
        packId: true,
        version: true,
        active: true,
        syncedAt: true,
        etag: true,
      },
    });
    res.json({
      items: rows.map((r) => ({
        ...r,
        syncedAt: r.syncedAt.toISOString(),
      })),
    });
  })
);

/**
 * WS-P2-13 — manually trigger the vendor-pack sync for this org.
 * Returns one row per (vendor, packId) configured via env. Safe to call
 * even when nothing is configured (returns a `not-configured` summary).
 */
router.post(
  '/vendor-packs/sync',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const result = await syncVendorPacksForOrg(user.orgId);
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'vendor_pack.sync',
      subjectType: 'Org',
      subjectId: user.orgId,
      meta: { results: result },
    });
    res.json({ results: result });
  })
);

/** BI-C2 — signed remote registry: bundled vs cached remote vs org-applied versions. */
router.get(
  '/vendor-registry/status',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const data = await getVendorRegistryAdminStatus(user.orgId);
    res.json(data);
  })
);

/** BI-C2 — fetch signed manifests (env + org `vendorRegistryPackUrls`) into global cache. */
router.post(
  '/vendor-registry/sync-cache',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const org = await prisma.org.findUnique({
      where: { id: user.orgId },
      select: { orgSettings: true },
    });
    const s = parseOrgSettings(org?.orgSettings);
    const results = await syncVendorRegistryCaches(s.vendorRegistryPackUrls);
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'vendor_registry.sync_cache',
      subjectType: 'Org',
      subjectId: user.orgId,
      meta: { results },
    });
    res.json({ results });
  })
);

const SalesChannelBody = z.object({
  name: z.string().min(1).max(120),
  regionCode: z.string().min(1).max(16),
  currencyCode: z.string().min(3).max(8),
  slug: z.string().min(1).max(64).regex(/^[a-z0-9][a-z0-9_-]*$/),
});
const SalesChannelPatchBody = SalesChannelBody.partial();
const SalesChannelIdParam = z.object({ id: z.string().min(1).max(128) });

router.get(
  '/sales-channels',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const rows = await prisma.salesChannel.findMany({
      where: { orgId: user.orgId },
      orderBy: [{ name: 'asc' }],
    });
    res.json({ items: rows });
  })
);

router.post(
  '/sales-channels',
  validateBody(SalesChannelBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = SalesChannelBody.parse(req.body);
    const created = await prisma.salesChannel.create({
      data: {
        orgId: user.orgId,
        name: body.name.trim(),
        regionCode: body.regionCode.trim(),
        currencyCode: body.currencyCode.trim().toUpperCase(),
        slug: body.slug.trim().toLowerCase(),
      },
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'sales_channel.create',
      subjectType: 'SalesChannel',
      subjectId: created.id,
      meta: { slug: created.slug },
    });
    res.status(201).json(created);
  })
);

router.patch(
  '/sales-channels/:id',
  validateParams(SalesChannelIdParam),
  validateBody(SalesChannelPatchBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const { id } = SalesChannelIdParam.parse(req.params);
    const body = SalesChannelPatchBody.parse(req.body);
    const existing = await prisma.salesChannel.findFirst({ where: { id, orgId: user.orgId } });
    if (!existing) throw NotFound('Sales channel not found');
    const updated = await prisma.salesChannel.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.regionCode !== undefined ? { regionCode: body.regionCode.trim() } : {}),
        ...(body.currencyCode !== undefined
          ? { currencyCode: body.currencyCode.trim().toUpperCase() }
          : {}),
        ...(body.slug !== undefined ? { slug: body.slug.trim().toLowerCase() } : {}),
      },
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'sales_channel.update',
      subjectType: 'SalesChannel',
      subjectId: id,
    });
    res.json(updated);
  })
);

router.delete(
  '/sales-channels/:id',
  validateParams(SalesChannelIdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const { id } = SalesChannelIdParam.parse(req.params);
    const existing = await prisma.salesChannel.findFirst({ where: { id, orgId: user.orgId } });
    if (!existing) throw NotFound('Sales channel not found');
    await prisma.salesChannel.delete({ where: { id } });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'sales_channel.delete',
      subjectType: 'SalesChannel',
      subjectId: id,
    });
    res.status(204).end();
  })
);

const VendorRegistryPullBody = z.object({
  packFile: z.string().min(1).max(240).regex(/^[a-zA-Z0-9._-]+\.json$/),
});

/** BI-C2 — apply cached signed manifest to this org (creates active VendorPackVersion). */
router.post(
  '/vendor-registry/pull',
  validateBody(VendorRegistryPullBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const { packFile } = VendorRegistryPullBody.parse(req.body);
    const applied = await pullVendorRegistryPackToOrg(user.orgId, packFile);
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'vendor_registry.pull',
      subjectType: 'VendorPack',
      subjectId: packFile,
      meta: applied,
    });
    res.json({ ok: true, ...applied });
  })
);

function safeJsonArray(raw: string | null): string[] {
  if (!raw?.trim()) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function safeJsonMatrix(
  raw: string | null
): Array<{ channel: string; region: string; price: number; priceField?: string }> {
  if (!raw?.trim()) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    const out: Array<{ channel: string; region: string; price: number; priceField?: string }> = [];
    for (const row of v) {
      if (!row || typeof row !== 'object') continue;
      const o = row as Record<string, unknown>;
      if (typeof o.channel !== 'string' || typeof o.price !== 'number') continue;
      out.push({
        channel: o.channel,
        region: typeof o.region === 'string' ? o.region : '',
        price: o.price,
        ...(typeof o.priceField === 'string' && o.priceField.trim()
          ? { priceField: o.priceField.trim() }
          : {}),
      });
    }
    return out;
  } catch {
    return [];
  }
}

const CreateBusinessUnitBody = z.object({
  name: z.string().min(1).max(80),
  slug: z.string().min(1).max(64).optional(),
});

router.get(
  '/business-units',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const items = await businessUnits.listBusinessUnits(user.orgId);
    res.json({ items });
  })
);

router.post(
  '/business-units',
  validateBody(CreateBusinessUnitBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = CreateBusinessUnitBody.parse(req.body);
    const row = await businessUnits.createBusinessUnit(user.orgId, body.name, body.slug);
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'business_unit.create',
      subjectType: 'BusinessUnit',
      subjectId: row.id,
      meta: { name: row.name, slug: row.slug },
    });
    res.status(201).json(row);
  })
);

const CreateOemPartnerBody = z.object({
  name: z.string().min(1).max(120),
  machineSerial: z.string().max(80).optional(),
  notes: z.string().max(4000).optional(),
  businessUnitId: z.string().min(1).max(128).optional(),
});

router.get(
  '/oem-partners',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const items = await oemPartners.listOemPartners(user.orgId);
    res.json({ items });
  })
);

router.post(
  '/oem-partners',
  validateBody(CreateOemPartnerBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = CreateOemPartnerBody.parse(req.body);
    if (body.businessUnitId) {
      await businessUnits.getBusinessUnitOrThrow(user.orgId, body.businessUnitId);
    }
    const row = await oemPartners.createOemPartner(user.orgId, body);
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'oem_partner.create',
      subjectType: 'OemPartner',
      subjectId: row.id,
      meta: { name: row.name },
    });
    res.status(201).json(row);
  })
);

router.get(
  '/render-sla',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const sla = await orgRenderSla(user.orgId);
    res.json(sla);
  })
);

export default router;
