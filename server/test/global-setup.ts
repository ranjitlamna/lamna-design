/**
 * One-shot schema sync for the test database. Runs once per `vitest run`
 * (before any test file imports Prisma) so the schema matches `schema.prisma`.
 * Rows are wiped per file via `resetDatabase()`.
 *
 * Production runs Postgres; tests therefore also run against Postgres so
 * the Prisma client (generated for the postgresql provider) speaks to a
 * compatible engine. Devs are expected to expose a disposable test
 * database — e.g. via the `postgres` service from `docker-compose.yml`:
 *
 *   docker compose up -d postgres
 *   TEST_DATABASE_URL=postgresql://lamna:lamna@localhost:5433/lamna_test \
 *     npm test --workspace server
 *
 * SAFETY: refuse unless the resolved URL contains "test" in the database
 * name, host, or search params, so this cannot target prod.
 */
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_DIR = path.resolve(__dirname, '..');

function looksLikeTestUrl(url: string): boolean {
  // Accept anything mentioning "test" in db name / host / search params.
  // Examples that pass:
  //   postgresql://lamna:lamna@localhost:5433/lamna_test
  //   postgresql://user:pw@db.test.internal:5432/app
  //   postgresql://user:pw@host:5432/app?schema=test
  return /test/i.test(url);
}

export default async function globalSetup(): Promise<void> {
  const defaultUrl = 'postgresql://lamna:lamna@localhost:5433/lamna_test?schema=public';
  const envDb = process.env.DATABASE_URL;
  const databaseUrl =
    process.env.TEST_DATABASE_URL ??
    (envDb && looksLikeTestUrl(envDb) ? envDb : undefined) ??
    defaultUrl;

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

  // Sync schema from `schema.prisma`. Row cleanup is `resetDatabase()` in
  // each test file. Avoid `--force-reset` (Prisma blocks that from Cursor).
  execSync('npx prisma db push --skip-generate', {
    cwd: SERVER_DIR,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'pipe',
  });
}
