#!/usr/bin/env bash
# One-command photoreal demo stack — rev 16 P0.2
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

echo "== Lamna photoreal demo =="

if ! command -v docker >/dev/null 2>&1; then
  echo "ERROR: docker required."
  exit 1
fi

if [[ ! -f server/.env ]]; then
  cp server/.env.example server/.env
  echo "Created server/.env — set BLENDER_PATH if photoreal needed."
fi

echo "Starting Postgres + Redis + API + render-worker…"
docker compose -f deploy/docker-compose.demo.yml up -d --build

echo "Waiting for API…"
for i in $(seq 1 40); do
  if curl -sf http://127.0.0.1:4000/health >/dev/null 2>&1; then
    echo "API healthy."
    break
  fi
  sleep 2
  [[ $i -eq 40 ]] && echo "WARN: health timeout"
done

echo "Render worker health:"
curl -sf http://127.0.0.1:4000/api/v1/render/worker-health \
  -H "Authorization: Bearer ${DEMO_TOKEN:-}" 2>/dev/null || echo "(login required for worker-health)"

cat <<EOF

Photoreal demo stack:
  Web:    http://127.0.0.1:8080
  API:    http://127.0.0.1:4000
  Stop:   docker compose -f deploy/docker-compose.demo.yml down

Local dev alternative:
  npm run dev:full
  curl http://127.0.0.1:3000/api/v1/render/worker-health
EOF
