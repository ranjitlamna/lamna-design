import { Router } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { prisma } from '../../db.js';
import { env } from '../../config/env.js';
import { logger } from '../../logger.js';
import { notifyOrg, type NotificationKind } from '../../services/notifications.service.js';
import { handleLabelScanEvent } from '../../services/label-scan.service.js';
import { startShopCutting } from '../../services/shop-start.service.js';

/**
 * Phase 0.6 — inbound Plus→Design webhook channel.
 *
 * LamnaPlus pushes factory events (jobwork status changes, panel label scans,
 * material/stock changes) so the Design UI can surface factory reality without
 * polling. Authenticated by a shared secret header — NOT user JWTs — because
 * the sender is the lamnaplus backend itself, mounted before authMiddleware.
 *
 * Events fan out to the org's notification feed (bell UI). Heavier projections
 * (WO coverage, MES ledger) layer on in Phase 2.5 using the same channel.
 */
const router = Router();

const EventBody = z.object({
  event: z.enum([
    'jobwork.status',
    'label.scan',
    'material.stock',
    'material.catalog',
    'factory.station.blocker',
  ]),
  /** Plus project id — used to find linked Design designs. */
  lamnaPlusProjectId: z.coerce.number().int().min(1).optional(),
  /** Plus organization id — fallback fan-out scope (Design orgId === String(organizationId)). */
  organizationId: z.coerce.number().int().min(1).optional(),
  occurredAt: z.string().optional(),
  data: z.record(z.string(), z.unknown()).default({}),
});

