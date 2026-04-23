import { prisma } from '../db.js';
import { logger } from '../logger.js';
import type { RequestUser } from '../middleware/auth.js';

/**
 * LamnaPlus is the source of truth for users and orgs. To keep our foreign
 * keys honest (Design.orgId -> Org, DesignVersion.authorId -> User, etc.) we
 * lazily mirror the bare-minimum row for whichever tenant just made a
 * request. The upsert is idempotent and runs at most once per
 * (orgId, userId) per process lifetime thanks to the cache below.
 */
const seen = new Set<string>();

function key(orgId: string, userId: string): string {
  return `${orgId}|${userId}`;
}

/** Drop a tenant from the cache (e.g. on logout / role change). */
export function invalidateTenant(orgId: string, userId: string) {
  seen.delete(key(orgId, userId));
}

export async function ensureTenant(user: RequestUser): Promise<void> {
  const k = key(user.orgId, user.id);
  if (seen.has(k)) return;
  try {
    await prisma.$transaction(async (tx) => {
      await tx.org.upsert({
        where: { id: user.orgId },
        update: {},
        create: { id: user.orgId, name: user.orgId },
      });
      await tx.user.upsert({
        where: { id: user.id },
        update: {
          // Refresh thin profile fields from the JWT / LamnaPlus profile.
          email: user.email ?? null,
          phone: user.phone ?? null,
          fullName: user.fullName ?? null,
          orgId: user.orgId,
          roles: (user.roles ?? ['member']).join(','),
        },
        create: {
          id: user.id,
          orgId: user.orgId,
          email: user.email ?? null,
          phone: user.phone ?? null,
          fullName: user.fullName ?? null,
          roles: (user.roles ?? ['member']).join(','),
        },
      });
    });
    seen.add(k);
  } catch (err) {
    logger.warn({ err, orgId: user.orgId, userId: user.id }, 'ensureTenant failed');
    // Do not throw - the caller's request will surface its own error if the
    // missing rows actually break it. Better to keep auth flowing.
  }
}
