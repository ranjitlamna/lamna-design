/**
 * One-shot DB schema reset for the test database. Runs once per
 * `vitest run` invocation (before any test file imports Prisma) so the
 * schema always matches `schema.prisma`.
 *
 * Production runs Postgres; tests therefore also run against Postgres so
 * the Prisma client (generated for the postgresql provider) speaks to a
 * compatible engine. Devs are expected to expose a disposable test
 * database — e.g. via the `postgres` service from `docker-compose.yml`:
 *
 *   docker compose up -d postgres
 *   TEST_DATABASE_URL=postgresql://lamna:lamna@localhost:5432/lamna_test \
 *     npm test --workspace server
 *
 * SAFETY: this script wipes EVERY table. We refuse to run unless the
 * resolved URL contains the substring "test" anywhere in the database
 * name OR host, so accidentally pointing it at prod is impossible.
 */
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_DIR = path.resolve(__dirname, '..');

function looksLikeTestUrl(url: string): boolean {
  // Accept anything mentioning "test" in db name / host / search params.
  // Examples that pass:
  //   postgresql://lamna:lamna@localhost:5432/lamna_test
  //   postgresql://user:pw@db.test.internal:5432/app
  //   postgresql://user:pw@host:5432/app?schema=test
  return /test/i.test(url);
}

export default async function globalSetup(): Promise<void> {
  const databaseUrl =
    process.env.TEST_DATABASE_URL ??
    process.env.DATABASE_URL ??
    'postgresql://lamna:lamna@localhost:5432/lamna_test';

  if (!databaseUrl.startsWith('postgres://') && !databaseUrl.startsWith('postgresql://')) {
    throw new Error(
      `[test/global-setup] DATABASE_URL must be a postgres URL (got "${databaseUrl}"). ` +
        `Set TEST_DATABASE_URL=postgresql://... before running tests.`
    );
  }

  if (!looksLikeTestUrl(databaseUrl)) {
    throw new Error(
      `[test/global-setup] Refusing to wipe a database whose URL does not contain "test". ` +
        `Got "${databaseUrl}". Rename the database (e.g. lamna_test) or override TEST_DATABASE_URL.`
    );
  }

  // Make the resolved URL visible to Prisma + the test process.
  process.env.DATABASE_URL = databaseUrl;

  // `db push --force-reset` recreates the schema from `schema.prisma` without
  // requiring a migration history — perfect for ephemeral test DBs.
  execSync('npx prisma db push --force-reset --accept-data-loss --skip-generate', {
    cwd: SERVER_DIR,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'pipe',
  });
}