function secretMatches(provided: string | undefined): boolean {
  const expected = env.LAMNAPLUS_WEBHOOK_SECRET;
  if (!expected || !provided) return false;
  // Hash both sides so timingSafeEqual gets equal-length buffers.
  const a = createHash('sha256').update(provided).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

function str(v: unknown, max = 200): string | undefined {
  if (typeof v === 'string' && v.trim()) return v.slice(0, max);
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return undefined;
}

interface EventPresentation {
  kind: NotificationKind;
  title: string;
  body?: string;
}

function present(event: z.infer<typeof EventBody>): EventPresentation {
  const d = event.data;
  switch (event.event) {
    case 'jobwork.status': {
      const name = str(d.jobworkName) ?? (str(d.jobworkId) ? `Jobwork ${str(d.jobworkId)}` : 'Jobwork');
      const status = str(d.status) ?? 'updated';
      return {
        kind: 'plus.jobwork.status',
        title: `${name}: ${status}`,
        body: str(d.projectName) ? `Project ${str(d.projectName)}` : undefined,
      };
    }
    case 'label.scan': {
      const count = typeof d.count === 'number' && d.count > 1 ? d.count : 1;
      const panel = str(d.panelIdentifier) ?? str(d.panelUuid, 36);
      const scanType = str(d.scanType) ?? 'scan';
      return {
        kind: 'plus.label.scan',
        title: count > 1 ? `${count} panels scanned (${scanType})` : `Panel scanned (${scanType})`,
        body: count === 1 && panel ? panel : str(d.projectName),
      };
    }
    case 'material.stock': {
      const material = str(d.materialName) ?? 'Material';
      const change = str(d.change) ?? 'stock changed';
      return {
        kind: 'plus.stock.change',
        title: `${material}: ${change}`,
        body: str(d.quantity) ? `Quantity: ${str(d.quantity)}` : undefined,
      };
    }
    case 'material.catalog': {
      const material = str(d.materialName) ?? 'Material';
      const change = str(d.change) ?? 'updated';
      return {
        kind: 'plus.catalog.change',
        title: `Catalog: ${material}`,
        body: change,
      };
    }
    case 'factory.station.blocker': {
      const station = str(d.station) ?? str(d.stage) ?? 'Station';
      const panel = str(d.panelIdentifier) ?? str(d.panelKey);
      return {
        kind: 'factory.comment',
        title: `${station} blocker`,
        body: panel ? `Panel ${panel} — ${str(d.message) ?? 'needs designer action'}` : str(d.message),
      };
    }
  }
}

router.post(
  '/events',
  asyncHandler(async (req, res) => {
    if (!env.LAMNAPLUS_WEBHOOK_SECRET) {
      res.status(503).json({ error: { code: 'WEBHOOK_DISABLED', message: 'LAMNAPLUS_WEBHOOK_SECRET not configured' } });
      return;
    }
    const provided = req.get('x-lamna-webhook-secret') ?? undefined;
    if (!secretMatches(provided)) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Invalid webhook secret' } });
      return;
    }

    const parsed = EventBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION', message: parsed.error.issues[0]?.message ?? 'Invalid body' } });
      return;
    }
    const event = parsed.data;

    // Resolve target orgs + a deep link. Project-scoped events fan out to orgs
    // owning a linked design; org-scoped events (stock) use organizationId.
    const orgHrefs = new Map<string, string | undefined>();
    if (event.lamnaPlusProjectId) {
      const designs: Array<{ id: string; orgId: string }> = await prisma.design.findMany({
        where: { lamnaPlusProjectId: String(event.lamnaPlusProjectId) },
        select: { id: true, orgId: true },
      });
      for (const dgn of designs) {
        // First linked design per org wins as the deep link target.
        if (!orgHrefs.has(dgn.orgId)) orgHrefs.set(dgn.orgId, `/designs/${dgn.id}?panel=outputs-hub`);
      }
    }
    if (orgHrefs.size === 0 && event.organizationId) {
      orgHrefs.set(String(event.organizationId), undefined);
    }
    if (orgHrefs.size === 0) {
      // Nothing linked on the Design side — accept so Plus doesn't retry.
      res.json({ ok: true, delivered: 0 });
      return;
    }

    const { kind, title, body } = present(event);

    if (event.event === 'jobwork.status') {
      const status = str(event.data.status)?.toLowerCase();
      const factoryJobId = str(event.data.factoryJobId);
      if (factoryJobId && (status === 'cutting' || status === 'shop_start' || status === 'started')) {
        await Promise.all(
          [...orgHrefs.keys()].map((orgId) =>
            startShopCutting(orgId, factoryJobId).catch((err) =>
              logger.warn({ err, orgId }, 'shop start handler failed'),
            ),
          ),
        );
      }
    }

    if (event.event === 'label.scan') {
      await Promise.all(
        [...orgHrefs.keys()].map((orgId) =>
          handleLabelScanEvent(orgId, {
            scanId: str(event.data.scanId) ?? str(event.data.id),
            factoryJobId: str(event.data.factoryJobId),
            workOrderId: str(event.data.workOrderId),
            designId: str(event.data.designId),
            lamnaPlusProjectId:
              str(event.data.lamnaPlusProjectId) ??
              (event.lamnaPlusProjectId != null ? String(event.lamnaPlusProjectId) : undefined),
            panelIdentifier: str(event.data.panelIdentifier) ?? str(event.data.panelUuid, 36),
            panelKey: str(event.data.panelKey, 512),
            panelUuid: str(event.data.panelUuid, 36),
            panelName: str(event.data.panelName),
            dimension: str(event.data.dimension),
            material: str(event.data.material),
            scanType: str(event.data.scanType),
            clientRevision: typeof event.data.clientRevision === 'number' ? event.data.clientRevision : undefined,
          })
        )
      );
    }

    await Promise.all(
      [...orgHrefs.entries()].map(([orgId, href]) =>
        notifyOrg({
          orgId,
          kind,
          title,
          body,
          href,
          meta: {
            source: 'lamnaplus',
            event: event.event,
            lamnaPlusProjectId: event.lamnaPlusProjectId,
            occurredAt: event.occurredAt,
            ...event.data,
          },
        }).catch((err) => logger.warn({ err, orgId }, 'plus webhook notify failed'))
      )
    );

    res.json({ ok: true, delivered: orgHrefs.size });
  })
);

export default router;
