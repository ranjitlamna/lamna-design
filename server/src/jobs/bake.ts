/**
 * BI-V4 — centralised bake-view job creation (per-room pre-bake for WebXR / AR).
 * Workers read `RenderJob` rows with `kind = 'bake_view'`; `payload.roomId` targets the room.
 */
import { newId } from '@lamna/parametric';
import { prisma } from '../db.js';
import * as designs from '../services/design.service.js';
import { assertOrgRenderCapacity } from '../services/render-queue.service.js';

function getPrismaRenderJob(): {
  create: (args: {
    data: {
      id: string;
      orgId: string;
      designId: string;
      kind: string;
      status: string;
      creditCost: number;
      payload?: object;
    };
    select: { id: true; status: true; createdAt: true };
  }) => Promise<{ id: string; status: string; createdAt: Date }>;
} {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (prisma as any).renderJob;
}

export async function createBakeViewJob(input: {
  orgId: string;
  designId: string;
  roomId: string;
}): Promise<{ id: string; status: string; createdAt: Date }> {
  await assertOrgRenderCapacity(input.orgId);
  return getPrismaRenderJob().create({
    data: {
      id: newId('bake'),
      orgId: input.orgId,
      designId: input.designId,
      kind: 'bake_view',
      status: 'queued',
      creditCost: 5,
      payload: { roomId: input.roomId },
    },
    select: { id: true, status: true, createdAt: true },
  });
}

/** Enqueue one `bake_view` job per room in the current design state. */
export async function enqueueBakeAllRooms(orgId: string, designId: string) {
  const detail = await designs.getDetail(orgId, designId);
  const roomIds = (detail.state.rooms ?? []).map((r) => r.id);
  if (roomIds.length === 0) {
    return { count: 0, jobs: [] as { id: string; status: string; roomId: string; createdAt: Date }[] };
  }
  const jobs: { id: string; status: string; roomId: string; createdAt: Date }[] = [];
  for (const roomId of roomIds) {
    const j = await createBakeViewJob({ orgId, designId, roomId });
    jobs.push({ ...j, roomId });
  }
  return { count: jobs.length, jobs };
}
