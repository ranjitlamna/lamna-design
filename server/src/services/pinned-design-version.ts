import { prisma } from '../db.js';

/**
 * Queued renders must name the DesignVersion captured at enqueue.
 * A missing id used to load the latest row, so a save during the queue changed the picture.
 */
export function requireDesignVersionId(designVersionId: string | undefined, jobLabel: string): string {
  if (!designVersionId) {
    throw new Error(`${jobLabel} has no designVersionId — refusing to load the latest design revision`);
  }
  return designVersionId;
}

export async function loadPinnedDesignState(designId: string, designVersionId: string): Promise<string | null> {
  const version = await prisma.designVersion.findFirst({
    where: { id: designVersionId, designId },
    select: { state: true },
  });
  return version?.state ?? null;
}
