#!/usr/bin/env bash
# One-click self-host bootstrap — rev 15 P3.13 (port + migrate fix)
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

echo "== Lamna self-host setup =="

if ! command -v docker >/dev/null 2>&1; then
  echo "ERROR: docker not found — install Docker Desktop or Engine first."
  exit 1
fi

if [[ ! -f server/.env ]]; then
  echo "Copying server/.env.example → server/.env"
  cp server/.env.example server/.env
  echo "Edit server/.env (DATABASE_URL, JWT_SECRET, LAMNAPLUS_WEBHOOK_SECRET) before production."
fi

echo "Building packages…"
npm run build:packages

echo "Starting self-host stack (Postgres + Redis + API + web + render-worker)…"
docker compose -f deploy/docker-compose.self-host.yml up -d --build

echo "Running database migrations…"
docker compose -f deploy/docker-compose.self-host.yml exec -T server npx prisma migrate deploy || {
  echo "WARN: migrate deploy failed — ensure server container is healthy and DATABASE_URL is set."
}

echo "Waiting for API health…"
for i in $(seq 1 30); do
  if curl -sf http://127.0.0.1:4000/health >/dev/null 2>&1; then
    echo "API healthy on :4000."
    break
  fi
  sleep 2
  if [[ $i -eq 30 ]]; then
    echo "WARN: API health check timed out — check docker compose logs."
  fi
done

if [[ -x scripts/factory-smoke.sh ]]; then
  echo "Running factory webhook smoke…"
  bash scripts/factory-smoke.sh || true
fi

cat <<EOF

Self-host stack running.
  Web:    http://127.0.0.1:8080
  API:    http://127.0.0.1:4000
  Docs:   docs/self-host-factory.md

Optional local render worker (when not using compose render-worker):
  npm run render:worker

Stop:
  docker compose -f deploy/docker-compose.self-host.yml down
EOF
