import { NotFound } from '../errors.js';
import { prisma } from '../db.js';
import * as notifications from './notifications.service.js';

export interface RaiseFactoryBlockerInput {
  station: string;
  panelIdentifier?: string;
  message: string;
}

/** Raise a station blocker that notifies designers (rev 11 P3 — closes receive-only loop). */
export async function raiseFactoryBlocker(
  user: { id: string; orgId: string },
  designId: string,
  input: RaiseFactoryBlockerInput
): Promise<{ notified: number }> {
  const design = await prisma.design.findFirst({
    where: { id: designId, orgId: user.orgId },
    select: { id: true, orgId: true },
  });
  if (!design) throw NotFound('Design not found');

  const panel = input.panelIdentifier?.trim();
  const body = panel ? `Panel ${panel} — ${input.message}` : input.message;

  await notifications.notifyOrg({
    orgId: user.orgId,
    excludeUserIds: [user.id],
    kind: 'factory.comment',
    title: `${input.station} blocker`,
    body,
    href: `/designs/${design.id}?panel=outputs-hub`,
    meta: {
      source: 'lamna-design',
      event: 'factory.station.blocker',
      station: input.station,
      panelIdentifier: panel,
      raisedBy: user.id,
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const users = await (prisma as any).user.findMany({
    where: { orgId: user.orgId },
    select: { id: true },
  });
  const exclude = new Set([user.id]);
  const notified = users.filter((u: { id: string }) => !exclude.has(u.id)).length;

  return { notified };
}
