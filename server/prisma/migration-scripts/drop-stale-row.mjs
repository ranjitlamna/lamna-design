import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();
const r = await p.$executeRawUnsafe(
  "DELETE FROM _prisma_migrations WHERE migration_name='20260217150722_init_design'"
);
console.log('rows deleted:', r);
await p.$disconnect();
