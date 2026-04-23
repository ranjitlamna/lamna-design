#!/usr/bin/env node
/**
 * Mint a long-lived service JWT for headless integrations (n8n, Zapier,
 * cron jobs, internal scripts). Reads `JWT_SECRET` and `JWT_ALGORITHM`
 * from the same environment the server uses, so the token verifies
 * round-trip with no extra config.
 *
 * Usage:
 *   node scripts/mint-service-jwt.mjs --org <ORG_ID> [--user <USER_ID>] \
 *        [--role admin|designer|operator|viewer] [--ttl 90d|1y|...]
 *
 * Examples:
 *   node scripts/mint-service-jwt.mjs --org acme --role admin --ttl 365d
 *   node scripts/mint-service-jwt.mjs --org acme --user n8n-bot --role designer
 *
 * Output: the JWT on stdout (single line) — pipe into `pbcopy`/`clip` or use
 * `--quiet` to drop the human-readable header so the entire stdout is the
 * token.
 */
import 'dotenv/config';
import jwt from 'jsonwebtoken';

const args = parseArgs(process.argv.slice(2));

if (args.help) {
  console.log(
    'Usage: mint-service-jwt.mjs --org <ORG_ID> [--user <USER_ID>] [--role admin|designer|operator|viewer] [--ttl 90d]'
  );
  process.exit(0);
}

const secret = process.env.JWT_SECRET;
if (!secret || secret.length < 16) {
  console.error('JWT_SECRET missing or too short — copy server/.env into this shell or set it explicitly.');
  process.exit(1);
}
const algorithm = (process.env.JWT_ALGORITHM ?? 'HS256');

const orgId = args.org;
if (!orgId) {
  console.error('Missing required --org <ORG_ID>');
  process.exit(2);
}
const userId = args.user ?? `service-${orgId}`;
const role = args.role ?? 'admin';
const ttl = args.ttl ?? '365d';

if (!['admin', 'designer', 'operator', 'viewer'].includes(role)) {
  console.error(`Unknown role: ${role}`);
  process.exit(3);
}

const payload = {
  userId,
  orgId,
  email: `${userId}@service.local`,
  roles: [role],
};

const token = jwt.sign(payload, secret, { algorithm, expiresIn: ttl });

if (args.quiet) {
  process.stdout.write(token);
} else {
  console.log('# Service JWT');
  console.log('# org   :', orgId);
  console.log('# user  :', userId);
  console.log('# role  :', role);
  console.log('# ttl   :', ttl);
  console.log('# alg   :', algorithm);
  console.log('# Use as: Authorization: Bearer <token>');
  console.log(token);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') out.help = true;
    else if (a === '--quiet') out.quiet = true;
    else if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = argv[i + 1];
      if (v && !v.startsWith('--')) {
        out[k] = v;
        i++;
      } else {
        out[k] = true;
      }
    }
  }
  return out;
}
