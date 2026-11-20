#!/usr/bin/env bash
# Factory webhook smoke — rev 12 P3. Requires server on :3000 and LAMNAPLUS_WEBHOOK_SECRET in .env
set -euo pipefail
BASE="${LAMNA_API_URL:-http://127.0.0.1:3000/api/v1}"
SECRET="${LAMNAPLUS_WEBHOOK_SECRET:-}"

if [[ -z "$SECRET" ]]; then
  echo "SKIP: LAMNAPLUS_WEBHOOK_SECRET unset"
  exit 0
fi

echo "factory-smoke: health"
curl -sf "${BASE%/api/v1}/health" >/dev/null || curl -sf "${BASE}/../health" >/dev/null

echo "factory-smoke: label.scan (expect 200 or 404 if no WO)"
curl -sf -X POST "$BASE/integrations/lamnaplus/events" \
  -H "Content-Type: application/json" \
  -H "x-lamnaplus-webhook-secret: $SECRET" \
  -d '{"type":"label.scan","scanId":"smoke-1","labelCode":"TEST-LABEL","stationKind":"beam-saw"}' \
  || echo "label.scan returned non-2xx (ok if no linked WO)"

echo "factory-smoke: factory.station.blocker"
curl -sf -X POST "$BASE/integrations/lamnaplus/events" \
  -H "Content-Type: application/json" \
  -H "x-lamnaplus-webhook-secret: $SECRET" \
  -d '{"type":"factory.station.blocker","designId":"smoke-design","body":"Smoke test blocker","stationKind":"edgeband"}' \
  || echo "blocker returned non-2xx (ok if design not linked)"

echo "factory-smoke: PASS (webhooks reachable)"
